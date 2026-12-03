// More version 2 features, run inside the app:  node tools/run.js --smoke=tools/smoke-v2b.js --shots=<folder>
const app = window.dabble, ed = app.editor, vp = app.viewport;
const lib = window.dabbleLib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const dir = window.__shotDir;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { if (!dir) return; vp.renderNow(); await wait(350); await window.dabbleNative.smokeShot(dir + '/' + name + '.png'); };
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const sizeOf = (n) => { const b = ed.bounds([n]); return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]; };
const solidInfo = (n) => lib.solid.inspectSolid(lib.geometry.getGeometry(n).toNonIndexed());
const reset = () => { ed.selectAll(); ed.deleteSelection(); };
const text = (bytes) => new TextDecoder('latin1').decode(bytes);
document.querySelectorAll('.modal-head .btn').forEach((b) => b.click());

// ---------------------------------------------------------------- section view
{
  const box = add('box', 0, 0), ball = add('sphere', 40, 0);
  // the section view cuts the shapes themselves; the slicing view in Mesh tools cuts the whole picture
  const planes = () => (app.section.on ? [app.section.plane()] : vp.renderer.clippingPlanes);
  check('section-off', planes().length === 0 && !app.section.on);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
  check('section-on', app.section.on && planes().length === 1 && app.btn.section.classList.contains('active') && app.section.el.classList.contains('open'));
  // by default it cuts across Z at the middle: what is above 10 mm is hidden
  check('section-z', planes()[0].normal.z === -1 && near(planes()[0].constant, 10) && planes()[0].distanceToPoint({ x: 0, y: 0, z: 15 }) < 0 && planes()[0].distanceToPoint({ x: 0, y: 0, z: 5 }) > 0, [planes()[0].normal, planes()[0].constant]);
  check('section-insides', [...ed.meshes.values()].every((m) => m.material.side === 2 && m.material.clippingPlanes[0] === app.section.plane()) && vp.renderer.clippingPlanes.length === 0);
  await shot('s-section-z');
  app.section.el.querySelector('[data-axis="x"]').click();
  const [lo, hi] = app.section.range();
  check('section-x', app.section.axis === 'x' && planes()[0].normal.x === -1 && near(lo, -10) && near(hi, 50) && near(app.section.pos, 20), [lo, hi, app.section.pos]);
  const slider = app.section.el.querySelector('input[type=range]');
  slider.value = 0; slider.dispatchEvent(new Event('input'));
  check('section-slider', near(planes()[0].constant, 0) && app.section.el.querySelector('.input').value === '0');
  app.section.set(true, { flip: true });
  check('section-flip', planes()[0].normal.x === 1 && planes()[0].distanceToPoint({ x: 5, y: 0, z: 0 }) > 0);
  await shot('s-section-x');
  // the slicing view in Mesh tools and the section view do not fight over the picture
  app.meshPanel.setSlice(true, 5);
  check('section-vs-slice', !app.section.on && planes().length === 1 && planes()[0].normal.z === -1);
  app.section.set(true);
  check('slice-vs-section', app.section.on && !app.meshPanel.sliceOn);
  app.section.set(false);
  check('section-closed', planes().length === 0 && [...ed.meshes.values()].every((m) => m.material.side === 0 && !m.material.clippingPlanes) && !app.section.el.classList.contains('open'));
  void box; void ball;

  // ---- measuring snaps to corners
  const r = vp.canvas.getBoundingClientRect();
  const mesh = ed.meshes.get(box.id);
  const hit = { mesh, point: new lib.THREE.Vector3(9.7, -9.8, 19.9) };
  const snapped = ed.snapToCorner(hit, 9);
  check('measure-snap', near(snapped.x, 10, 1e-3) && near(snapped.y, -10, 1e-3) && near(snapped.z, 20, 1e-3), snapped.toArray());
  const far = ed.snapToCorner({ mesh, point: new lib.THREE.Vector3(0, -10, 10) }, 9);
  check('measure-no-snap', near(far.x, 0) && near(far.z, 10), far.toArray());
  // through the tool: two corners of the box top are 20 mm apart
  const pending = app.measureTool();
  await wait(50);
  check('measure-started', ed.tool === 'pick' && ed.picking && ed.picking.snap === true);
  ed.picking.points.push({ point: new lib.THREE.Vector3(-10, -10, 20), normal: new lib.THREE.Vector3(0, 0, 1), node: box });
  ed.picking.points.push({ point: new lib.THREE.Vector3(10, -10, 20), normal: new lib.THREE.Vector3(0, 0, 1), node: box });
  const p = ed.picking; ed.picking = null; ed.setTool('select'); p.done(p.points);
  await pending;
  check('measure-result', app.meshPanel.lastMeasure && near(app.meshPanel.lastMeasure.distance, 20) && near(app.meshPanel.lastMeasure.dx, 20), app.meshPanel.lastMeasure);
  app.meshPanel.result = null; app.meshPanel.clearOverlay(); app.showSideTab('shapes');
  void r;
  reset();
}

