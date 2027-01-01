// Version 2 features, run inside the app:  node tools/run.js --smoke=tools/smoke-v2.js
const app = window.dabble, ed = app.editor;
const lib = window.dabbleLib;
const { CATALOG, nodeFromCatalog, KINDS } = lib.shapes;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const sizeOf = (n) => { const b = ed.bounds([n]); return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]; };
const solidInfo = (n) => lib.solid.inspectSolid(lib.geometry.getGeometry(n).toNonIndexed());
const reset = () => { ed.selectAll(); ed.deleteSelection(); };

// ---------------------------------------------------------------- sums in number boxes
const { evaluate, evalNumber } = lib.expr;
check('expr-plain', evalNumber('12.5') === 12.5);
check('expr-sum', near(evalNumber('25.4*2+1'), 51.8), evalNumber('25.4*2+1'));
check('expr-paren', near(evalNumber('(10+2)/4'), 3));
check('expr-comma', near(evalNumber('2,5*2'), 5));
check('expr-func', near(evalNumber('sqrt(16)+max(2;7)'), 11), evalNumber('sqrt(16)+max(2;7)'));
check('expr-unit', near(evalNumber('1/4in'), 6.35) && evaluate('2 in').unit === true, evalNumber('1/4in'));
check('expr-power', near(evalNumber('2^3'), 8));
check('expr-bad', Number.isNaN(evalNumber('10+')) && Number.isNaN(evalNumber('alert(1)')) && Number.isNaN(evalNumber('')));
check('expr-length', near(lib.gizmo.parseLength('1+1', 'in'), 50.8) && near(lib.gizmo.parseLength('10mm', 'in'), 10));
{
  const box = add('box');
  app.inspector.open.transform = true; app.inspector.render();
  const field = document.querySelector('.inspector .xyz .input.ax-x');
  const sizeX = [...document.querySelectorAll('.inspector .xyz')][2].querySelector('.ax-x');
  sizeX.value = '10*3+5'; sizeX.dispatchEvent(new Event('change', { bubbles: true }));
  check('expr-size-field', near(sizeOf(box)[0], 35), sizeOf(box));
  void field;
  // the Shape panel's boxes take sums too
  const lengthBox = document.querySelector('.inspector .param .input');
  lengthBox.value = '20+2.5'; lengthBox.dispatchEvent(new Event('change', { bubbles: true }));
  check('expr-param-field', near(sizeOf(box)[0], 22.5), sizeOf(box));
  reset();
}

// ---------------------------------------------------------------- sketch: twist, taper, spin
{
  const square = [{ outer: [[-10, -10], [10, -10], [10, 10], [-10, 10]], holes: [] }];
  const plain = lib.io.extrusionNode(square, 'Plain', 10); ed.addNode(plain);
  check('extrude-plain', near(solidInfo(plain).volume, 4000, 1), solidInfo(plain));
  ed.select([plain.id]); ed.setParam('taper', 50);
  // a frustum of a square pyramid: h/3 * (A1 + A2 + sqrt(A1*A2))
  check('extrude-taper', near(solidInfo(plain).volume, (10 / 3) * (400 + 100 + 200), 2), solidInfo(plain));
  ed.setParam('taper', 100); ed.setParam('twist', 90);
  const tw = solidInfo(plain);
  check('extrude-twist', tw.closed && near(tw.volume, 4000, 60), tw);
  // spin: a 5 x 10 rectangle whose inner edge is 5 mm from the axis makes a tube
  const ring = lib.io.extrusionNode([{ outer: [[5, 0], [10, 0], [10, 10], [5, 10]], holes: [] }], 'Ring', 10, { mode: 'revolve', angle: 360, sides: 96 });
  ed.addNode(ring);
  const rv = solidInfo(ring), want = Math.PI * (100 - 25) * 10;
  check('revolve-volume', rv.closed && Math.abs(rv.volume - want) < want * 0.01, [rv, want]);
  check('revolve-size', near(sizeOf(ring)[0], 20, 0.05) && near(sizeOf(ring)[2], 10, 0.01), sizeOf(ring));
  ed.select([ring.id]); ed.setParam('angle', 180);
  const half = solidInfo(ring);
  check('revolve-half', half.closed && Math.abs(half.volume - want / 2) < want * 0.01, half);
  // through the sketch dialog
  const pending = lib.sketch.sketchDialog(null);
  await wait(60);
  const dlg = document.querySelector('.modal').__sketch;
  dlg.add({ type: 'rect', x: -4, y: 0, w: 12, h: 6, cut: false }); // crosses the axis: only x >= 0 is used
  dlg.setMode('revolve', 360);
  dlg.done();
  const res = await pending;
  check('sketch-spin', res && res.mode === 'revolve' && res.polys.length === 1 && Math.min(...res.polys[0].outer.map((p) => p[0])) > -1e-6, res && res.polys);
  const spun = lib.io.extrusionNode(res.polys, 'Sketch', res.depth, { sketch: res.sketch, mode: res.mode, angle: res.angle });
  ed.addNode(spun);
  check('sketch-spin-solid', Math.abs(solidInfo(spun).volume - Math.PI * 64 * 6) < 12, solidInfo(spun));
  check('sketch-spin-roundtrip', lib.doc.deserializeDoc(lib.doc.serializeDoc(ed.doc)).nodes.find((n) => n.id === spun.id).params.mode === 'revolve');
  reset();
}

