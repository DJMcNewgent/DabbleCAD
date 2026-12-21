// 3D printing: the printer's facts and its measured fit, the fit test, sockets cut with a gap,
// test pieces, and the print check that shows and fixes what it finds.
//   node tools/run.js --smoke=tools/smoke-print.js [--shots=<folder>]
const app = window.dabble, ed = app.editor;
const lib = window.dabbleLib;
const { THREE, meshops: MO, printer: PR, fittools: FT, printfix: PF, printcheck: PC, fitui: FU, printdialog: PD, generators: GEN } = lib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const within = (a, b, frac) => Math.abs(a - b) <= Math.abs(b) * frac;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const sizeOf = (n) => { const b = ed.bounds([n]); return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]; };
const solidOf = (M) => lib.solid.inspectSolid(MO.meshToGeo(M));
const info = (n) => solidOf(MO.nodeToMesh(n));
const reset = () => { ed.selectAll(); ed.deleteSelection(); };
const closeModals = () => document.querySelectorAll('.modal-backdrop').forEach((b) => b.remove());
const shot = async (name) => { if (window.__shotDir) { app.fit(); await wait(500); await window.dabbleNative.smokeShot(window.__shotDir + '/' + name + '.png'); } };
const box = (w, d, hh, x = 0, y = 0) => { const n = add('box', x, y); ed.select([n.id]); ed.setShapeSize(0, w, false); ed.setShapeSize(1, d, false); ed.setShapeSize(2, hh, true); ed.placeAt(n, x, y); ed.sync(); return ed.node(n.id); };
const lift = (n, dx, dy, dz) => { ed.applyWorld([n], ed.startMatrices([n]), new THREE.Matrix4().makeTranslation(dx, dy, dz)); ed.sync(); ed.commit(); };
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);
const before = JSON.parse(JSON.stringify({ printer: app.settings.printer || null, bed: app.settings.bed || null }));

// ---------------------------------------------------------------- 1. my printer and the measured fit
{
  app.setPrinter({ ...PR.DEFAULT_PRINTER, bed: { ...PR.DEFAULT_PRINTER.bed } });
  const p = app.printer();
  out.printer = p;
  check('printer-defaults', p.bed.x === 220 && p.nozzle === 0.4 && p.fit === 0.2 && p.material === 'PLA', p);
  check('fit-default', near(PR.fitGap(), 0.2));
  const lidDef = (kind) => lib.shapes.defaultParams(kind).clearance;
  const tight = lidDef('lidbox');
  app.setPrinter({ fit: 0.35 });
  check('fit-saved', near(PR.fitGap(), 0.35) && near(app.settings.printer.fit, 0.35), PR.fitGap());
  const loose = lidDef('lidbox');
  out.lidClearance = [tight, loose];
  check('generators-follow-fit', near(loose - tight, 0.15, 1e-6), [tight, loose]);
  // a shape that is already there keeps its own clearance
  const n = add('gen-lidbox');
  check('new-shape-takes-fit', near(n.params.clearance, loose), n.params.clearance);
  app.setPrinter({ fit: 0.2 });
  check('old-shape-keeps-fit', near(ed.node(n.id).params.clearance, loose));
  check('bed-kept-for-old-code', app.settings.bed.x === 220 && app.settings.bed.z === 250, app.settings.bed);
  reset();

  // the dialog
  const m = FU.printerDialog(app), t = m.el.__tool;
  t.state.x = 256; t.state.y = 256; t.state.z = 256; t.state.material = 'PETG'; t.state.infill = 20; t.state.fit = 0.25;
  t.run();
  const q = app.printer();
  check('printer-dialog-saves', q.bed.x === 256 && q.material === 'PETG' && q.infill === 20 && near(PR.fitGap(), 0.25), q);
  closeModals();
  app.setPrinter({ ...PR.DEFAULT_PRINTER, bed: { ...PR.DEFAULT_PRINTER.bed } });
  // plastic: a solid block against one with walls and infill
  const use = PR.plasticUse(20 * 20 * 20, 6 * 400, app.printer());
  out.plastic = use;
  check('plastic-less-than-solid', use.cm3 > 1 && use.cm3 < 8 * 0.6 && use.grams > 1 && use.metres > 0.3, use);
}

