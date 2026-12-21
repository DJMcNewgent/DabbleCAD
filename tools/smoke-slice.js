// Slicing in the app, and colour for printing: layers, walls, infill, G-code, time and plastic;
// one body for each colour in a 3MF; colour bands by height; filament painting.
//   node tools/run.js --smoke=tools/smoke-slice.js [--shots=<folder>]
const app = window.dabble, ed = app.editor;
const lib = window.dabbleLib;
const { THREE, meshops: MO, slicer: SL, sliceui: SU, colorparts: CP, colorui: CU, filamentpaint: FP, printer: PR } = lib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const within = (a, b, frac) => Math.abs(a - b) <= Math.abs(b) * frac;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const solidOf = (M) => lib.solid.inspectSolid(MO.meshToGeo(M));
const info = (n) => solidOf(MO.nodeToMesh(n));
const reset = () => { ed.selectAll(); ed.deleteSelection(); };
const closeModals = () => document.querySelectorAll('.modal-backdrop').forEach((b) => b.remove());
const shot = async (name) => { if (window.__shotDir) { await wait(300); await window.dabbleNative.smokeShot(window.__shotDir + '/' + name + '.png'); } };
const box = (w, d, hh, x = 0, y = 0) => { const n = add('box', x, y); ed.select([n.id]); ed.setShapeSize(0, w, false); ed.setShapeSize(1, d, false); ed.setShapeSize(2, hh, true); ed.placeAt(n, x, y); ed.sync(); return ed.node(n.id); };
const lift = (n, dx, dy, dz) => { ed.applyWorld([n], ed.startMatrices([n]), new THREE.Matrix4().makeTranslation(dx, dy, dz)); ed.sync(); ed.commit(); };
const paint = (n, color) => { ed.select([n.id]); ed.setColor(color); return ed.node(n.id); };
const len = (p) => { let l = 0; for (let i = 1; i < p.pts.length; i++) l += Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1]); if (p.closed) l += Math.hypot(p.pts[0][0] - p.pts[p.pts.length - 1][0], p.pts[0][1] - p.pts[p.pts.length - 1][1]); return l; };
const sliceNodes = async (nodes, printer, over = {}) => { const s = CP.designSolid(nodes); try { return await SL.sliceSolid(s, printer, SL.sliceSettings(printer, over)); } finally { s.delete(); } };
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);
const before = JSON.parse(JSON.stringify({ printer: app.settings.printer || null, bed: app.settings.bed || null, slice: app.settings.slice || null }));
app.setPrinter({ ...PR.DEFAULT_PRINTER, bed: { ...PR.DEFAULT_PRINTER.bed } });
app.patchSettings({ slice: null });
const printer = app.printer();

// ---------------------------------------------------------------- 1. fill lines
{
  const sq = [[0, 0], [10, 0], [10, 10], [0, 10]];
  const flat = SL.fillLines([sq], 1, 0);
  check('fill-rows', flat.length === 10 && flat.every((l) => near(Math.abs(l[2] - l[0]), 10, 1e-6) && near(l[1], l[3], 1e-9)), flat.length);
  check('fill-back-and-forth', flat[0][0] < flat[0][2] && flat[1][0] > flat[1][2]);
  const diag = SL.fillLines([sq], 0.5, 45);
  const total = diag.reduce((a, l) => a + Math.hypot(l[2] - l[0], l[3] - l[1]), 0);
  check('fill-covers-area', within(total * 0.5, 100, 0.03), total);
  // a hole is left empty
  const hole = [[4, 4], [4, 6], [6, 6], [6, 4]];
  const holed = SL.fillLines([sq, hole], 0.5, 0).reduce((a, l) => a + Math.hypot(l[2] - l[0], l[3] - l[1]), 0);
  check('fill-skips-hole', within(holed * 0.5, 96, 0.03), holed);
}