// ---------------------------------------------------------------- revolve: an outline that exists already, around an axis that is chosen
{
  // a right-angled triangle, 10 wide and 6 high, with its upright side on the left
  const tri = () => [{ outer: [[0, 0], [10, 0], [0, 6]], holes: [] }];
  const spin = (axis, gap = 0) => { const n = lib.io.extrusionNode(tri(), 'Tri', 10, { mode: 'revolve', axis, gap, sides: 256 }); ed.addNode(n); return n; };
  const vol = (n) => solidInfo(n).volume, pct = (got, want) => Math.abs(got - want) < want * 0.01;
  const left = spin('left'), right = spin('right'), bottom = spin('bottom'), top = spin('top'), middle = spin('middle'), ring = spin('left', 5);
  out.revolve = [left, right, bottom, top, middle, ring].map((n) => +vol(n).toFixed(1));
  check('revolve-left', solidInfo(left).closed && pct(vol(left), Math.PI * 100 * 6 / 3), out.revolve);       // a cone
  check('revolve-right', pct(vol(right), Math.PI * 100 * 6 * 2 / 3), out.revolve);                            // a cylinder less a cone
  check('revolve-bottom', pct(vol(bottom), Math.PI * 36 * 10 / 3), out.revolve);                              // a cone lying down
  check('revolve-top', pct(vol(top), Math.PI * 36 * 10 * 2 / 3), out.revolve);
  check('revolve-middle', pct(vol(middle), 1.2 * Math.PI * (62.5 - 125 / 3)), out.revolve);                   // only the half right of the middle
  check('revolve-gap', pct(vol(ring), Math.PI * 100 * 6 / 3 + Math.PI * 5 * 10 * 6), out.revolve);            // Pappus: the cone plus the area moved 5 mm out
  // an axis that lies flat in the drawing lies flat in the shape: 10 long, 12 across
  const lying = sizeOf(bottom), standing = sizeOf(left);
  check('revolve-lying', near(lying[0], 10, 0.05) && near(lying[1], 12, 0.05) && near(lying[2], 12, 0.05), lying);
  check('revolve-standing', near(standing[0], 20, 0.05) && near(standing[2], 6, 0.05), standing);
  reset();

  // the Shape panel: a sketch that was pulled up is revolved afterwards, and put back
  const items = [{ type: 'poly', pts: [[-20, 0], [-10, 0], [-20, 6]], cut: false }];
  const sketch = { items, depth: 10, sheet: 120, mode: 'extrude', angle: 360 };
  const sk = lib.io.extrusionNode(lib.sketch.sketchOutlines(sketch, 'extrude'), 'Sketch', 10, { sketch, mode: 'extrude', angle: 360 });
  ed.addNode(sk); ed.select([sk.id]); app.inspector.open.params = true; app.inspector.render();
  const pick = (title) => [...document.querySelectorAll('.inspector select')].find((s) => s.title === title);
  const choose = (sel, v) => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); };
  const HOW = 'How the outline becomes a 3D shape', LINE = 'The line the outline is spun around';
  check('panel-make3d', !!pick(HOW) && pick(HOW).value === 'extrude' && !pick(LINE), !!pick(HOW));
  check('panel-extruded', near(vol(sk), 30 * 10, 0.5), vol(sk));
  choose(pick(HOW), 'revolve'); await wait(60);
  check('panel-revolved', sk.params.mode === 'revolve' && sk.params.axis === 'left' && sk.params.sketch.mode === 'revolve' && pct(vol(sk), Math.PI * 100 * 6 / 3), [sk.params.mode, sk.params.axis, vol(sk)]);
  check('panel-axis-list', !!pick(LINE) && [...pick(LINE).options].map((o) => o.value).join() === 'left,right,bottom,top,middle,line', pick(LINE) && [...pick(LINE).options].map((o) => o.value));
  const labels = [...document.querySelectorAll('.inspector .param label')].map((l) => l.textContent.trim());
  check('panel-revolve-settings', labels.some((l) => /Gap to the axis/.test(l)) && labels.some((l) => /Spin angle/.test(l)) && !labels.some((l) => /Twist/.test(l)), labels);
  choose(pick(LINE), 'right'); await wait(60);
  check('panel-axis-right', sk.params.axis === 'right' && pct(vol(sk), Math.PI * 100 * 6 * 2 / 3), [sk.params.axis, vol(sk)]);
  ed.setParam('gap', 5);
  check('panel-gap', pct(vol(sk), Math.PI * 100 * 6 * 2 / 3 + Math.PI * 5 * 10 * 6), vol(sk));
  ed.setParam('gap', 0);
  // the whole of this sketch is left of its centre line: spinning it around that line is refused, and nothing changes
  choose(pick(LINE), 'line'); await wait(60);
  check('panel-line-refused', sk.params.axis === 'right' && pick(LINE).value === 'right' && /Nothing is drawn to the right/.test([...document.querySelectorAll('.toast')].map((x) => x.textContent).join('|')), [sk.params.axis, pick(LINE) && pick(LINE).value]);
  // the Sketch window opens with what the shape says now
  const again = app.openSketch(sk); await wait(250);
  const sel = [...document.querySelectorAll('.modal .sketch-side select')];
  check('sketch-opens-revolved', sel.length === 2 && sel[0].value === 'revolve' && sel[1].value === 'right', sel.map((s) => s.value));
  document.querySelector('.modal').__sketch.setMode('revolve', 180, 'left', 2);
  document.querySelector('.modal').__sketch.done(); await again; await wait(60);
  check('sketch-axis-kept', sk.params.axis === 'left' && sk.params.gap === 2 && sk.params.angle === 180 && sk.params.sketch.axis === 'left' && pct(vol(sk), (Math.PI * 100 * 6 / 3 + Math.PI * 2 * 10 * 6) / 2), [sk.params.axis, sk.params.gap, sk.params.angle, vol(sk)]);
  const back = lib.doc.deserializeDoc(lib.doc.serializeDoc(ed.doc)).nodes.find((n) => n.id === sk.id).params;
  check('revolve-roundtrip', back.mode === 'revolve' && back.axis === 'left' && back.gap === 2 && back.sketch.axis === 'left', [back.mode, back.axis, back.gap]);
  ed.select([sk.id]); app.inspector.render();
  choose(pick(HOW), 'extrude'); await wait(60);
  check('panel-back-to-extrude', sk.params.mode === 'extrude' && near(vol(sk), 300, 0.5) && !pick(LINE), [sk.params.mode, vol(sk)]);
  ed.undo(); await wait(60);
  check('panel-undo', ed.node(sk.id).params.mode === 'revolve', ed.node(sk.id).params.mode);
  reset();

  // an outline that is not a sketch (a scribble, an imported drawing) has no centre line of its own
  const plainOutline = lib.io.extrusionNode(tri(), 'Outline', 10); ed.addNode(plainOutline); ed.select([plainOutline.id]); app.inspector.render();
  choose(pick(HOW), 'revolve'); await wait(60);
  check('outline-revolved', plainOutline.params.mode === 'revolve' && plainOutline.params.axis === 'left' && pct(vol(plainOutline), Math.PI * 100 * 6 / 3) && [...pick(LINE).options].map((o) => o.value).join() === 'left,right,bottom,top,middle', [plainOutline.params.axis, vol(plainOutline)]);
  // a sketch revolved before there was a choice of axis is still spun around its centre line
  const old = lib.io.extrusionNode([{ outer: [[5, 0], [10, 0], [10, 10], [5, 10]], holes: [] }], 'Old', 10, { mode: 'revolve', angle: 360, sides: 96, sketch: { items: [{ type: 'rect', x: 5, y: 0, w: 5, h: 10, cut: false }], depth: 10, sheet: 120, mode: 'revolve', angle: 360 } });
  ed.addNode(old); ed.select([old.id]); app.inspector.render();
  check('old-revolve-line', pick(LINE).value === 'line' && pct(vol(old), Math.PI * 75 * 10), [pick(LINE).value, vol(old)]);
  reset();
}