// ---------------------------------------------------------------- 2. the fit test piece
{
  const gaps = GEN.fitTestGaps({ gap: 0.1, step: 0.05, count: 6 });
  check('fit-test-gaps', gaps.length === 6 && near(gaps[0], 0.1) && near(gaps[5], 0.35), gaps);
  const n = FU.addFitTest(ed);
  const i = info(n), s = sizeOf(n);
  out.fitTest = { size: s.map((v) => +v.toFixed(1)), closed: i.closed, volume: +i.volume.toFixed(0) };
  check('fit-test-solid', i.closed && i.volume > 500, out.fitTest);
  check('fit-test-small', s[0] < 120 && s[1] < 60 && s[2] <= 30, s);
  await shot('print-fittest');
  const m = FU.fitTestDialog(app), t = m.el.__tool;
  t.state.fit = 0.15; t.run();
  check('fit-test-dialog-saves', near(PR.fitGap(), 0.15), PR.fitGap());
  app.setPrinter({ fit: 0.2 });
  closeModals(); reset();
}

// ---------------------------------------------------------------- 3. grow a shape; cut a socket with room
{
  const n = box(20, 20, 20);
  const M = MO.nodeToMesh(n);
  const big = FT.offsetMesh(M, 0.5), bb = MO.meshBounds(big);
  out.offset = bb.size.map((v) => +v.toFixed(3));
  check('offset-grows-each-side', bb.size.every((v) => near(v, 21, 0.01)), bb.size);
  check('offset-closed', solidOf(big).closed && within(solidOf(big).volume, 21 * 21 * 21, 0.01), solidOf(big).volume);
  const cyl = add('cylinder', 60, 0);
  const cs = sizeOf(cyl), grown = MO.meshBounds(FT.offsetMesh(MO.nodeToMesh(cyl), 0.3)).size;
  check('offset-round', near(grown[0], cs[0] + 0.6, 0.05) && near(grown[2], cs[2] + 0.6, 0.02), [cs, grown]);
  reset();

  // a 10 mm peg sunk 6 mm into the top of a block
  const body = box(40, 40, 20), peg = box(10, 10, 10);
  lift(peg, 0, 0, 14);
  const bodyVol = info(body).volume;
  const pegId = peg.id, pegMatrix = [...peg.matrix];
  const made = await FU.makeSocket(ed, ed.node(peg.id), ed.node(body.id), { gap: 0.2, open: 'top' });
  const gi = info(made);
  const want = bodyVol - 10.4 * 10.4 * 6.2;
  out.socket = { volume: +gi.volume.toFixed(1), want: +want.toFixed(1), closed: gi.closed };
  check('socket-is-group', made && made.type === 'group' && made.children.length === 2 && made.children[1].hole === true, made && made.type);
  check('socket-volume', gi.closed && within(gi.volume, want, 0.004), out.socket);
  check('socket-leaves-part', ed.node(pegId) && ed.node(pegId).matrix.every((v, k) => near(v, pegMatrix[k], 1e-9)));
  await shot('print-socket');
  ed.undo();
  check('socket-undo', ed.doc.nodes.length === 2 && ed.doc.nodes.every((x) => x.type === 'shape'), ed.doc.nodes.map((x) => x.type));
  // closed all round: only the part's own shape, grown, is cut
  const made2 = await FU.makeSocket(ed, ed.node(pegId), ed.doc.nodes.find((x) => x.id !== pegId), { gap: 0.3, open: 'none' });
  const want2 = bodyVol - 10.6 * 10.6 * 6.3;
  check('socket-own-shape', within(info(made2).volume, want2, 0.004), [info(made2).volume, want2]);
  // the dialog takes the bigger shape as the one that gets the socket
  ed.undo();
  ed.select(ed.doc.nodes.map((x) => x.id));
  const m = FU.makeFitDialog(app), t = m.el.__tool;
  check('fit-dialog-roles', t.roles().plug.id === pegId, t.roles().plug.id);
  check('fit-dialog-starts-at-printer-fit', near(t.state.gap, 0.2), t.state.gap);
  t.state.open = 'top'; await t.run(); await wait(50);
  check('fit-dialog-cuts', ed.doc.nodes.some((x) => x.type === 'group') && within(info(ed.doc.nodes.find((x) => x.type === 'group')).volume, want, 0.004));
  closeModals(); reset();
}