// ---------------------------------------------------------------- one file per part
{
  const a = add('box', 30, 40), b = add('cylinder', -30, 0), hole = add('box-hole', 0, -40);
  ed.rename(a.id, 'Base plate');
  const zip = await lib.io.exportParts(ed, 'stl', {});
  check('parts-zip', zip.extension === 'zip' && zip.data[0] === 0x50 && zip.data[1] === 0x4b && zip.files.length === 2, zip.files);
  check('parts-names', zip.files[0] === 'Base_plate_1.stl' && zip.files[1] === 'cylinder_2.stl' && text(zip.data).includes('Base_plate_1.stl'), zip.files);
  // each part is set down in the middle of the plate: the box's STL spans -10..10, 0..20
  const one = await lib.io.exportParts(ed, 'stl', { selectedOnly: false, onPlate: true });
  check('parts-size', one.data.length > 84 * 2 + 12 * 50 && one.data.length < 40000, one.data.length);
  ed.select([a.id]);
  const sel = await lib.io.exportParts(ed, '3mf', { selectedOnly: true });
  check('parts-selected', sel.files.length === 1 && sel.files[0] === 'Base_plate_1.3mf');
  for (const f of ['obj', 'glb']) { const z = await lib.io.exportParts(ed, f, {}); check('parts-' + f, z.files.length === 2 && z.files.every((n) => n.endsWith('.' + f))); }
  let threw = false; try { await lib.io.exportParts(ed, 'svg', {}); } catch { threw = true; }
  check('parts-no-svg', threw);
  void hole;

  // ---------------------------------------------------------------- dimensioned drawing
  ed.select([a.id]); ed.setSize('x', 60); ed.setSize('z', 12);
  const d = lib.drawing.layoutDrawing(ed, { title: 'Test part', units: 'mm' });
  out.drawing = { scale: d.scale, size: d.size.map((v) => Math.round(v * 100) / 100), counts: d.counts, items: d.items.length };
  // the box now spans 60 in X; with the cylinder the design is 120 wide, 60 deep and 20 tall
  check('drawing-size', near(d.size[0], 120, 0.01) && near(d.size[1], 60, 0.01) && near(d.size[2], 20, 0.01), d.size);
  check('drawing-scale', d.scale === '1:1' && d.w === 297 && d.h === 210);
  const labels = d.items.filter((i) => i.t === 'text').map((i) => i.text);
  check('drawing-dims', labels.includes('120 mm') && labels.filter((t) => t === '60 mm').length === 2 && labels.includes('20 mm') && labels.includes('TOP') && labels.includes('FRONT') && labels.includes('RIGHT SIDE') && labels.includes('Test part'), labels);
  // three views, each with an outline from the solid kernel, all inside the sheet
  check('drawing-outline', d.counts.outline >= 3 && d.counts.edges > 20, d.counts);
  check('drawing-on-sheet', d.items.every((i) => (i.pts || [[i.x, i.y]]).every((q) => q[0] >= 9.9 && q[0] <= 287.1 && q[1] >= 9.9 && q[1] <= 200.1)));
  const svg = lib.drawing.exportDrawing(ed, 'svg', { title: 'Test part' });
  check('drawing-svg', svg.extension === 'svg' && svg.data.startsWith('<?xml') && svg.data.includes('width="297mm"') && svg.data.includes('>120 mm</text>') && (svg.data.match(/<path/g) || []).length > 20);
  const pdf = lib.drawing.exportDrawing(ed, 'pdf', { title: 'Test (part)' });
  const pt = text(pdf.data);
  // a well-formed PDF: every cross-reference entry points at its object
  const xref = +pt.slice(pt.lastIndexOf('startxref') + 9).trim().split('\n')[0];
  const offsets = pt.slice(xref).split('\n').slice(3, 8).map((l) => +l.slice(0, 10));
  check('drawing-pdf', pdf.extension === 'pdf' && pt.startsWith('%PDF-1.4') && pt.trimEnd().endsWith('%%EOF') && pt.startsWith('xref', xref) && offsets.every((o, i) => pt.startsWith(`${i + 1} 0 obj`, o)), [xref, offsets]);
  check('drawing-pdf-text', pt.includes('(120 mm) Tj') && pt.includes('(Test \\(part\\)) Tj') && pt.includes('/MediaBox [0 0 841.89 595.276]'));
  // inches, a big design (scaled down) and a selection
  ed.setSize('x', 600);
  const big = lib.drawing.layoutDrawing(ed, { units: 'in' });
  check('drawing-big', big.scale === '1:5' && big.items.some((i) => i.t === 'text' && / in$/.test(i.text)), big.scale);
  ed.select([b.id]);
  const part = lib.drawing.layoutDrawing(ed, { selectedOnly: true });
  check('drawing-selected', near(part.size[0], 20, 0.01) && part.scale === '2:1', [part.size, part.scale]);
  // through the Download dialog
  lib.dialogs.exportDialog(app); await wait(100);
  const btns = [...document.querySelectorAll('.format-btn b')].map((x) => x.textContent);
  check('export-dialog', btns.includes('Drawing .PDF') && btns.includes('Drawing .SVG') && /separate file for each part/.test(document.querySelector('.modal').textContent), btns);
  await shot('s-export-dialog');
  document.querySelector('.modal-head .btn').click();
  reset();
}