// ---------------------------------------------------------------- generators
{
  out.generators = {};
  for (const id of ['spurgear', 'gearrack', 'gridbin', 'gridbase', 'knob', 'bracket', 'ventpanel', 'screwhole']) {
    const n = add('gen-' + id);
    const info = solidInfo(n);
    out.generators[id] = { size: sizeOf(n).map((v) => Math.round(v * 100) / 100), volume: Math.round(info.volume || 0), parts: info.parts };
    check('gen-' + id, info.closed && info.volume > 5 && info.parts === 1, out.generators[id]);
  }
  // the honeycomb really is full of holes, inside a solid border
  check('ventpanel-holes', out.generators.ventpanel.volume < 80 * 60 * 2 * 0.6 && out.generators.ventpanel.volume > 80 * 60 * 2 * 0.25, out.generators.ventpanel.volume);
  // spur gear: tip diameter is (teeth + 2) x module
  const gear = add('gen-spurgear');
  check('gear-tip', near(sizeOf(gear)[0], 22 * 1.5, 0.35), sizeOf(gear));
  ed.select([gear.id]); ed.setParam('helix', 20);
  check('gear-helix', solidInfo(gear).closed && near(sizeOf(gear)[2], 6, 0.01), sizeOf(gear));
  // grid bin: 2 x 1 x 3 with its lip is 83.5 x 41.5 x 25.4
  const bin = add('gen-gridbin');
  ed.select([bin.id]); ed.setParam('nx', 2);
  const bs = sizeOf(bin);
  check('gridbin-size', near(bs[0], 83.5, 0.02) && near(bs[1], 41.5, 0.02) && near(bs[2], 25.4, 0.02), bs);
  ed.setParam('lip', 'no'); check('gridbin-nolip', near(sizeOf(bin)[2], 21, 0.02), sizeOf(bin));
  ed.setParam('magnets', '6 x 2 mm'); check('gridbin-magnets', solidInfo(bin).closed, solidInfo(bin));
  // the bin's foot fits the base plate's pocket: together they overlap by nothing much
  const base = add('gen-gridbase');
  check('gridbase-size', near(sizeOf(base)[0], 84, 0.02) && near(sizeOf(base)[2], 4.65, 0.02), sizeOf(base));
  // the screw hole arrives as a hole, 12 mm long
  const hole = add('gen-screwhole');
  check('screwhole', hole.hole === true && near(sizeOf(hole)[2], 12, 0.01) && near(sizeOf(hole)[0], 6.5, 0.1), sizeOf(hole));
  reset();
}