// ---------------------------------------------------------------- 4. a test piece cut out of a design
{
  const body = box(80, 60, 30), peg = box(10, 10, 20, 20, 10);
  lift(peg, 0, 0, 20);
  const bb = ed.worldBounds([peg]);
  const at = [(bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, 30];
  const count = ed.doc.nodes.length;
  const fresh = FU.addTestPiece(ed, at, [24, 24, 30]);
  const fb = ed.worldBounds(fresh), fs = fb.getSize(new THREE.Vector3());
  out.testPiece = { parts: fresh.length, size: [fs.x, fs.y, fs.z].map((v) => +v.toFixed(2)), minZ: +fb.min.z.toFixed(3) };
  check('test-piece-two-parts', fresh.length === 2 && ed.doc.nodes.length === count + 2, fresh.length);
  check('test-piece-size', near(fs.x, 24, 0.01) && near(fs.y, 24, 0.01) && fs.z <= 30.01, out.testPiece);
  check('test-piece-on-plate', near(fb.min.z, 0, 1e-3), fb.min.z);
  check('test-piece-beside', fb.min.x > ed.worldBounds([ed.node(body.id), ed.node(peg.id)]).max.x + 5);
  check('test-piece-solid', fresh.every((x) => info(x).closed));
  check('test-piece-keeps-design', near(info(ed.node(body.id)).volume, 80 * 60 * 30, 1));
  await shot('print-testpiece');
  ed.undo();
  check('test-piece-undo', ed.doc.nodes.length === count);
  let threw = false;
  try { FU.addTestPiece(ed, [900, 900, 0], [5, 5, 5]); } catch (e) { threw = true; }
  check('test-piece-nothing-there', threw);
  reset();
}

// ---------------------------------------------------------------- 5. split to fit the bed
{
  check('pieces-fit-already', PF.piecesToFit([100, 100, 50], [220, 220, 250]).counts.join() === '1,1,1');
  check('pieces-long', PF.piecesToFit([500, 100, 50], [220, 220, 250]).counts.join() === '3,1,1', PF.piecesToFit([500, 100, 50], [220, 220, 250]));
  const n = box(300, 120, 40);
  const vol = info(n).volume;
  const res = PF.splitToFit(MO.nodeToMesh(n), [220, 220, 250], { style: 'dowel', diameter: 4, length: 8, clearance: 0.2, count: 2 });
  const sizes = res.pieces.map((p) => MO.meshBounds(p).size.map((v) => +v.toFixed(1)));
  out.splitToFit = { pieces: res.pieces.length, pegs: res.pegs.length, sizes };
  check('split-two-pieces', res.pieces.length === 2 && res.pegs.length >= 1, out.splitToFit);
  check('split-pieces-fit', sizes.every((s) => s[0] <= 216 && s[1] <= 216 && s[2] <= 246), sizes);
  const sum = res.pieces.reduce((a, p) => a + solidOf(p).volume, 0);
  check('split-keeps-volume', sum < vol && sum > vol * 0.99 && res.pieces.every((p) => solidOf(p).closed), [sum, vol]);
  // from the print check
  const done = FU.splitNodesToFit(app, [n.id]);
  check('split-fix-replaces', done.pieces === 2 && !ed.node(n.id) && ed.doc.nodes.filter((x) => /piece/.test(x.name)).length === 2, done);
  await shot('print-split');
  ed.undo();
  check('split-fix-undo', !!ed.node(n.id) && ed.doc.nodes.length === 1);
  reset();
}

// ---------------------------------------------------------------- 6. the eased bottom edge
{
  const n = box(30, 30, 10);
  const geo = MO.meshToGeo(MO.nodeToMesh(n));
  const eased = PF.easeBottom(geo, 0.4);
  const a = lib.solid.inspectSolid(geo), b = lib.solid.inspectSolid(eased);
  out.ease = { before: +a.volume.toFixed(1), after: +b.volume.toFixed(1) };
  // a 45° slope of 0.4 mm round a 30 mm square takes about perimeter × c² / 2 away
  check('ease-takes-a-little', b.closed && b.volume < a.volume && a.volume - b.volume < 120 * 0.4 * 0.4 * 0.75 && a.volume - b.volume > 120 * 0.4 * 0.4 * 0.25, out.ease);
  eased.computeBoundingBox();
  const eb = eased.boundingBox;
  check('ease-keeps-size', near(eb.max.x - eb.min.x, 30, 0.01) && near(eb.max.z - eb.min.z, 10, 0.01), [eb.min, eb.max]);
  // the outline on the plate is smaller by the ease on every side
  let lowW = 0; { const p = eased.attributes.position; let lo = Infinity, hi = -Infinity; for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i) - eb.min.z) < 1e-4) { lo = Math.min(lo, p.getX(i)); hi = Math.max(hi, p.getX(i)); } lowW = hi - lo; }
  check('ease-bottom-outline', near(lowW, 30 - 0.8, 0.02), lowW);
  reset();
}
{
  // the same through Export: the part on the plate is eased, the one standing above it is left alone
  box(30, 30, 10);
  const up = box(10, 10, 5); lift(up, 0, 0, 20);
  // width along X of what a binary STL holds at a height (its lowest point when z is null), within a range of X
  const widthAt = (data, z, x0 = -Infinity, x1 = Infinity) => {
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength), count = dv.getUint32(80, true), pts = [];
    for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) { const o = 84 + i * 50 + 12 + k * 12; pts.push([dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true)]); }
    const inX = pts.filter((p) => p[0] >= x0 && p[0] <= x1);
    const at = z === null ? Math.min(...inX.map((p) => p[2])) : z;
    const xs = inX.filter((p) => Math.abs(p[2] - at) < 1e-3).map((p) => p[0]);
    return xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  };
  const toBytes = (d) => (d instanceof Uint8Array ? d : new Uint8Array(d.buffer || d));
  const plain = toBytes((await lib.io.exportModel(ed, 'stl', { fuse: false })).data);
  const eased = toBytes((await lib.io.exportModel(ed, 'stl', { fuse: false, ease: 0.4 })).data);
  out.easeExport = { plain: +widthAt(plain, 0).toFixed(2), eased: +widthAt(eased, 0).toFixed(2), raised: +widthAt(eased, 20).toFixed(2) };
  check('export-ease-plate-part', near(out.easeExport.plain, 30, 0.02) && near(out.easeExport.eased, 30 - 0.8, 0.03), out.easeExport);
  check('export-ease-leaves-raised-part', near(out.easeExport.raised, 10, 0.02), out.easeExport);
  reset();
}