// ---------------------------------------------------------------- 2. a box, sliced
{
  const n = box(20, 20, 10);
  const s = await sliceNodes([n], printer);
  const st = s.settings;
  out.box = { layers: s.layers.length, first: st.first, width: st.width, top: st.top };
  check('layer-count', s.layers.length >= 49 && s.layers.length <= 51, s.layers.length);
  check('layer-heights', near(s.layers[0].z, st.first, 1e-6) && near(s.layers[1].z - s.layers[0].z, 0.2, 1e-6) && s.layers[s.layers.length - 1].z >= 9.98);
  const types = (i) => [...new Set(s.layers[i].paths.map((p) => p.type))].sort().join();
  out.types = { first: types(0), middle: types(25), last: types(s.layers.length - 1) };
  check('first-layer-solid', types(0) === 'inner,outer,skirt,solid', types(0));
  check('middle-is-infill', types(25) === 'inner,outer,sparse', types(25));
  check('top-is-solid', types(s.layers.length - 1) === 'inner,outer,solid', types(s.layers.length - 1));
  check('under-the-top-is-solid', types(s.layers.length - st.top) === 'inner,outer,solid' && types(s.layers.length - st.top - 1) === 'inner,outer,sparse', [types(s.layers.length - st.top), types(s.layers.length - st.top - 1)]);
  // the outside wall runs half a line inside the outline, in the middle of the bed
  const outer = s.layers[25].paths.find((p) => p.type === 'outer');
  const xs = outer.pts.map((p) => p[0]), ys = outer.pts.map((p) => p[1]);
  out.outer = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((v) => +v.toFixed(3));
  check('outer-wall-place', near(Math.min(...xs), 100 + st.width / 2, 0.01) && near(Math.max(...xs), 120 - st.width / 2, 0.01) && near(Math.min(...ys), 100 + st.width / 2, 0.01), out.outer);
  check('outer-wall-length', near(len(outer), 4 * (20 - st.width), 0.05), len(outer));
  check('skirt-round-it', s.layers[0].paths.filter((p) => p.type === 'skirt').length === 2);

  const g = SL.writeGcode(s, printer, { title: 'box' });
  out.gcode = { seconds: Math.round(g.seconds), time: SL.formatTime(g.seconds), metres: +(g.filamentMm / 1000).toFixed(3), grams: +g.grams.toFixed(2), lines: g.gcode.split('\n').length };
  const text = g.gcode;
  check('gcode-heats', /M140 S60/.test(text) && /M104 S210/.test(text) && /M190 S60/.test(text) && /M109 S210/.test(text) && /G28/.test(text) && /M83/.test(text));
  check('gcode-layers', (text.match(/^;LAYER:/gm) || []).length === s.layers.length && /^G1 Z0\.24 F600$/m.test(text), (text.match(/^;LAYER:/gm) || []).length);
  check('gcode-fan-after-first', text.indexOf('M106 S255') > text.indexOf(';LAYER:1') && text.indexOf('M106 S255') < text.indexOf(';LAYER:2'));
  check('gcode-ends', /M104 S0/.test(text) && /M140 S0/.test(text) && /M84/.test(text.slice(-200)));
  check('gcode-no-bad-numbers', !/NaN|Infinity|undefined/.test(text));
  check('gcode-retracts', /^G1 E-0\.8 F2100$/m.test(text) && /^G1 E0\.8 F2100$/m.test(text));
  // every move stays on the bed
  let bad = 0; for (const mm of text.matchAll(/^G[01] X(-?[\d.]+) Y(-?[\d.]+)/gm)) { const x = +mm[1], y = +mm[2]; if (x < 0 || y < 0 || x > 220 || y > 220) bad += 1; }
  check('gcode-on-the-bed', bad === 0, bad);
  // the plastic pushed out, added up from the file, is what the report says
  let e = 0; for (const mm of text.matchAll(/^G1 X\S+ Y\S+ E([\d.]+)/gm)) e += +mm[1];
  check('gcode-plastic-adds-up', within(e, g.filamentMm, 0.001), [e, g.filamentMm]);
  check('time-sensible', g.seconds > 8 * 60 && g.seconds < 60 * 60, g.seconds);
  // against the print check's quick estimate
  const est = PR.plasticUse(4000, 1600, printer);
  out.estimate = { quick: +est.grams.toFixed(2), sliced: +g.grams.toFixed(2) };
  check('plastic-near-estimate', within(g.grams, est.grams, 0.35), out.estimate);

  // filled solid, the plastic is the volume of the box
  const full = await sliceNodes([n], printer, { infill: 100, edge: 'none' });
  const gf = SL.writeGcode(full, printer);
  const vol = gf.filamentMm * Math.PI * (1.75 / 2) ** 2;
  out.fullVolume = +vol.toFixed(0);
  check('full-infill-is-the-volume', within(vol, 4000, 0.07), vol);

  // a brim, and the middle of a bed whose origin is its centre
  const brim = await sliceNodes([n], printer, { edge: 'brim', brim: 5 });
  check('brim-rings', brim.layers[0].paths.filter((p) => p.type === 'skirt').length === Math.round(5 / st.width), brim.layers[0].paths.filter((p) => p.type === 'skirt').length);
  const delta = await sliceNodes([n], { ...printer, origin: 'center' });
  const o2 = delta.layers[10].paths.find((p) => p.type === 'outer');
  check('centre-origin', near(Math.min(...o2.pts.map((p) => p[0])), -10 + st.width / 2, 0.01), Math.min(...o2.pts.map((p) => p[0])));
  // left where it stands on the workplane
  const b = ed.worldBounds([n]);
  const stay = await sliceNodes([n], printer, { center: false });
  const o3 = stay.layers[10].paths.find((p) => p.type === 'outer');
  check('not-centred', near(Math.min(...o3.pts.map((p) => p[0])), 110 + b.min.x + st.width / 2, 0.01), [Math.min(...o3.pts.map((p) => p[0])), b.min.x]);
  // a colour change stops the print once, at the first layer that starts at or above the height
  const ch = SL.writeGcode(await sliceNodes([n], printer, { changes: [{ z: 5, name: 'Red' }] }), printer);
  const stops = ch.gcode.match(/^M600.*$/gm) || [];
  check('colour-change-once', stops.length === 1 && /Red/.test(stops[0]) && ch.changes.length === 1 && ch.changes[0].z >= 5 - 1e-6 && ch.changes[0].z < 5.2, [stops, ch.changes]);
  check('colour-change-before-its-layer', ch.gcode.indexOf('M600') < ch.gcode.indexOf(`;LAYER:${ch.changes[0].layer - 1}\n`) && ch.gcode.indexOf('M600') > ch.gcode.indexOf(`;LAYER:${ch.changes[0].layer - 2}\n`));
  reset();
}