// ---------------------------------------------------------------- picture relief
{
  // a picture that is black on the left half and white on the right
  const c = document.createElement('canvas'); c.width = 40; c.height = 20;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 20, 20); g.fillStyle = '#fff'; g.fillRect(20, 0, 20, 20);
  const data = await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer();
  const heights = await lib.relief.imageToHeights(data, 40);
  check('relief-decode', heights.w === 40 && heights.h === 20 && heights.data[0] < 0.05 && heights.data[39] > 0.95, [heights.w, heights.h]);
  const litho = lib.relief.reliefNode(heights, { width: 78, thin: 1, thick: 3, darkHigh: true }, 'pic');
  ed.addNode(litho);
  const info = solidInfo(litho), s = sizeOf(litho);
  // 39 columns of 2 mm: 19.5 dark columns at 3 mm, one sloping column, 18.5 bright ones at 1 mm; 38 mm deep
  check('relief-solid', info.closed && info.parts === 1, info);
  check('relief-size', near(s[0], 78, 0.01) && near(s[1], 38, 0.01) && near(s[2], 3, 0.01), s);
  check('relief-volume', Math.abs(info.volume - 38 * (19 * 2 * 3 + 2 * 2 + 19 * 2 * 1)) < 2, info.volume);
  const raised = lib.relief.reliefNode(heights, { width: 78, thin: 1, thick: 3, darkHigh: false }, 'pic');
  check('relief-bright-high', raised.params.mesh.positions.length === litho.params.mesh.positions.length && solidInfo(raised).closed);
  // through the dialog
  const pending = app.openRelief({ name: 'half.png', data });
  await wait(250);
  const dlg = document.querySelector('.modal').__relief;
  dlg.state.width = 60; dlg.state.smooth = 0;
  await dlg.load();
  dlg.make();
  const made = await pending;
  check('relief-dialog', made && ed.node(made.id) && near(sizeOf(made)[0], 60, 0.01) && made.name === 'half', made && sizeOf(made));
  check('relief-roundtrip', lib.doc.deserializeDoc(lib.doc.serializeDoc(ed.doc)).nodes.length === ed.doc.nodes.length);
  reset();
}