// ---------------------------------------------------------------- more generators
{
  out.generators = {};
  for (const id of ['pulley', 'coilspring', 'enclosure', 'wallhook', 'cableclip']) {
    const n = add('gen-' + id);
    const info = solidInfo(n);
    out.generators[id] = { size: sizeOf(n).map((v) => Math.round(v * 100) / 100), volume: Math.round(info.volume || 0), parts: info.parts };
    check('gen-' + id, info.closed && info.volume > 5 && info.parts === (id === 'enclosure' ? 2 : 1), out.generators[id]);
  }
  // GT2, 20 teeth: 12.73 pitch diameter less 0.508, plus a 1.5 mm flange each side; 6 mm belt + 1 + two 1 mm flanges
  const g = out.generators;
  check('pulley-size', near(g.pulley.size[0], 12.22 + 3, 0.05) && near(g.pulley.size[2], 9, 0.02), g.pulley.size);
  check('spring-size', near(g.coilspring.size[0], 16, 0.05) && near(g.coilspring.size[2], 30, 0.02), g.coilspring.size);
  check('enclosure-size', near(g.enclosure.size[0], 80 * 2 + 8, 0.05) && near(g.enclosure.size[1], 50, 0.05) && near(g.enclosure.size[2], 25, 0.02), g.enclosure.size);
  check('hook-size', near(g.wallhook.size[1], 18, 0.02) && near(g.wallhook.size[2], 55, 0.05) && near(g.wallhook.size[0], 4 + 16 + 4, 0.1), g.wallhook.size);
  check('clip-size', near(g.cableclip.size[1], 10, 0.02) && near(g.cableclip.size[2], 4.6 + Math.sqrt(4.6 * 4.6 - 2.1 * 2.1), 0.05), g.cableclip.size);
  const box = add('gen-enclosure'); ed.select([box.id]); ed.setParam('part', 'lid');
  check('enclosure-lid', solidInfo(box).parts === 1 && near(sizeOf(box)[2], 2 + 3, 0.05), sizeOf(box));
  ed.setParam('part', 'box'); check('enclosure-box', solidInfo(box).parts === 1 && near(sizeOf(box)[2], 25, 0.02));
  ed.clearSelection(); app.fit();
  await shot('s-generators');
  reset();
}