// ---------------------------------------------------------------- 7. parts that nearly touch
{
  const a = box(20, 20, 10, 0, 0), b = box(20, 20, 10, 20, 0);
  lift(ed.node(b.id), 0.12, 0, 0);
  const parts = [a, b].map((n) => ({ id: n.id, mesh: MO.nodeToMesh(ed.node(n.id)) }));
  const found = PF.nearGaps(parts, 0.3);
  out.nearGap = found.map((f) => +f.gap.toFixed(3));
  check('near-gap-found', found.length === 1 && near(found[0].gap, 0.12, 0.02), out.nearGap);
  const res = await PC.analyzePrint(ed, { printer: app.printer() });
  const item = res.items.find((i) => i.show === 'gap');
  check('check-reports-gap', !!item && item.level === 'warn' && item.ids.length === 2 && item.at.length === 3, res.items.map((i) => i.title));
  lift(ed.node(b.id), 5, 0, 0);
  const res2 = await PC.analyzePrint(ed, { printer: app.printer() });
  check('check-clear-gap-ok', !res2.items.some((i) => i.show === 'gap'), res2.items.map((i) => i.title));
  reset();
}

// ---------------------------------------------------------------- 8. sideways holes get a roof
{
  const body = box(40, 20, 30);
  const hole = add('cylinder', 0, 0);
  ed.select([hole.id]); ed.setShapeSize(0, 10, false); ed.setShapeSize(1, 10, false); ed.setShapeSize(2, 40, true);
  ed.rotateSelection('x', 90);
  const bb = ed.worldBounds([ed.node(body.id)]), hb = ed.worldBounds([ed.node(hole.id)]);
  lift(ed.node(hole.id), (bb.min.x + bb.max.x) / 2 - (hb.min.x + hb.max.x) / 2, (bb.min.y + bb.max.y) / 2 - (hb.min.y + hb.max.y) / 2, 15 - (hb.min.z + hb.max.z) / 2);
  ed.select([hole.id]); ed.setHole(true);
  ed.select([body.id, hole.id]); await ed.group('union');
  const g = ed.selectedNodes()[0];
  const volBefore = info(g).volume;
  const holes = PF.sidewaysHoles(ed.doc.nodes, 6);
  out.sideways = holes.map((x) => ({ d: +x.diameter.toFixed(2), turn: +x.turn.toFixed(1) }));
  check('sideways-hole-found', holes.length === 1 && near(holes[0].diameter, 10, 0.05), out.sideways);
  const res = await PC.analyzePrint(ed, { printer: app.printer() });
  const item = res.items.find((i) => i.fix === 'roof');
  check('check-offers-roof', !!item && item.holes.length === 1, res.items.map((i) => i.title));
  const changed = FU.roofSidewaysHoles(ed, item.holes);
  const g2 = ed.doc.nodes[0], kid = g2.children.find((c) => c.hole);
  check('roof-made', changed === 1 && kid.kind === 'teardrop', [changed, kid && kid.kind]);
  const gi = info(g2);
  out.roof = { before: +volBefore.toFixed(1), after: +gi.volume.toFixed(1) };
  // a pointed roof takes a little more out of the block than the round hole did, and only above it
  check('roof-cuts-a-little-more', gi.closed && gi.volume < volBefore && gi.volume > volBefore - 20 * 10 * 10 * 0.2, out.roof);
  // the hole now reaches higher than the round one did (5 mm above its middle), and no lower
  const M = MO.nodeToMesh(g2);
  let top = -Infinity, bottom = Infinity;
  for (let i = 0; i < M.v.length; i += 3) { const x = M.v[i], y = M.v[i + 1], z = M.v[i + 2]; if (Math.abs(x - (bb.min.x + bb.max.x) / 2) < 8 && z > 1 && z < 29) { top = Math.max(top, z); bottom = Math.min(bottom, z); } }
  out.roofReach = [+bottom.toFixed(2), +top.toFixed(2)];
  check('roof-points-up', top > 21 && top < 23.5 && near(bottom, 10, 0.1), out.roofReach);
  check('roof-none-left', PF.sidewaysHoles(ed.doc.nodes, 6).length === 0);
  await shot('print-roof');
  ed.undo();
  check('roof-undo', ed.doc.nodes[0].children.find((c) => c.hole).kind === 'cylinder');
  reset();

  // the teardrop hole as a shape of its own
  const t = add('teardrop-hole');
  const ti = info(t), ts = sizeOf(t);
  out.teardrop = { size: ts.map((v) => +v.toFixed(2)), closed: ti.closed };
  check('teardrop-shape', ti.closed && t.hole === true && ts[1] > ts[0] * 1.15, out.teardrop);
  ed.select([t.id]); ed.setParam('top', 'flat');
  const fs = sizeOf(ed.node(t.id));
  // a flat top is no taller than the round hole was
  check('teardrop-flat-top', near(fs[1], ts[0], 0.01), [ts, fs]);
  reset();
}