// ---------------------------------------------------------------- command palette
{
  const { matchScore, paletteCommands, commandPalette } = lib.palette;
  check('palette-score', matchScore('grp', 'Group (union)') > 0 && matchScore('xyz', 'Group') === 0 && matchScore('box', 'Box') > matchScore('box', 'Open Box'));
  const cmds = paletteCommands(app);
  check('palette-commands', cmds.length > 150 && cmds.some((c) => c.label === 'Spur Gear') && cmds.some((c) => c.label === 'Version history…'), cmds.length);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
  await wait(50);
  const input = document.querySelector('.palette-input');
  check('palette-opens', !!input && document.activeElement === input);
  input.value = 'spur gear'; input.dispatchEvent(new Event('input'));
  check('palette-filter', document.querySelector('.palette-row .palette-label').textContent === 'Spur Gear', document.querySelector('.palette-row .palette-label').textContent);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await wait(50);
  check('palette-run', !document.querySelector('.palette') && ed.doc.nodes.length === 1 && ed.doc.nodes[0].kind === 'spurgear', ed.doc.nodes.map((n) => n.kind));
  // from the laser workspace an "add shape" command comes back to 3D first
  app.setViewMode('laser');
  const p = commandPalette(app);
  p.input.value = 'honeycomb'; p.input.dispatchEvent(new Event('input'));
  p.run(0);
  await wait(50);
  check('palette-switch', app.viewMode === 'design' && ed.doc.nodes.length === 2 && ed.doc.nodes[1].kind === 'ventpanel', [app.viewMode, ed.doc.nodes.length]);
  // Escape closes it without doing anything
  commandPalette(app);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check('palette-escape', !document.querySelector('.palette') && ed.doc.nodes.length === 2);
  reset();
}

// ---------------------------------------------------------------- version history
{
  const { platform } = lib;
  await app.newDesign();
  const id = app.designId;
  add('box'); app.dirty = true; await app.flushSave(true);
  check('version-none-yet', (await platform.listVersions(id)).length === 0);
  check('version-keep', await app.keepVersion('One box'));
  add('cylinder', 30, 0); add('sphere', -30, 0); app.dirty = true; await app.flushSave(true);
  let versions = await platform.listVersions(id);
  check('version-listed', versions.length === 1 && versions[0].label === 'One box' && versions[0].shapes === 1, versions.map((v) => [v.label, v.shapes]));
  check('version-hidden-from-designs', !(await platform.listDesigns()).some((m) => m.versionOf) && (await platform.listDesigns()).some((m) => m.id === id));
  // an automatic version: the stored copy is kept once the last version is old enough
  app._versionAt.t = 0;
  add('cone', 0, 30); app.dirty = true; await app.flushSave(true);
  versions = await platform.listVersions(id);
  check('version-auto', versions.length === 2 && versions[0].auto === true && versions[0].shapes === 3, versions.map((v) => [v.label, v.shapes, v.auto]));
  add('roof', 0, -30); app.dirty = true; await app.flushSave(true);
  check('version-auto-waits', (await platform.listVersions(id)).length === 2);
  // going back keeps what was open as a version, and brings the old shapes back
  await lib.versions.restoreVersion(app, versions.find((v) => v.label === 'One box'));
  check('version-restore', app.designId === id && ed.doc.nodes.length === 1 && ed.doc.nodes[0].kind === 'box', ed.doc.nodes.map((n) => n.kind));
  versions = await platform.listVersions(id);
  check('version-before-restore', versions.length === 3 && versions[0].shapes === 5 && /^Before going back/.test(versions[0].label), versions.map((v) => [v.label, v.shapes]));
  check('version-saved-after-restore', lib.doc.deserializeDoc(await platform.loadDesign(id)).nodes.length === 1);
  // the dialog lists them
  const dlg = lib.versions.versionsDialog(app);
  await wait(150);
  check('version-dialog', document.querySelectorAll('.version-row').length === 3, document.querySelectorAll('.version-row').length);
  dlg.close();
  // a design opened from the library: the copy it was opened with becomes the first version when it changes
  await app.newDesign();
  const other = app.designId;
  add('star'); app.dirty = true; await app.flushSave(true);
  check('version-open-saved', await app.openDesign(id) && app.designId === id && ed.doc.nodes.length === 1, [app.designId === id, ed.doc.nodes.length]);
  await wait(200);
  app._versionAt.t = 0;
  add('heart', 20, 20); app.dirty = true; await app.flushSave(true);
  versions = await platform.listVersions(id);
  check('version-from-opened-copy', versions.length === 4 && versions[0].auto === true && versions[0].shapes === 1, versions.map((v) => [v.label, v.shapes, v.auto]));
  check('version-open-other', await app.openDesign(other) && ed.doc.nodes[0].kind === 'star');
  await app.openDesign(id);
  await app.deleteDesign(other);
  // deleting the design takes its versions with it
  await app.deleteDesign(id);
  check('version-deleted-with-design', (await platform.listVersions(id)).length === 0);
}