// ---------------------------------------------------------------- 3. holes, big parts
{
  const body = box(30, 30, 6);
  const hole = add('cylinder', 0, 0);
  ed.select([hole.id]); ed.setShapeSize(0, 10, false); ed.setShapeSize(1, 10, false); ed.setShapeSize(2, 20, true); ed.setHole(true);
  const bb = ed.worldBounds([ed.node(body.id)]), hb = ed.worldBounds([ed.node(hole.id)]);
  lift(ed.node(hole.id), (bb.min.x + bb.max.x - hb.min.x - hb.max.x) / 2, (bb.min.y + bb.max.y - hb.min.y - hb.max.y) / 2, -5);
  ed.select([body.id, hole.id]); await ed.group('union');
  const s = await sliceNodes(ed.doc.nodes, printer);
  const mid = s.layers[12];
  check('hole-has-a-wall', mid.paths.filter((p) => p.type === 'outer').length === 2 && mid.paths.filter((p) => p.type === 'inner').length === 2, mid.paths.map((p) => p.type));
  // nothing is drawn inside the hole
  let inside = 0; for (const p of mid.paths) for (const pt of p.pts) if (Math.hypot(pt[0] - 110, pt[1] - 110) < 5 - 0.01) inside += 1;
  check('hole-left-empty', inside === 0, inside);
  reset();
  const big = box(300, 20, 2);
  const sb = await sliceNodes([big], printer);
  check('too-big-warns', sb.warnings.length === 1 && /bigger/.test(sb.warnings[0]), sb.warnings);
  reset();
}