// ---------------------------------------------------------------- 9. the print check: plastic, too big, the dialog
{
  const n = box(300, 60, 20);
  const res = await PC.analyzePrint(ed, { printer: app.printer() });
  const s = res.summary;
  out.summary = { grams: +s.grams.toFixed(1), solid: +s.solidGrams.toFixed(1), metres: +s.metres.toFixed(1), material: s.material };
  check('summary-plastic', s.grams > 0 && s.grams < s.solidGrams * 0.6 && s.metres > 1 && s.material === 'PLA', out.summary);
  const big = res.items.find((i) => i.fix === 'split');
  check('check-offers-split', !!big && big.level === 'error' && big.ids.includes(n.id), res.items.map((i) => [i.level, i.title, i.fix]));
  const d = PD.printCheckDialog(app, {});
  await d.done; await wait(50);
  const labels = [...d.el.querySelectorAll('.pc-item button')].map((b) => b.textContent.trim());
  out.dialogButtons = labels;
  check('dialog-has-split', labels.includes('Split to fit'), labels);
  check('dialog-names-printer', /220 × 220 × 250/.test(d.el.textContent) && /PLA/.test(d.el.textContent));
  await shot('print-check');
  [...d.el.querySelectorAll('.pc-item button')].find((b) => b.textContent.trim() === 'Split to fit').click();
  await wait(600);
  check('dialog-split-works', ed.doc.nodes.filter((x) => /piece/.test(x.name)).length === 2, ed.doc.nodes.map((x) => x.name));
  const after = d.result();
  check('dialog-rechecked', after && !after.items.some((i) => i.fix === 'split'), after && after.items.map((i) => i.title));
  d.close(); closeModals(); reset();

  // a part that floats above the plate: the fix puts it down
  const f = box(20, 20, 10);
  lift(f, 0, 0, 5);
  const d2 = PD.printCheckDialog(app, {});
  await d2.done; await wait(50);
  const drop = [...d2.el.querySelectorAll('.pc-item button')].find((b) => b.textContent.trim() === 'Rest on plate');
  check('dialog-has-drop', !!drop);
  if (drop) { drop.click(); await wait(400); check('dialog-drop-works', near(ed.worldBounds([ed.node(f.id)]).min.z, 0, 1e-3)); }
  d2.close(); closeModals(); reset();

  // showing a finding colours the model and leaves an overlay that Esc clears
  const thin = box(30, 0.5, 20);
  const res3 = await PC.analyzePrint(ed, { printer: app.printer() });
  const th = res3.items.find((i) => i.show === 'thin');
  check('check-finds-thin-wall', !!th, res3.items.map((i) => [i.title, i.show]));
  if (th) { await PD.showFinding(app, th); await wait(200); const ov = app.meshPanel.overlay; check('show-thin-colours', !!ov && ov.group.children.length >= 2, ov && ov.group.children.length); await shot('print-show-thin'); }
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await wait(100);
  check('show-esc-clears', !app.meshPanel.overlay);
  reset();
}

// ---------------------------------------------------------------- 10. in the menus
{
  const labels = app.moreToolItems().filter((i) => i.label).map((i) => i.label);
  for (const want of ['Print check…', 'Fit one part into another…', 'Cut out a test piece…', 'Fit test…', 'My printer…']) check('menu-' + want, labels.includes(want), labels);
  check('catalog-fit-test', CATALOG.some((c) => c.id === 'gen-fittest') && CATALOG.some((c) => c.id === 'teardrop-hole'));
}

// leave the settings as they were found
platform: { app.patchSettings({ printer: before.printer || undefined, bed: before.bed || app.settings.bed }); PR.setFitGap(PR.printerOf(app.settings).fit); }
return { out, fails };