// ---------------------------------------------------------------- CNC: curves as arcs
{
  const { buildGcode, parseGcode, findArcs, expandMoves } = lib.cnc.gcode;
  const tool = { type: 'end', dia: 3.175 };
  // a 20 mm circle in 96 steps, a square with sharp corners, and a hexagon, each cut 1 mm deep
  const circle = Array.from({ length: 97 }, (_, i) => [30 + 10 * Math.cos((i / 96) * Math.PI * 2), 30 + 10 * Math.sin((i / 96) * Math.PI * 2), -1]);
  const square = [[60, 20, -1], [80, 20, -1], [80, 40, -1], [60, 40, -1], [60, 20, -1]];
  const hexagon = Array.from({ length: 7 }, (_, i) => [100 + 8 * Math.cos((i / 6) * Math.PI * 2), 30 + 8 * Math.sin((i / 6) * Math.PI * 2), -1]);
  // a rounded rectangle: straight sides joined by quarter circles of radius 4, drawn clockwise
  const rounded = [];
  for (const [cx, cy, a0] of [[124, 44, 90], [144, 44, 0], [144, 24, -90], [124, 24, -180]]) for (let i = 0; i <= 12; i++) { const a = ((a0 + 90 - (i / 12) * 90) * Math.PI) / 180; rounded.push([cx + 4 * Math.cos(a), cy + 4 * Math.sin(a), -1]); }
  rounded.push([...rounded[0]]);
  const program = { name: 'Arcs', sections: [{ name: 'Cut', tool, feed: 800, plunge: 200, rpm: 12000, paths: [{ pts: circle }, { pts: square }, { pts: hexagon }, { pts: rounded }] }] };
  const lines = buildGcode(program, { arcs: false }), arcs = buildGcode(program, { arcs: true });
  const count = (text, re) => text.split('\n').filter((l) => re.test(l)).length;
  out.arcs = { linesFile: lines.text.length, arcsFile: arcs.text.length, g2: count(arcs.text, /^G2 /), g3: count(arcs.text, /^G3 /), g1: count(arcs.text, /^G1 /) };
  check('arcs-off-by-default', count(lines.text, /^G[23] /) === 0 && lines.arcs === 0 && buildGcode(program).text === lines.text);
  // the circle is anticlockwise (two arcs of at most 240 degrees), the rounded corners are four clockwise arcs
  check('arcs-found', out.arcs.g3 === 2 && out.arcs.g2 === 4 && arcs.arcs === 6, out.arcs);
  check('arcs-smaller', arcs.text.length < lines.text.length * 0.4, [arcs.text.length, lines.text.length]);
  // corners stay corners: the square and the hexagon are still straight moves
  check('arcs-keep-corners', count(arcs.text, /^G1 X80|^G1 Y40|^G1 X60|^G1 Y20/) >= 4 && count(arcs.text, /^G1 X104 Y36.928/) === 1, arcs.text.split('\n').filter((l) => /X104|Y40/.test(l)));
  // read back, the arc file follows the same path: every point of it is within 0.02 mm of the original route
  const a = parseGcode(arcs.text), b = parseGcode(lines.text);
  const cutsOf = (r) => r.moves.filter((m) => !m.rapid && Math.abs(m.z + 1) < 1e-6);
  const route = cutsOf(b);
  const distTo = (p) => { let best = Infinity; for (let i = 1; i < route.length; i++) { const s = route[i - 1], e = route[i]; const dx = e.x - s.x, dy = e.y - s.y, L = dx * dx + dy * dy; const t = L ? Math.max(0, Math.min(1, ((p.x - s.x) * dx + (p.y - s.y) * dy) / L)) : 0; best = Math.min(best, Math.hypot(p.x - s.x - t * dx, p.y - s.y - t * dy)); } return best; };
  const worst = Math.max(...cutsOf(a).map(distTo));
  out.arcs.worst = worst;
  check('arcs-same-path', worst < 0.02, worst);
  check('arcs-same-length', Math.abs(a.stats.cut - b.stats.cut) < 0.1 && near(a.stats.min[0], b.stats.min[0], 0.01) && near(a.stats.max[1], b.stats.max[1], 0.01), [a.stats.cut, b.stats.cut]);
  // arc ends sit on the arc: the distance to the centre is the same at both ends, as controllers insist
  let pos = [0, 0], bad = 0;
  for (const line of arcs.text.split('\n')) {
    const w = {}; for (const m of line.matchAll(/([XYIJ])(-?[\d.]+)/g)) w[m[1]] = +m[2];
    if (/^G[23] /.test(line)) { const cx = pos[0] + w.I, cy = pos[1] + w.J; if (Math.abs(Math.hypot(pos[0] - cx, pos[1] - cy) - Math.hypot(w.X - cx, w.Y - cy)) > 0.004) bad += 1; }
    if (/^G[0123] /.test(line)) pos = [w.X ?? pos[0], w.Y ?? pos[1]];
  }
  check('arcs-radius-match', bad === 0, bad);
  check('arcs-inches', count(buildGcode(program, { arcs: true, units: 'in' }).text, /^G[23] /) === 6 && buildGcode(program, { arcs: true, post: 'linuxcnc' }).text.includes('G91.1'));
  // helical or sloping moves are left alone
  const ramp = circle.map((p, i) => [p[0], p[1], -i / 96]);
  check('arcs-flat-only', findArcs(expandMoves({ sections: [{ tool, feed: 800, plunge: 200, paths: [{ pts: ramp }] }] })).size === 0);
  // the simulated controller runs the arc file without complaint
  const sim = new lib.cnc.GrblSim({ settings: { 22: 0 } });
  sim._boot(false);
  let errors = 0;
  check('arcs-sim-checks', sim._line('G1 X0 Y0 F500') === 'ok' && sim._line('G2 X10 Y0 I4 J0') === 'error:33' && sim._line('G2 X10 Y0 I5 J0') === 'ok' && sim._line('G91.1') === 'ok');
  sim._boot(false);
  for (const line of arcs.text.split('\n')) { const res = sim._line(line); if (typeof res === 'string' && res.startsWith('error')) errors += 1; }
  check('arcs-sim-accepts', errors === 0, errors);
  // the setting is offered in CNC setup and reaches the output options
  app.cnc.saveCfg({ arcs: true });
  check("arcs-setting", app.cnc.outOpts().arcs === true);
  app.cnc.saveCfg({ arcs: false });
}