// ---------------------------------------------------------------- lithophane: frame and curve
{
  const c = document.createElement('canvas'); c.width = 60; c.height = 40;
  const g = c.getContext('2d'); const grad = g.createLinearGradient(0, 0, 60, 0); grad.addColorStop(0, '#000'); grad.addColorStop(1, '#fff'); g.fillStyle = grad; g.fillRect(0, 0, 60, 40);
  const data = await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer();
  const heights = await lib.relief.imageToHeights(data, 60);
  const flat = lib.relief.reliefNode(heights, { width: 59, thin: 1, thick: 3 }, 'flat'); ed.addNode(flat);
  const framed = lib.relief.reliefNode(heights, { width: 59, thin: 1, thick: 3, frame: 4 }, 'framed'); ed.addNode(framed);
  const fi = solidInfo(framed), fs = sizeOf(framed);
  check('litho-frame', fi.closed && fi.parts === 1 && near(fs[0], 67, 0.01) && near(fs[1], 47, 0.01) && near(fs[2], 3, 0.01), fs);
  // the frame is full thickness all round: 4 mm of 3 mm material on each side of the picture
  check('litho-frame-volume', fi.volume > solidInfo(flat).volume + (67 * 47 - 59 * 39) * 3 * 0.9, [fi.volume, solidInfo(flat).volume]);
  const half = lib.relief.reliefNode(heights, { width: 59, thin: 1, thick: 3, curve: 180 }, 'curved'); ed.addNode(half);
  const hi = solidInfo(half), hs = sizeOf(half), R = 59 / Math.PI;
  // half a tube, as tall as the picture: thick (3 mm) at the dark end, thin (1 mm) at the bright end, 2 mm in the middle
  check('litho-curved', hi.closed && hi.parts === 1 && hi.genus === 0, hi);
  check('litho-curved-size', near(hs[0], 2 * R + 4, 0.2) && near(hs[1], R + 2, 0.2) && near(hs[2], 39, 0.01), [hs, R]);
  check('litho-curved-volume', Math.abs(hi.volume - solidInfo(flat).volume) < solidInfo(flat).volume * 0.12, [hi.volume, solidInfo(flat).volume]);
  const wide = lib.relief.reliefNode(heights, { width: 59, thin: 1, thick: 3, curve: 340, frame: 2 }, 'tube'); ed.addNode(wide);
  check('litho-tube', solidInfo(wide).closed && solidInfo(wide).parts === 1, solidInfo(wide));
  reset();
  const pending = app.openRelief({ name: 'fade.png', data });
  await wait(300);
  const dlg = document.querySelector('.modal').__relief;
  dlg.state.curve = 120; dlg.state.frame = 3; dlg.state.width = 80;
  await dlg.load();
  check('litho-dialog-fields', /Shape/.test(document.querySelector('.modal').textContent) && /curved through 120/.test(document.querySelector('.modal').textContent) && /3 mm frame/.test(document.querySelector('.modal').textContent));
  await shot('s-relief-dialog');
  dlg.make();
  const made = await pending;
  check('litho-dialog-made', made && solidInfo(made).closed && sizeOf(made)[0] < 86 && sizeOf(made)[1] > 8, made && sizeOf(made));
  await shot('s-relief-curved');
  reset();
}

return { out, fails };