// ---------------------------------------------------------------- 4. the dialog
{
  box(25, 18, 6);
  const m = app.slice(), t = m.el.__tool;
  const r = await t.done; await wait(100);
  check('dialog-sliced', !!r && r.layers > 20 && !!t.slice(), r && r.layers);
  check('dialog-stats', /min/.test(m.el.querySelector('.slice-stats').textContent) && /PLA/.test(m.el.querySelector('.slice-stats').textContent), m.el.querySelector('.slice-stats').textContent);
  check('dialog-slider', +t.slider.max === r.layers);
  // the picture of a layer is not blank
  const px = t.canvas.getContext('2d').getImageData(0, 0, t.canvas.width, t.canvas.height).data;
  const seen = new Set(); for (let i = 0; i < px.length; i += 4 * 7) seen.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
  check('dialog-draws-layer', seen.size >= 3, seen.size);
  await shot('slice-dialog');
  t.slider.value = 1; t.show();
  await shot('slice-first-layer');
  t.state.infill = 40; const r2 = await t.run();
  check('dialog-slices-again', r2 && r2.filamentMm > r.filamentMm, [r.filamentMm, r2 && r2.filamentMm]);
  check('dialog-keeps-choices', app.settings.slice && app.settings.slice.infill === 40, app.settings.slice);
  check('in-menu', app.moreToolItems().some((i) => i.label === 'Slice for printing…'));
  closeModals(); reset();
  app.patchSettings({ slice: null });
}

// ---------------------------------------------------------------- 5. one body for each colour
{
  const a = paint(box(20, 20, 10, 0, 0), '#e53935'), b = paint(box(20, 20, 10, 40, 0), '#1e5fbf');
  let parts = CP.colorParts(ed.doc.nodes);
  out.colors = parts.map((p) => [p.color, p.name, +p.volume.toFixed(0)]);
  check('two-colours', parts.length === 2 && parts[0].name === 'Red' && parts[1].name === 'Blue' && near(parts[0].volume, 4000, 1), out.colors);
  check('side-by-side-not-stacked', CP.heightChanges(parts).stacked === false);
  // where they overlap, the first colour keeps the space
  lift(ed.node(b.id), -30, 0, 0);
  parts = CP.colorParts(ed.doc.nodes);
  check('overlap-shared-out', near(parts[0].volume, 4000, 1) && near(parts[1].volume, 2000, 1), parts.map((p) => p.volume));
  // the same colour twice is one part
  paint(ed.node(b.id), '#e53935');
  check('same-colour-one-part', CP.colorParts(ed.doc.nodes).length === 1);
  paint(ed.node(b.id), '#1e5fbf');

  // the 3MF holds one object made of a part for each colour
  const file = await lib.io.exportModel(ed, '3mf', { colors: true });
  const model = lib.zip.strFromU8(lib.zip.unzipSync(file.data)['3D/3dmodel.model']);
  out.threeMF = { bytes: file.data.length, objects: (model.match(/<object /g) || []).length, comps: (model.match(/<component /g) || []).length, items: (model.match(/<item /g) || []).length };
  check('3mf-parts', out.threeMF.objects === 3 && out.threeMF.comps === 2 && out.threeMF.items === 1 && /displaycolor="#E53935FF"/.test(model) && /displaycolor="#1E5FBFFF"/.test(model), out.threeMF);
  check('3mf-says-colours', file.colors && file.colors.length === 2 && file.colors[0].name === 'Red');
  // and it reads back whole: both bodies, 4000 and 2000 cubic millimetres
  const back = await lib.io.importFiles([{ name: 'colours.3mf', data: file.data }], {});
  const backVol = back.nodes.reduce((a, x) => a + info(x).volume, 0);
  check('3mf-reads-back', back.nodes.length >= 1 && within(backVol, 6000, 0.002), [back.nodes.length, backVol, back.messages]);
  // the plain 3MF is unchanged: one object for each shape
  const plain = lib.zip.strFromU8(lib.zip.unzipSync((await lib.io.exportModel(ed, '3mf', {})).data)['3D/3dmodel.model']);
  check('3mf-plain-kept', (plain.match(/<item /g) || []).length === 2 && !/<component /.test(plain));
  const dlg = lib.dialogs.exportDialog(app);
  check('export-dialog-has-colours', !!document.querySelector('.modal input[data-key="colors"]'));
  closeModals(); reset();

  // a multi-colour group: its parts are cut to the group's own result, holes and all
  const base = paint(box(30, 30, 10), '#f4f4f0'), topper = paint(box(10, 10, 10), '#e53935');
  lift(ed.node(topper.id), 0, 0, 5);
  const h1 = add('cylinder'); ed.select([h1.id]); ed.setShapeSize(0, 4, false); ed.setShapeSize(1, 4, false); ed.setShapeSize(2, 40, true); ed.setHole(true);
  const hb = ed.worldBounds([ed.node(h1.id)]), bb = ed.worldBounds([ed.node(base.id)]);
  lift(ed.node(h1.id), (bb.min.x + bb.max.x - hb.min.x - hb.max.x) / 2, (bb.min.y + bb.max.y - hb.min.y - hb.max.y) / 2, -5);
  ed.select([base.id, topper.id, h1.id]); await ed.group('union');
  ed.setMulticolor(true);
  const g = ed.selectedNodes()[0];
  const gp = CP.colorParts(ed.doc.nodes), whole = info(g).volume;
  out.groupColors = gp.map((p) => [p.name, +p.volume.toFixed(1)]);
  check('group-colours', gp.length === 2 && within(gp[0].volume + gp[1].volume, whole, 0.001), [out.groupColors, whole]);
  check('group-hole-cuts-both', gp[1].volume < 10 * 10 * 5 - 30 && gp[1].volume > 10 * 10 * 5 - 80, gp[1].volume);
  reset();
}