// ---------------------------------------------------------------- objects list: groups open up, and a search box
{
  await app.newDesign();
  const a = add('box', 0, 0), b = add('cylinder-hole', 0, 0), c = add('sphere', 40, 0);
  ed.rename(c.id, 'Ball');
  ed.select([a.id, b.id]); await ed.group('union');
  const group = ed.selectedNodes()[0];
  if (!app.outliner.classList.contains('open')) app.toggleOutliner();
  const rows = () => [...app.outliner.querySelectorAll('.outliner-row')];
  const names = () => rows().map((r) => r.querySelector('.name').textContent);
  check('outliner-top', rows().length === 2 && names().includes('Ball') && names().includes('Group 1'), names());
  app.outliner.querySelector('.outliner-twist[aria-expanded]').click();
  check('outliner-parts', rows().length === 4 && app.outliner.querySelectorAll('.outliner-part').length === 2 && names().includes('Cylinder 1'), names());
  // a part selects the group it belongs to
  ed.clearSelection();
  app.outliner.querySelector('.outliner-part').click();
  check('outliner-part-selects-group', ed.selection.size === 1 && ed.selection.has(group.id));
  // searching finds parts inside groups as well, and keeps the box's text
  const search = app.outliner.querySelector('input[type=search]');
  search.value = 'cyl'; search.dispatchEvent(new Event('input'));
  check('outliner-search', names().join('|') === 'Group 1|Cylinder 1' && app.outliner.querySelector('input[type=search]') === search && search.value === 'cyl', names());
  search.value = 'ball'; search.dispatchEvent(new Event('input'));
  check('outliner-search-top', names().join('|') === 'Ball' && /1 of 2/.test(app.outliner.querySelector('.outliner-head').textContent), names());
  search.value = 'zzz'; search.dispatchEvent(new Event('input'));
  check('outliner-search-none', rows().length === 0 && /No objects match/.test(app.outliner.textContent));
  search.value = ''; search.dispatchEvent(new Event('input'));
  check('outliner-search-cleared', rows().length === 4);
  app.toggleOutliner();
  reset();
}

