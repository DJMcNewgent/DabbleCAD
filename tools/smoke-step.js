// STEP files: the parts, names, colours and units of a CAD model, read into meshes. Through Import
// and Open file in 3D Design, and as a model to carve in Visual CNC and the Depth Map Studio.
//   node tools/run.js --smoke=tools/smoke-step.js
const app = window.dabble, ed = app.editor;
const lib = window.dabbleLib, O = lib.meshops, A = lib.meshanalysis;
const out = {}; const fails = [];
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { for (let t = 0; t < ms && !fn(); t += 100) await wait(100); return !!fn(); };
const closeDialogs = () => document.querySelectorAll('.modal-head .btn').forEach((b) => b.click());
const r2 = (v) => +v.toFixed(2);

// Writes small STEP files (AP214) from boxes and cylinders: one part, or an assembly of parts.
function stepFile({ unit = 'mm', assembly = '', parts }) {
  const E = [];
  const add = (s) => { E.push(s); return '#' + E.length; };
  const num = (v) => { const s = String(+(+v).toFixed(6)); return /[.e]/.test(s) ? s : s + '.'; };
  const pt = (p) => add(`CARTESIAN_POINT('',(${p.map(num).join(',')}))`);
  const dir = (d) => add(`DIRECTION('',(${d.map(num).join(',')}))`);
  const axis = (o, z = [0, 0, 1], x = [1, 0, 0]) => add(`AXIS2_PLACEMENT_3D('',${pt(o)},${dir(z)},${dir(x)})`);
  const oriented = (e, fwd) => add(`ORIENTED_EDGE('',*,*,${e},${fwd ? '.T.' : '.F.'})`);
  const face = (edges, surface) => add(`ADVANCED_FACE('',(${add(`FACE_OUTER_BOUND('',${add(`EDGE_LOOP('',(${edges.join(',')}))`)},.T.)`)}),${surface},.T.)`);
  const solid = (faces) => add(`MANIFOLD_SOLID_BREP('',${add(`CLOSED_SHELL('',(${faces.join(',')}))`)})`);
  const line = (from, d) => add(`LINE('',${pt(from)},${add(`VECTOR('',${dir(d)},1.)`)})`);
  function box([x, y, z, dx, dy, dz]) {
    const P = (c) => [x + c[0] * dx, y + c[1] * dy, z + c[2] * dz];
    const verts = new Map(), edges = new Map();
    const V = (c) => verts.get(c.join()) || verts.set(c.join(), add(`VERTEX_POINT('',${pt(P(c))})`)).get(c.join());
    const edge = (a, b) => {
      const back = edges.get(b.join() + '|' + a.join());
      if (back) return oriented(back, false);
      const e = add(`EDGE_CURVE('',${V(a)},${V(b)},${line(P(a), b.map((v, i) => v - a[i]))},.T.)`);
      edges.set(a.join() + '|' + b.join(), e);
      return oriented(e, true);
    };
    const side = (loop, n) => face(loop.map((c, i) => edge(c, loop[(i + 1) % 4])), add(`PLANE('',${axis(P(loop[0]), n, n[2] ? [1, 0, 0] : [0, 0, 1])})`));
    return solid([
      side([[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], [0, 0, -1]), side([[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [0, 0, 1]),
      side([[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], [0, -1, 0]), side([[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], [0, 1, 0]),
      side([[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [-1, 0, 0]), side([[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], [1, 0, 0]),
    ]);
  }
  function cyl([cx, cy, z0, r, hh]) {
    const vb = add(`VERTEX_POINT('',${pt([cx + r, cy, z0])})`), vt = add(`VERTEX_POINT('',${pt([cx + r, cy, z0 + hh])})`);
    const ring = (v, z) => add(`EDGE_CURVE('',${v},${v},${add(`CIRCLE('',${axis([cx, cy, z])},${num(r)})`)},.T.)`);
    const eb = ring(vb, z0), et = ring(vt, z0 + hh), es = add(`EDGE_CURVE('',${vb},${vt},${line([cx + r, cy, z0], [0, 0, 1])},.T.)`);
    return solid([
      face([oriented(eb, false)], add(`PLANE('',${axis([cx, cy, z0], [0, 0, -1])})`)),
      face([oriented(et, true)], add(`PLANE('',${axis([cx, cy, z0 + hh])})`)),
      face([oriented(eb, true), oriented(es, true), oriented(et, false), oriented(es, false)], add(`CYLINDRICAL_SURFACE('',${axis([cx, cy, z0])},${num(r)})`)),
    ]);
  }
  const ctxApp = add(`APPLICATION_CONTEXT('core data for automotive mechanical design processes')`);
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${ctxApp})`);
  const pc = add(`PRODUCT_CONTEXT('',${ctxApp},'mechanical')`), pdc = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${ctxApp},'design')`);
  const mm = add(`( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )`);
  const len = unit === 'in' ? add(`( CONVERSION_BASED_UNIT('INCH',${add(`LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),${mm})`)}) LENGTH_UNIT() NAMED_UNIT(${add(`DIMENSIONAL_EXPONENTS(1.,0.,0.,0.,0.,0.,0.)`)}) )`) : mm;
  const ang = add(`( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )`), sr = add(`( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )`);
  const ctx = add(`( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${len},'distance_accuracy_value','confusion accuracy')`)})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${len},${ang},${sr})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )`);
  const product = (name) => {
    const p = add(`PRODUCT('${name}','${name}','',(${pc}))`);
    add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${p}))`);
    const pd = add(`PRODUCT_DEFINITION('design','',${add(`PRODUCT_DEFINITION_FORMATION('','',${p})`)},${pdc})`);
    return { pd, shape: add(`PRODUCT_DEFINITION_SHAPE('','',${pd})`) };
  };
  const styled = [];
  const colour = (item, rgb) => styled.push(add(`STYLED_ITEM('color',(${add(`PRESENTATION_STYLE_ASSIGNMENT((${add(`SURFACE_STYLE_USAGE(.BOTH.,${add(`SURFACE_SIDE_STYLE('',(${add(`SURFACE_STYLE_FILL_AREA(${add(`FILL_AREA_STYLE('',(${add(`FILL_AREA_STYLE_COLOUR('',${add(`COLOUR_RGB('',${rgb.map(num).join(',')})`)})`)}))`)})`)}))`)})`)}))`)}),${item})`));
  const made = parts.map((p) => {
    const solids = p.solids.map((s) => (s.box ? box(s.box) : cyl(s.cyl)));
    if (p.color) for (const s of solids) colour(s, p.color);
    const pr = product(p.name);
    const rep = add(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${[axis([0, 0, 0]), ...solids].join(',')}),${ctx})`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${pr.shape},${rep})`);
    return { pd: pr.pd, rep, at: p.at || [0, 0, 0] };
  });
  if (styled.length) add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styled.join(',')}),${ctx})`);
  if (assembly) {
    const a = product(assembly), origin = axis([0, 0, 0]), places = made.map((c) => axis(c.at));
    const rep = add(`SHAPE_REPRESENTATION('',(${[origin, ...places].join(',')}),${ctx})`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${a.shape},${rep})`);
    made.forEach((c, i) => {
      const use = add(`NEXT_ASSEMBLY_USAGE_OCCURRENCE('${i + 1}','${i + 1}','',${a.pd},${c.pd},$)`);
      const rel = add(`( REPRESENTATION_RELATIONSHIP('','',${c.rep},${rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(${add(`ITEM_DEFINED_TRANSFORMATION('','',${origin},${places[i]})`)}) SHAPE_REPRESENTATION_RELATIONSHIP() )`);
      add(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(${rel},${add(`PRODUCT_DEFINITION_SHAPE('Placement','Placement of an item',${use})`)})`);
    });
  }
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('test model'),'2;1');\nFILE_NAME('test.step','2026-01-01T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n${E.map((s, i) => `#${i + 1}=${s};`).join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

const file = (name, model) => ({ name, data: new TextEncoder().encode(typeof model === 'string' ? model : stepFile(model)).buffer });
const read = (name, model, fitTo = 200) => lib.io.importFiles([file(name, model)], { fitTo });
const sizeOf = (node) => { const b = ed.bounds([node]); return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map(r2); };
const solidOf = (node) => A.inspectMesh(O.nodeToMesh(node));
const facesOf = (node) => (node.params.mesh.groups ? new Set(node.params.mesh.groups).size : 0);

// ---------------------------------------------------------------- 1. one part: size, colour, faces, a closed solid
check('filters', ['step', 'stp'].every((e) => lib.io.IMPORT_FILTERS[0].extensions.includes(e) && lib.io.IMPORT_FILTERS[1].extensions.includes(e)));
{
  const t0 = performance.now();
  const r = await read('block.step', { parts: [{ name: 'block', color: [1, 0.6, 0], solids: [{ box: [0, 0, 0, 30, 20, 10] }] }] });
  out.firstMs = Math.round(performance.now() - t0);
  const n = r.nodes[0];
  check('box-imports', r.nodes.length === 1 && !r.messages.length && n.kind === 'mesh' && n.name === 'block', r.messages);
  if (n) {
    const s = sizeOf(n), info = solidOf(n);
    check('box-size', near(s[0], 30) && near(s[1], 20) && near(s[2], 10), s);
    check('box-colour', n.color === '#ff9900' && !n.params.mesh.colors, n.color);
    check('box-solid', info.closed && near(info.volume, 6000, 0.5) && info.triangles === 12, [info.closed, info.volume, info.triangles]);
    check('box-faces', facesOf(n) === 6, facesOf(n));
  }
}
{
  // inches become millimetres, and .stp is the same kind of file
  const r = await read('inch.STP', { unit: 'in', parts: [{ name: 'block', solids: [{ box: [0, 0, 0, 2, 1, 0.5] }] }] });
  const n = r.nodes[0], s = n ? sizeOf(n) : [];
  check('inches', !!n && near(s[0], 50.8) && near(s[1], 25.4) && near(s[2], 12.7), [s, r.messages]);
  check('no-colour-takes-one', !!n && lib.doc.PALETTE.includes(n.color) && !n.params.mesh.colors, n && n.color);
}
const peg = file('peg.step', { parts: [{ name: 'peg', solids: [{ cyl: [0, 0, 0, 10, 20] }] }] });
{
  // a round surface comes out as a closed solid, close to its true size
  const r = await lib.io.importFiles([peg], { fitTo: 200 });
  const n = r.nodes[0];
  check('cylinder-imports', r.nodes.length === 1 && !r.messages.length, r.messages);
  if (n) {
    const info = solidOf(n), exact = Math.PI * 100 * 20, s = sizeOf(n);
    out.cylinder = { triangles: info.triangles, volume: r2(info.volume) };
    check('cylinder-solid', info.closed && Math.abs(info.volume - exact) / exact < 0.01 && info.triangles >= 150, out.cylinder);
    check('cylinder-size', near(s[0], 20, 0.05) && near(s[1], 20, 0.05) && near(s[2], 20), s);
    check('cylinder-faces', facesOf(n) === 3, facesOf(n));
  }
}

// ---------------------------------------------------------------- 2. an assembly: a bundle, laid out as the file has it
{
  const r = await read('gadget.step', { assembly: 'gadget', parts: [
    { name: 'base', color: [0.2, 0.4, 0.8], solids: [{ box: [0, 0, 0, 40, 30, 5] }] },
    { name: 'post', color: [0.8, 0.2, 0.2], solids: [{ cyl: [0, 0, 0, 4, 25] }], at: [20, 15, 5] },
    { name: 'post', solids: [{ cyl: [0, 0, 0, 4, 25] }], at: [8, 8, 5] }] });
  const g = r.nodes[0];
  check('assembly-bundle', r.nodes.length === 1 && !r.messages.length && !!g && g.type === 'group' && g.mode === 'bundle' && g.name === 'gadget' && g.children.length === 3, [r.messages, g && g.type, g && g.name]);
  if (g && g.children) {
    check('assembly-names', g.children.map((c) => c.name).join() === 'base,post,post', g.children.map((c) => c.name));
    check('assembly-colours', g.children[0].color === '#3366cc' && g.children[1].color === '#cc3333' && lib.doc.PALETTE.includes(g.children[2].color), g.children.map((c) => c.color));
    const s = sizeOf(g);
    check('assembly-size', near(s[0], 40) && near(s[1], 30) && near(s[2], 30), s);
    const again = lib.doc.deserializeDoc(lib.doc.serializeDoc({ ...ed.doc, nodes: [g] })).nodes[0];
    check('assembly-saves', again.children.length === 3 && again.children[0].params.mesh.groups.length === 12 && again.children[1].name === 'post');
    // set down on the workplane, then taken apart: every part is where the file put it
    ed.placeAt(g, 0, 0); ed.addNode(g);
    const whole = ed.bounds([g]);
    check('assembly-placed', near(whole.min.x, -20) && near(whole.min.y, -15) && near(whole.min.z, 0), [whole.min.x, whole.min.y, whole.min.z]);
    ed.ungroup();
    const parts = ed.selectedNodes();
    check('assembly-ungroups', parts.length === 3 && parts.every((p) => p.kind === 'mesh'), parts.length);
    const where = parts.map((p) => { const b = ed.bounds([p]); return [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.min.z, b.max.z].map(r2); });
    check('assembly-layout', where.length === 3 && near(where[0][2], 0) && near(where[0][3], 5)
      && near(where[1][0], 0, 0.05) && near(where[1][1], 0, 0.05) && near(where[1][2], 5) && near(where[1][3], 30)
      && near(where[2][0], -12, 0.05) && near(where[2][1], -7, 0.05) && near(where[2][2], 5), where);
    // the parts are solids: joining them takes the solid kernel, not the fallback
    const fallbacks = lib.geometry.stats.fallbackRuns;
    await ed.group('union');
    const joined = ed.selectedNodes()[0];
    const info = joined ? solidOf(joined) : {};
    check('assembly-joins', !!joined && joined.type === 'group' && info.closed && near(info.volume, 6000 + 2 * Math.PI * 16 * 25, 20) && lib.geometry.stats.fallbackRuns === fallbacks, [info.closed, info.volume]);
    ed.deleteSelection();
  }
}
{
  // two solids in one part stay two shapes
  const r = await read('pair.step', { parts: [{ name: 'pair', solids: [{ box: [0, 0, 0, 10, 10, 10] }, { cyl: [30, 5, 0, 5, 10] }] }] });
  const g = r.nodes[0];
  check('two-solids', !!g && g.type === 'group' && g.mode === 'bundle' && g.name === 'pair' && g.children.length === 2 && near(sizeOf(g)[0], 35), g && [g.type, g.children && g.children.length]);
}

// ---------------------------------------------------------------- 3. files that cannot be used say why, and do no harm
{
  let r = await read('bad.step', 'this is not a STEP file');
  check('bad-file', r.nodes.length === 0 && r.messages.length === 1 && /^Could not import bad\.step: it is not a STEP file/.test(r.messages[0]), r.messages);
  r = await read('empty.step', { parts: [{ name: 'nothing', solids: [] }] });
  check('empty-file', r.nodes.length === 0 && r.messages.length === 1 && /no solid shapes/.test(r.messages[0]), r.messages);
  // a model larger than the workplane is scaled to fit, and says so
  r = await read('big.step', { parts: [{ name: 'beam', solids: [{ box: [0, 0, 0, 1000, 500, 200] }] }] });
  const s = r.nodes[0] ? sizeOf(r.nodes[0]) : [];
  check('big-scaled', r.nodes.length === 1 && near(s[0], 160) && near(s[1], 80) && near(s[2], 32) && r.messages.length === 1 && /scaled to 16% to fit/.test(r.messages[0]), [s, r.messages]);
}
{
  // more parts than can be worked with one by one: joined into one object, each part a face group in its colour
  const t0 = performance.now();
  const r = await read('crate.step', { assembly: 'crate', parts: Array.from({ length: 152 }, (_, i) => ({ name: 'cube' + i, color: i % 2 ? [0.8, 0.2, 0.2] : [0.2, 0.4, 0.8], solids: [{ box: [0, 0, 0, 2, 2, 2] }], at: [(i % 16) * 4, Math.floor(i / 16) * 4, 0] })) });
  out.manyMs = Math.round(performance.now() - t0);
  const n = r.nodes[0];
  check('many-joined', r.nodes.length === 1 && !!n && n.kind === 'mesh' && n.name === 'crate' && n.params.mesh.positions.length === 152 * 12 * 9 && facesOf(n) === 152 && !!n.params.mesh.colors && r.messages.some((m) => /152 parts/.test(m)), [n && n.kind, r.messages]);
  if (n && n.params.mesh.colors) {
    const c = n.params.mesh.colors, blue = new lib.THREE.Color('#3366cc'), red = new lib.THREE.Color('#cc3333');
    check('many-colours', near(c[0], blue.r, 0.005) && near(c[2], blue.b, 0.005) && near(c[12 * 9], red.r, 0.005) && near(c[12 * 9 + 2], red.b, 0.005), [c[0], c[2], c[108], c[110]]);
  }
}

// ---------------------------------------------------------------- 4. the way Import and a dropped file come in
{
  const before = ed.doc.nodes.length;
  await app.importData([peg]);
  const n = ed.selectedNodes()[0], b = n ? ed.bounds([n]) : null;
  check('app-import', ed.doc.nodes.length === before + 1 && !!n && n.name === 'peg' && near(b.min.z, 0) && near(b.max.z, 20), [ed.doc.nodes.length, before]);
}

// ---------------------------------------------------------------- 4b. Open file, "Open with": a design of its own
{
  const was = app.designId, wasNodes = ed.doc.nodes.length;
  // a file that cannot be read opens nothing and leaves the design that was open
  let ok = await app._openExternal(file('bad.step', 'nothing'));
  check('open-bad', ok === false && app.designId === was && ed.doc.nodes.length === wasNodes, [ok, app.designId === was]);
  ok = await app._openExternal(file('bracket.STEP', { parts: [{ name: 'plate', color: [1, 0.6, 0], solids: [{ box: [100, 50, 7, 30, 20, 10] }] }] }));
  const n = ed.doc.nodes[0], b = n ? ed.bounds([n]) : null;
  check('open-own-design', ok === true && app.designId !== was && ed.doc.name === 'bracket' && ed.doc.nodes.length === 1 && !!n && n.color === '#ff9900', [ok, ed.doc.name, ed.doc.nodes.length]);
  // set down in the middle of the workplane, wherever the file had it
  check('open-placed', !!b && near(b.min.x, -15) && near(b.max.x, 15) && near(b.min.y, -10) && near(b.max.y, 10) && near(b.min.z, 0) && near(b.max.z, 10), b && [b.min.x, b.min.y, b.min.z, b.max.z]);
  // the design starts with the model: there is no empty design to undo back to, and it is kept
  check('open-no-undo', !ed.history.canUndo && !ed.history.canRedo && ed.selectedNodes().length === 0);
  check('open-tabs', !!app._tab(was) && !!app._tab(app.designId) && app._tab(app.designId).name === 'bracket' && app.nameInput.value === 'bracket', app.tabs.map((t) => t.name));
  check('open-kept', app.dirty || (!!app._saved && app._saved.id === app.designId));
}

// ---------------------------------------------------------------- 5. Visual CNC: a STEP model is carved like an STL
{
  app.dashboard.hide();
  await wait(300);
  closeDialogs();
  document.querySelector('.btn[data-mode="vcnc"]').click();
  await wait(500);
  const ws = app.vcnc;
  ws.doc.shapes = []; ws.commit();
  ws.importData([peg]);
  await wait(600);
  const cards = [...document.querySelectorAll('.modal .vc-choice')].map((b) => b.dataset.key);
  check('cnc-asks', JSON.stringify(cards) === JSON.stringify(['model-relief', 'model-part']), cards);
  const partCard = document.querySelector('.vc-choice[data-key="model-part"]');
  if (partCard) {
    partCard.click();
    await wait(200);
    check('cnc-open-button', [...document.querySelectorAll('.modal .btn')].some((b) => b.textContent.trim() === 'Open model'));
    const ok = await until(() => ws.partStudio && ws.partStudio.getPart());
    const part = ok ? ws.partStudio.getPart() : null;
    check('cnc-whole-part', !!part && near(part.mm[0], 20, 0.3) && near(part.mm[1], 20, 0.3) && near(part.mm[2], 20, 0.3) && /peg\.step/.test(document.querySelector('.modal').textContent), part && part.mm);
    // a file that cannot be read leaves the model that was there
    await ws.partStudio.load(file('bad.step', 'nothing'));
    check('cnc-bad-keeps', ws.partStudio.getPart() === part && !/Reading/.test(document.querySelector('.modal').textContent));
    ws.partStudio.close();
    await wait(200);
  }
  closeDialogs();
  ws.importData([peg]);
  await wait(600);
  const reliefCard = document.querySelector('.vc-choice[data-key="model-relief"]');
  if (reliefCard) {
    reliefCard.click();
    await wait(300);
    const ok = await until(() => ws.modelStudio && ws.modelStudio.getSource());
    const src = ok ? ws.modelStudio.getSource() : null;
    check('cnc-relief', !!src && near(src.widthMM, 20, 0.5) && /peg\.step/.test(document.querySelector('.modal').textContent), src && src.widthMM);
    check('studio-button', [...document.querySelectorAll('.modal .btn')].some((b) => b.textContent.trim() === 'Open model or image'));
  } else check('cnc-relief-card', false);
  closeDialogs();
}

out.fails = fails;
return out;