// ---------------------------------------------------------------- 6. paint on a mesh becomes a skin
{
  const n = box(20, 20, 20);
  const M = MO.splitLongEdges(MO.nodeToMesh(n), 2.5).mesh;
  const bb = MO.meshBounds(M);
  M.c = new Float32Array(M.v.length);
  for (let i = 0; i < M.v.length; i += 3) { const top = M.v[i + 2] > bb.max[2] - 1e-3; M.c[i] = top ? 0.8 : 0.5; M.c[i + 1] = top ? 0.02 : 0.5; M.c[i + 2] = top ? 0.02 : 0.5; }
  const node = MO.meshNode(M, n, { name: 'Painted' });
  ed.replaceNodes([n.id], [node]);
  const pc = CP.paintedColors(MO.nodeToMesh(ed.node(node.id)));
  check('painted-two-colours', pc.colors.length === 2, pc.colors);
  const parts = CP.colorParts(ed.doc.nodes);
  out.painted = parts.map((p) => [p.color, p.name, +p.volume.toFixed(0)]);
  check('painted-parts', parts.length === 2 && parts[1].name === 'Red' && parts[1].volume > 350 && parts[1].volume < 800 && within(parts[0].volume + parts[1].volume, 8000, 0.002), out.painted);
  check('painted-skin-at-the-top', parts[1].minZ > bb.max[2] - 3.2 && near(parts[1].maxZ, bb.max[2], 0.01), [parts[1].minZ, parts[1].maxZ]);
  reset();
}

// ---------------------------------------------------------------- 7. colours by height
{
  const n = paint(box(20, 20, 20), '#e53935');
  const vol = info(n).volume;
  ed.select([n.id]);
  const m = CU.colorBandsDialog(app), t = m.el.__tool;
  check('bands-dialog-starts-with-two', t.bands.length === 2 && near(t.bands[1].from, 10, 0.11), t.bands);
  t.bands[1].from = 6; t.bands.push({ from: 14, color: '#1e5fbf' });
  await t.run(); await wait(50);
  const g = ed.doc.nodes[0];
  check('bands-bundle', ed.doc.nodes.length === 1 && g.type === 'group' && g.mode === 'bundle' && g.children.length === 3 && g.multicolor === true, [g.type, g.mode, g.children && g.children.length]);
  const heights = g.children.map((c) => { const b = ed.bounds([c], true); return +(b.max.z - b.min.z).toFixed(2); });
  out.bands = heights;
  check('bands-heights', heights.join() === '6,8,6', heights);
  check('bands-colours', g.children.map((c) => c.color).join() === '#e53935,#f4f4f0,#1e5fbf', g.children.map((c) => c.color));
  const parts = CP.colorParts(ed.doc.nodes);
  const hc = CP.heightChanges(parts);
  out.changes = hc.changes.map((c) => [+c.z.toFixed(2), c.name]);
  check('bands-changes', hc.stacked && hc.changes.length === 2 && near(hc.changes[0].z, 6, 1e-3) && near(hc.changes[1].z, 14, 1e-3) && hc.changes[1].name === 'Blue', out.changes);
  check('bands-keep-volume', within(parts.reduce((a, p) => a + p.volume, 0), vol, 0.001));
  // the print check still sees one sound design, and the slicer stops for each colour
  const res = await lib.printcheck.analyzePrint(ed, { printer });
  check('bands-check-ok', !res.items.some((i) => i.level === 'error'), res.items.map((i) => [i.level, i.title]));
  const sd = app.slice(), st = sd.el.__tool;
  const r = await st.done; await wait(50);
  check('bands-slice-stops', r && r.changes.length === 2 && (r.gcode.match(/^M600/gm) || []).length === 2 && /Blue/.test(r.gcode), r && r.changes);
  check('bands-slice-says-so', /stops for a new colour/.test(sd.el.textContent));
  await shot('slice-colour-bands');
  closeModals();
  ed.undo();
  check('bands-undo', ed.doc.nodes.length === 1 && ed.doc.nodes[0].type === 'shape');
  check('bands-in-menu', app.moreToolItems().some((i) => i.label === 'Colours by height…') && app.moreToolItems().some((i) => i.label === 'Filament painting…'));
  reset();
}