// ---------------------------------------------------------------- more sides on round shapes
{
  // a user asked for 128 sides, up from 96: shapes that are round one way go to 256, ball shapes to 128
  const { MAX_SIDES, MAX_STEPS } = lib.shapes;
  const tris = (n) => { const g = lib.geometry.getGeometry(n); return (g.index ? g.index.count : g.attributes.position.count) / 3; };
  const limit = (kind, key) => KINDS[kind].params.find((d) => d.key === key).max;
  check('sides-limits', MAX_SIDES === 256 && MAX_STEPS === 128, [MAX_SIDES, MAX_STEPS]);
  for (const kind of ['cylinder', 'teardrop', 'cone', 'torus', 'tube', 'ring', 'cup', 'extrusion']) check('sides-max-' + kind, limit(kind, 'sides') === 256, limit(kind, 'sides'));
  for (const kind of ['sphere', 'halfsphere', 'paraboloid', 'capsule', 'egg', 'bowl']) check('steps-max-' + kind, limit(kind, 'steps') === 128, limit(kind, 'steps'));
  check('sides-max-pipe', limit('bentpipe', 'sides') === 128 && limit('roundroof', 'sides') === 128, [limit('bentpipe', 'sides'), limit('roundroof', 'sides')]);
  reset();
  // typed into the Sides box: 128 is taken as it is, and a number past the limit stops at 256
  const cyl = add('cylinder'); ed.select([cyl.id]); app.inspector.render();
  const box = () => [...app.inspector.host.querySelectorAll('.param')].find((p) => p.querySelector('label') && p.querySelector('label').textContent.trim() === 'Sides').querySelector('input.input');
  const type = (v) => { const el = box(); el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); };
  type(128); check('sides-typed-128', cyl.params.sides === 128 && tris(cyl) === 4 * 128 && solidInfo(cyl).closed, [cyl.params.sides, tris(cyl)]);
  type(400); check('sides-typed-past', cyl.params.sides === 256 && tris(cyl) === 4 * 256 && solidInfo(cyl).closed, [cyl.params.sides, tris(cyl)]);
  out.sidesSlider = +box().parentElement.querySelector('input[type=range]').max;
  check('sides-slider', out.sidesSlider === 256, out.sidesSlider);
  // a tube used to stop at 96 sides whatever its setting said
  const tb = add('tube', 40, 0); ed.select([tb.id]); ed.setParam('sides', 96); const t96 = tris(tb);
  ed.setParam('sides', 256); check('tube-256', near(tris(tb) / t96, 256 / 96, 1e-6) && solidInfo(tb).closed, [t96, tris(tb)]);
  for (const [id, key, n] of [['cone', 'sides', 256], ['ring', 'sides', 256], ['torus', 'sides', 256], ['cup', 'sides', 256], ['sphere', 'steps', 128], ['capsule', 'steps', 128], ['bowl', 'steps', 128]]) {
    const s = add(id, 80, 0); ed.select([s.id]); ed.setParam(key, 96); const before = tris(s);
    ed.setParam(key, n); check('more-' + id, tris(s) > before && solidInfo(s).closed, [before, tris(s)]);
    ed.deleteSelection();
  }
  reset();
  // an 80 mm round hole through a plate: at 256 sides the hole is within 0.02% of a true circle
  const plate = add('box'); ed.select([plate.id]); ed.setSize('x', 100); ed.setSize('y', 100); ed.setSize('z', 10); ed.setPosition('x', 0); ed.setPosition('y', 0); ed.setPosition('z', 0);
  const hole = add('cylinder-hole'); ed.select([hole.id]); ed.setParam('sides', 256);
  ed.setSize('x', 80); ed.setSize('y', 80); ed.setSize('z', 14); ed.setPosition('x', 10); ed.setPosition('y', 10); ed.setPosition('z', -2);
  ed.select([plate.id, hole.id]); await ed.group('union');
  const cut = 100000 - ed.measureNodes(ed.selectedNodes()).volume, gon = (n) => (n / 2) * 1600 * Math.sin((2 * Math.PI) / n) * 10, round = Math.PI * 16000;
  out.hole256 = +cut.toFixed(1);
  check('hole-256', near(cut, gon(256), 2) && round - cut < round * 0.0002 && round - gon(96) > 4 * (round - cut), [cut, gon(256), round]);
  reset();
}

return { out, fails };