// ---------------------------------------------------------------- 8. filament painting
{
  const stack = [{ name: 'Black', color: '#111111', td: 0.5, layers: 5 }, { name: 'White', color: '#f4f4f0', td: 4, layers: 12 }];
  const look = FP.stackLook(stack, 0.1);
  check('look-gets-lighter', look.total === 17 && look.brightness[4] < 0.1 && look.brightness[16] > look.brightness[8] && look.brightness[8] > look.brightness[5], look.brightness.map((v) => +v.toFixed(2)));
  // a picture that goes from dark on the left to bright on the right
  const w = 60, hh = 40, data = new Float32Array(w * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) data[y * w + x] = x / (w - 1);
  const plan = FP.paintingPlan({ data, w, h: hh }, stack, 0.1);
  check('plan-dark-is-low', plan.layers[0] === 5 && plan.layers[w - 1] === 17, [plan.layers[0], plan.layers[w - 1]]);
  let rising = true; for (let x = 1; x < w; x++) if (plan.layers[x] < plan.layers[x - 1]) rising = false;
  check('plan-rises-with-brightness', rising);
  const swaps = FP.swapHeights(stack, 0.1);
  check('swap-heights', swaps.length === 1 && near(swaps[0].z, 0.5) && swaps[0].name === 'White', swaps);
  const node = FP.paintingNode(plan, stack, 0.1, { width: 60, name: 'Ramp' });
  check('painting-node', node.type === 'group' && node.mode === 'bundle' && node.children.length === 2 && node.children[0].color === '#111111', [node.type, node.children && node.children.length]);
  ed.addNode(node);
  const b = ed.bounds([ed.node(node.id)], true), size = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
  out.painting = size.map((v) => +v.toFixed(2));
  check('painting-size', near(size[0], 60, 0.01) && near(size[2], 1.7, 0.01), size);
  const parts = CP.colorParts(ed.doc.nodes), hc = CP.heightChanges(parts);
  check('painting-swaps-from-shape', hc.stacked && hc.changes.length === 1 && near(hc.changes[0].z, 0.5, 1e-3), hc);
  reset();

  // the dialog, with a picture made here
  const c = document.createElement('canvas'); c.width = 80; c.height = 60;
  const ctx = c.getContext('2d'); const grad = ctx.createLinearGradient(0, 0, 80, 0); grad.addColorStop(0, '#000'); grad.addColorStop(1, '#fff'); ctx.fillStyle = grad; ctx.fillRect(0, 0, 80, 60);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const png = new Uint8Array(await blob.arrayBuffer());
  const m = CU.filamentPaintingDialog(app, { name: 'ramp.png', data: png }), t = m.el.__tool;
  await t.load(); await wait(50);
  check('painting-dialog-plan', !!t.plan() && t.plan().total === 19, t.plan() && t.plan().total);
  const px = t.canvas.getContext('2d').getImageData(0, 150, 300, 1).data;
  check('painting-preview-ramp', px[4 * 20] < px[4 * 280], [px[4 * 20], px[4 * 280]]);
  await shot('filament-painting');
  const made = await t.make(); await wait(100);
  check('painting-dialog-makes', made && ed.doc.nodes.length === 1 && ed.doc.nodes[0].children.length === 3, ed.doc.nodes.length);
  closeModals(); reset();
}

app.patchSettings({ printer: before.printer || undefined, bed: before.bed || app.settings.bed, slice: before.slice || undefined });
PR.setFitGap(PR.printerOf(app.settings).fit);
return { out, fails };
