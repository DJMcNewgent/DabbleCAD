// Make-ready tools: lay flat, split with pegs, screw holes, bend / twist / taper, wrap, sweep and
// loft, exploded view, bed arrange, turntable GIF and lessons.
//   node tools/run.js --smoke=tools/smoke-v2e.js [--shots=<folder>]
const app = window.dabble, ed = app.editor;
const lib = window.dabbleLib;
const { THREE, printtools: PT, printui: UI, meshops: MO } = lib;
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
/** A box of the given size in millimetres, standing on the workplane at x, y. */
const box = (w, d, hh, x = 0, y = 0) => { const n = add('box', x, y); ed.select([n.id]); ed.setShapeSize(0, w, false); ed.setShapeSize(1, d, false); ed.setShapeSize(2, hh, true); ed.placeAt(n, x, y); ed.sync(); return ed.node(n.id); };
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);

// ---------------------------------------------------------------- 1. lay flat
{
  const n = box(40, 20, 10);
  check('box-size', near(sizeOf(n)[0], 40, 0.01) && near(sizeOf(n)[2], 10, 0.01), sizeOf(n));
  const b = ed.bounds([n], true);
  ed.layFlat(n, new THREE.Vector3(1, 0, 0), new THREE.Vector3(b.max.x, 0, 5));
  const s = sizeOf(n), b2 = ed.bounds([n]);
  out.layFlat = s.map((v) => +v.toFixed(2));
  check('layflat-face-down', near(s[2], 40, 0.01) && near(s[0], 10, 0.01) && near(b2.min.z, 0, 1e-4), [s, b2.min.z]);
  // a face that already points up: the shape is turned right over
  ed.layFlat(n, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 40));
  check('layflat-upside-down', near(sizeOf(n)[2], 40, 0.01) && near(ed.bounds([n]).min.z, 0, 1e-4), sizeOf(n));
  // a slanted face
  const k = Math.SQRT1_2;
  ed.layFlat(n, new THREE.Vector3(k, 0, k), new THREE.Vector3(0, 0, 20));
  check('layflat-slanted', near(ed.bounds([n]).min.z, 0, 1e-4) && sizeOf(n)[2] < 40 && info(n).closed, sizeOf(n));
  ed.undo(); ed.undo(); ed.undo();
  check('layflat-undo', near(sizeOf(ed.node(n.id))[2], 10, 0.01), sizeOf(ed.node(n.id)));
  check('layflat-in-menu', app.moreToolItems().some((i) => i.label && /^Lay flat/.test(i.label)) && !!app.btn.more);
  reset();
}

// ---------------------------------------------------------------- 2. split for printing
{
  const n = box(60, 30, 20);
  const whole = info(n).volume;
  ed.select([n.id]);
  let m = UI.splitDialog(app), tool = m.el.__tool;
  tool.state.axis = 'x'; tool.state.pos = 0; tool.state.count = 2; tool.state.gap = 6;
  // the middle of the box along X, wherever it was placed
  const bx = ed.bounds([n], true);
  tool.state.pos = (bx.min.x + bx.max.x) / 2;
  await tool.run();
  await wait(100);
  let nodes = ed.doc.nodes;
  const pieces = nodes.filter((x) => /piece/.test(x.name)), pegs = nodes.filter((x) => x.name === 'Peg');
  out.split = { nodes: nodes.length, pieces: pieces.length, pegs: pegs.length };
  check('split-dowels', pieces.length === 2 && pegs.length === 2, out.split);
  const pv = pieces.map((p) => info(p));
  const holes = 2 * 2 * Math.PI * 2.2 * 2.2 * 8.5; // two holes in each piece
  check('split-pieces-closed', pv.every((i) => i.closed && i.parts === 1), pv);
  check('split-volume', within(pv[0].volume + pv[1].volume, whole - holes, 0.01), [pv[0].volume + pv[1].volume, whole - holes]);
  const gapNow = ed.bounds([pieces[1]], true).min.x - ed.bounds([pieces[0]], true).max.x;
  check('split-moved-apart', near(gapNow, 6, 0.01), gapNow);
  const peg = info(pegs[0]);
  check('split-peg-fits', peg.closed && within(peg.volume, Math.PI * 4 * 15.6, 0.02) && near(sizeOf(pegs[0])[2], 15.6, 0.01), [peg.volume, sizeOf(pegs[0])]);
  await shot('split');
  ed.undo();
  check('split-undo', ed.doc.nodes.length === 1 && within(info(ed.doc.nodes[0]).volume, whole, 1e-4), ed.doc.nodes.length);
  // pegs on one piece, holes in the other
  ed.select([ed.doc.nodes[0].id]);
  m = UI.splitDialog(app); tool = m.el.__tool;
  Object.assign(tool.state, { axis: 'z', pos: 10, style: 'peg', count: 3, gap: 0 });
  await tool.run();
  await wait(100);
  const two = ed.doc.nodes.map((x) => info(x));
  check('split-pegs-on-piece', ed.doc.nodes.length === 2 && two.every((i) => i.closed), two);
  check('split-peg-volumes', two[0].volume > whole / 2 + 100 && two[1].volume < whole / 2 - 100, two.map((i) => i.volume));
  reset();
  // too small for a peg: still a clean cut, and the cut that misses says so
  const res = PT.splitWithPegs(MO.nodeToMesh(box(4, 4, 20)), 'z', 10, { diameter: 6 });
  check('split-no-room', res.pieces.length === 2 && res.places.length === 0, res.places.length);
  check('split-miss', PT.splitWithPegs(MO.nodeToMesh(ed.doc.nodes[0]), 'z', 500).pieces.length === 0);
  // a peg hole never breaks out through the far side: where too little would be left under it, no peg
  const slab = MO.nodeToMesh(box(30, 30, 30, 60, 0));
  const thin = PT.splitWithPegs(slab, 'z', 8.2, { diameter: 4, length: 8 });
  check('split-thin-no-breakout', thin.pieces.length === 2 && thin.places.length === 0 && solidOf(thin.pieces[0]).genus === 0, thin.places.length);
  const deep = PT.splitWithPegs(slab, 'z', 9.5, { diameter: 4, length: 8 });
  check('split-floor-kept', deep.places.length > 0 && solidOf(deep.pieces[0]).closed && solidOf(deep.pieces[0]).genus === 0, [deep.places.length, solidOf(deep.pieces[0])]);
  const onPiece = PT.splitWithPegs(slab, 'z', 4, { diameter: 4, length: 8, style: 'peg' });
  check('split-peg-on-thin-base', onPiece.places.length > 0 && solidOf(onPiece.pieces[1]).genus === 0, onPiece.places.length);
  reset(); closeModals();
}

// ---------------------------------------------------------------- 3. screw holes
{
  const n = add('gen-screwhole');
  ed.select([n.id]);
  const vol = (head) => { ed.setParam('head', head); return lib.solid.inspectSolid(lib.geometry.getGeometry(ed.node(n.id)).toNonIndexed()); };
  const plain = vol('plain'), insert = vol('heat-set insert'), bite = vol('screw bites in');
  out.screw = [plain.volume, insert.volume, bite.volume].map((v) => +v.toFixed(1));
  check('screw-insert', insert.closed && insert.volume > plain.volume + 5, out.screw);
  check('screw-bites', bite.closed && bite.volume < plain.volume * 0.7, out.screw);
  check('screw-is-hole', ed.node(n.id).hole === true);
  reset();
}

// ---------------------------------------------------------------- 4. bend, twist, taper
{
  const M = MO.nodeToMesh(box(20, 20, 60));
  const v0 = solidOf(M).volume;
  const tw = PT.deformMesh(M, 'twist', { axis: 'z', angle: 180 }), twi = solidOf(tw);
  check('twist', twi.closed && within(twi.volume, v0, 0.02) && near(MO.meshBounds(tw).size[2], 60, 0.01), [twi.volume, v0]);
  // a square twisted through 45 degrees is widest at its corners halfway up
  check('twist-turns', MO.meshBounds(PT.deformMesh(M, 'twist', { angle: 90 })).size[0] > 26, MO.meshBounds(PT.deformMesh(M, 'twist', { angle: 90 })).size);
  const tp = PT.deformMesh(M, 'taper', { axis: 'z', factor: 0.5 }), tpi = solidOf(tp);
  check('taper', tpi.closed && within(tpi.volume, (v0 * 1.75) / 3, 0.02), [tpi.volume, (v0 * 1.75) / 3]);
  reset();
  const bar = MO.nodeToMesh(box(60, 10, 4));
  const bd = PT.deformMesh(bar, 'bend', { axis: 'x', angle: 180 }), bdi = solidOf(bd), bb = MO.meshBounds(bd);
  out.bend = bb.size.map((v) => +v.toFixed(2));
  const R = 60 / Math.PI;
  check('bend-half-circle', bdi.closed && near(bb.size[0], 2 * (R + 4), 0.3) && near(bb.size[2], R + 4, 0.3) && near(bb.min[2], 0, 1e-3), out.bend);
  const up = PT.deformMesh(bar, 'bend', { axis: 'x', angle: -90 });
  check('bend-up', solidOf(up).closed && MO.meshBounds(up).size[2] > 8, MO.meshBounds(up).size);
  // through the dialog: the shape is replaced by the bent mesh in one undo step
  ed.select([ed.doc.nodes[0].id]);
  const m = UI.deformDialog(app, 'bend');
  m.el.__tool.state.angle = 90;
  await m.el.__tool.run();
  await wait(100);
  check('bend-dialog', ed.doc.nodes.length === 1 && ed.doc.nodes[0].kind === 'mesh' && sizeOf(ed.doc.nodes[0])[2] > 8, sizeOf(ed.doc.nodes[0]));
  await shot('bend');
  ed.undo();
  check('bend-undo', ed.doc.nodes[0].kind === 'box');
  reset(); closeModals();
}

// ---------------------------------------------------------------- 5. wrap round a cylinder
{
  const flat = MO.nodeToMesh(box(30, 10, 2));
  const w = PT.wrapMesh(flat, { radius: 20, sink: 0.4 }), wi = solidOf(w), wb = MO.meshBounds(w);
  const expect = (30 / 20) * ((21.6 * 21.6 - 19.6 * 19.6) / 2) * 10;
  out.wrap = [+wi.volume.toFixed(1), +expect.toFixed(1)];
  check('wrap-solid', wi.closed && within(wi.volume, expect, 0.02), out.wrap);
  check('wrap-shape', near(wb.min[2], 0, 1e-4) && near(wb.size[2], 10, 1e-3) && near(wb.min[1], -21.6, 0.02) && Math.abs(wb.center[0]) < 0.01, [wb.min, wb.size]);
  let threw = '';
  try { PT.wrapMesh(flat, { radius: 4 }); } catch (err) { threw = err.message; }
  check('wrap-too-long', /more than once round/.test(threw), threw);
  reset();
  // onto a cylinder, engraved: the text becomes a hole against the cylinder's side
  const cyl = add('cylinder', 0, 0);
  ed.select([cyl.id]); ed.setShapeSize(0, 40, false); ed.setShapeSize(1, 40, false); ed.setShapeSize(2, 30, true);
  const text = add('text', 60, 0);
  ed.select([cyl.id, text.id]);
  const m = UI.wrapDialog(app), tool = m.el.__tool;
  check('wrap-picks-target', tool.target.id === cyl.id && tool.label.id === text.id && near(tool.state.diameter, 40, 0.01), tool.state);
  tool.state.mode = 'engraved'; tool.state.sink = 0.8;
  await tool.run();
  await wait(100);
  const wrapped = ed.doc.nodes.find((x) => /wrapped/.test(x.name));
  const cb = ed.bounds([cyl], true), tb = wrapped && ed.bounds([wrapped], true);
  check('wrap-on-cylinder', !!wrapped && wrapped.hole && ed.doc.nodes.length === 2 && tb.min.y < cb.min.y + 0.01 && tb.min.y > cb.min.y - 6 && tb.min.z >= cb.min.z - 1e-3 && tb.max.z <= cb.max.z + 1e-3, tb && [tb.min, tb.max, cb.min]);
  ed.selectAll();
  await ed.group('union');
  const cut = info(ed.doc.nodes[0]);
  check('wrap-engraves', cut.closed && cut.volume < Math.PI * 400 * 30 - 5, cut);
  await shot('wrap');
  reset(); closeModals();
}

// ---------------------------------------------------------------- 6. sweep and loft
{
  const sq = [[-20, -20], [20, -20], [20, 20], [-20, 20]];
  const ring = PT.sweepPath(sq, { profile: 'round', width: 4, closed: true }), ri = solidOf(ring), rb = MO.meshBounds(ring);
  out.sweep = [+ri.volume.toFixed(0), ri.genus];
  check('sweep-loop', ri.closed && ri.genus === 1 && within(ri.volume, Math.PI * 4 * 160, 0.06) && near(rb.min[2], 0, 1e-4) && near(rb.size[2], 4, 1e-3) && near(rb.size[0], 44, 0.05), [out.sweep, rb.size]);
  const open = PT.sweepPath(sq, { profile: 'flat', width: 6, height: 2, closed: false }), oi = solidOf(open);
  check('sweep-open-strip', oi.closed && oi.genus === 0 && within(oi.volume, 6 * 2 * 120, 0.03), oi);
  const pipe = PT.sweepPath([[0, 0], [50, 0]], { profile: 'round', width: 10, wall: 2 }), pi = solidOf(pipe);
  check('sweep-pipe', pi.closed && pi.genus === 1 && within(pi.volume, Math.PI * (25 - 9) * 50, 0.02), pi);
  const smooth = PT.sweepPath(sq, { profile: 'square', width: 3, closed: true, smooth: 3 });
  const sharp = PT.sweepPath(sq, { profile: 'square', width: 3, closed: true });
  check('sweep-smooth', solidOf(smooth).closed && solidOf(smooth).volume < solidOf(sharp).volume - 20 && smooth.v.length > sharp.v.length * 3, [solidOf(smooth).volume, solidOf(sharp).volume]);
  // from a sketch: the bar follows the outline where the sketch is
  const sk = add('sketch', 30, 10);
  ed.select([sk.id]);
  const skb = ed.bounds([sk], true);
  const m = UI.sweepDialog(app), tool = m.el.__tool;
  tool.state.width = 2;
  await tool.run();
  await wait(100);
  const swept = ed.doc.nodes[0], sb = ed.bounds([swept], true);
  check('sweep-from-sketch', ed.doc.nodes.length === 1 && swept.kind === 'mesh' && info(swept).closed
    && near(sb.min.x, skb.min.x - 1, 0.05) && near(sb.max.x, skb.max.x + 1, 0.05) && near(sb.min.y, skb.min.y - 1, 0.05) && near(sb.min.z, skb.min.z, 1e-3), [sb.min, sb.max, skb.min, skb.max]);
  await shot('sweep');
  reset();
  ed.select([add('box').id]);
  check('sweep-needs-outline', UI.sweepDialog(app) === null);
  reset(); closeModals();

  const loft = add('gen-loft');
  ed.select([loft.id]);
  const li = info(loft), ls = sizeOf(loft);
  out.loft = [ls.map((v) => +v.toFixed(1)), +li.volume.toFixed(0)];
  check('loft-solid', li.closed && li.genus === 0 && near(ls[2], 60, 0.01) && near(ls[0], 40, 0.2), out.loft);
  // the bottom is the square, the top the circle
  const g = MO.nodeToMesh(loft), lo = [Infinity, -Infinity], hi = [Infinity, -Infinity];
  for (let i = 0; i < g.v.length; i += 3) { const r = Math.hypot(g.v[i] - (ed.bounds([loft], true).min.x + ls[0] / 2), g.v[i + 1] - (ed.bounds([loft], true).min.y + ls[1] / 2)); const t = g.v[i + 2] < 0.01 ? lo : g.v[i + 2] > 59.99 ? hi : null; if (t && r > 0.1) { t[0] = Math.min(t[0], r); t[1] = Math.max(t[1], r); } }
  check('loft-outlines', near(lo[1], 15, 0.05) && near(lo[0], 15 * Math.SQRT1_2, 0.05) && near(hi[0], 20, 0.05) && near(hi[1], 20, 0.05), [lo, hi]);
  ed.setParam('wall', 2);
  const vase = info(ed.node(loft.id));
  check('loft-vase', vase.closed && vase.volume < li.volume * 0.5 && vase.volume > 1000, vase);
  // the wall is as thick as typed on the flat sides and at the corners alike
  ed.setParam('to', 'square'); ed.setParam('top', 30);
  {
    const w = MO.nodeToMesh(ed.node(loft.id)), bb = ed.bounds([ed.node(loft.id)], true), cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2, flat = 15 * Math.SQRT1_2;
    let inner = 0, off = 0;
    for (let i = 0; i < w.v.length; i += 3) {
      if (w.v[i + 2] < 59.99) continue;
      const c = Math.max(Math.abs(w.v[i] - cx), Math.abs(w.v[i + 1] - cy));
      if (near(c, flat - 2, 0.03)) inner++; else if (!near(c, flat, 0.03)) off++;
    }
    check('loft-wall-even', inner >= 4 && off === 0, [inner, off]);
  }
  ed.setParam('to', 'circle'); ed.setParam('top', 40);
  ed.setParam('twist', 90); ed.setParam('to', 'star'); ed.setParam('bulge', 30);
  check('loft-twisted-star', info(ed.node(loft.id)).closed, info(ed.node(loft.id)));
  await shot('loft');
  reset();
}

// ---------------------------------------------------------------- 7. exploded view
{
  const a = box(20, 20, 20, -30, 0), b = box(20, 20, 20, 30, 0);
  app.explode.set(true, 100);
  const ps = app.explode.parts;
  check('explode-parts', ps.length === 2 && near(Math.abs(ps[0].mesh.position.x), 30, 0.01) && near(ps[0].mesh.position.x, -ps[1].mesh.position.x, 0.01), ps.map((p) => p.mesh.position.toArray()));
  check('explode-hides-real', [...ed.meshes.values()].every((mm) => !mm.visible) && ed.disabled === true && document.querySelector('.explode-bar.open') !== null);
  app.explode.set(true, 0);
  check('explode-zero', ps.every((p) => p.mesh.position.length() < 1e-9));
  app.explode.set(true, 60);
  await shot('explode');
  app.explode.set(false);
  check('explode-off', [...ed.meshes.values()].every((mm) => mm.visible) && ed.disabled === false && app.explode.parts.length === 0 && near(ed.bounds([a], true).min.x, -40, 0.01));
  // the parts inside a group come apart too
  ed.select([a.id, b.id]);
  await ed.group('union');
  app.explode.set(true, 100);
  check('explode-group', app.explode.parts.length === 2, app.explode.parts.length);
  // a change to the design closes the picture and gives the real shapes back
  ed.undo();
  check('explode-closes-on-change', !app.explode.on && ed.disabled === false && [...ed.meshes.values()].every((mm) => mm.visible) && app.explode.parts.length === 0);
  // it only opens in the Design view, and leaving that view closes it without waking the editor
  app.setViewMode('blocks');
  app.explode.set(true);
  check('explode-design-only', !app.explode.on && ed.disabled === true);
  app.setViewMode('design');
  app.explode.set(true);
  app.setViewMode('blocks');
  check('explode-leaves-blocks-asleep', !app.explode.on && ed.disabled === true);
  app.setViewMode('design');
  check('explode-design-awake', ed.disabled === false);
  reset();
}

// ---------------------------------------------------------------- 8. arrange on the bed
{
  ed.setWorkplane({ width: 120, length: 100 });
  const parts = [box(40, 30, 10, 300, 200), box(40, 30, 10, 300, 200), box(20, 60, 8, -400, 0), box(25, 25, 25, 0, 0), box(10, 10, 5, 2, 2)];
  parts[2].matrix[14] = 12; ed.sync(); // one floats above the bed
  ed.clearSelection();
  const res = await UI.arrangeBed(app, { gap: 4, margin: 4 });
  out.arrange = res;
  const bs = parts.map((p) => ed.bounds([p], true));
  check('arrange-all', res && res.placed === 5 && res.missed === 0, res);
  check('arrange-on-bed', bs.every((b) => b.min.x >= -60 + 4 - 0.6 && b.max.x <= 60 - 4 + 0.6 && b.min.y >= -50 + 4 - 0.6 && b.max.y <= 50 - 4 + 0.6 && near(b.min.z, 0, 1e-4)), bs.map((b) => [b.min.toArray(), b.max.toArray()]));
  let clash = 0, closest = Infinity;
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const dx = Math.max(bs[i].min.x - bs[j].max.x, bs[j].min.x - bs[i].max.x), dy = Math.max(bs[i].min.y - bs[j].max.y, bs[j].min.y - bs[i].max.y);
    const d = Math.max(dx, dy);
    if (d < 0) clash += 1;
    closest = Math.min(closest, d);
  }
  check('arrange-apart', clash === 0 && closest >= 3, [clash, closest]);
  check('arrange-not-flipped', parts.every((p) => new THREE.Matrix4().fromArray(p.matrix).determinant() > 0));
  await shot('arrange');
  ed.undo();
  check('arrange-undo', near(ed.bounds([ed.node(parts[0].id)], true).min.x, 280, 0.5), ed.bounds([ed.node(parts[0].id)], true).min.x);
  // too many for the bed: what fits is placed, the rest is reported
  ed.setWorkplane({ width: 60, length: 50 });
  const few = await UI.arrangeBed(app, { gap: 4, margin: 4 });
  check('arrange-missed', few && few.missed >= 1 && few.placed >= 1 && few.placed + few.missed === 5, few);
  ed.setWorkplane({ width: 200, length: 200 });
  reset();
}

// ---------------------------------------------------------------- 9. turntable animation
{
  box(30, 20, 10);
  add('sphere', 30, 20);
  app.fit(); await wait(500);
  const theta = app.viewport.theta;
  const data = await UI.turntableGif(app, { width: 160, frames: 8, seconds: 2 });
  out.gif = data.length;
  check('gif-header', String.fromCharCode(...data.subarray(0, 6)) === 'GIF89a' && data[data.length - 1] === 0x3b && data.length > 2000, data.length);
  check('gif-view-restored', near(app.viewport.theta, theta, 1e-9));
  // cancelled part way: no file, and the view is put back
  let drawn = 0;
  const none = await UI.turntableGif(app, { width: 160, frames: 16, seconds: 2, onProgress: (i) => { drawn = i; }, stopped: () => drawn >= 4 });
  check('gif-cancel', none === null && drawn === 4 && near(app.viewport.theta, theta, 1e-9), [none && none.length, drawn]);
  {
    const dlg = UI.turntableDialog(app), saveWas = lib.platform.saveDialog;
    let asked = 0;
    lib.platform.saveDialog = async () => { asked++; return null; };
    const running = dlg.el.__tool.run();
    dlg.close();
    await running; await wait(50);
    lib.platform.saveDialog = saveWas;
    check('gif-cancel-no-save-prompt', asked === 0, asked);
  }
  const bmp = await createImageBitmap(new Blob([data], { type: 'image/gif' }));
  check('gif-decodes', bmp.width === 160 && bmp.height > 40, [bmp.width, bmp.height]);
  if (typeof ImageDecoder !== 'undefined') {
    const dec = new ImageDecoder({ data: data.buffer.slice(0), type: 'image/gif' });
    await dec.tracks.ready;
    let frames = dec.tracks.selectedTrack.frameCount;
    for (let i = 0; i < 20 && frames < 8; i++) { await wait(50); frames = dec.tracks.selectedTrack.frameCount; }
    const last = await dec.decode({ frameIndex: 7 });
    out.gifFrames = frames;
    check('gif-frames', frames === 8 && last.image.displayWidth === 160 && near(last.image.duration, 250000, 1), [frames, last.image.duration]);
    // the picture is the view, not a blank: more than a handful of colours in a frame
    const c = new OffscreenCanvas(160, bmp.height), ctx = c.getContext('2d');
    ctx.drawImage(last.image, 0, 0);
    const px = ctx.getImageData(0, 0, 160, bmp.height).data, seen = new Set();
    for (let i = 0; i < px.length; i += 4) seen.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
    out.gifColours = seen.size;
    check('gif-has-picture', seen.size > 12, seen.size);
  }
  // the encoder alone: two flat frames keep their colours exactly
  const red = new Uint8ClampedArray(4 * 4 * 4), blue = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < 16; i++) { red.set([255, 0, 0, 255], i * 4); blue.set([0, 0, 255, 255], i * 4); }
  const tiny = lib.gif.encodeGif([red, blue], 4, 4, { delay: 100 });
  const tb = await createImageBitmap(new Blob([tiny], { type: 'image/gif' }));
  const tc = new OffscreenCanvas(4, 4), tctx = tc.getContext('2d');
  tctx.drawImage(tb, 0, 0);
  const tp = tctx.getImageData(0, 0, 1, 1).data;
  check('gif-tiny', tb.width === 4 && tp[0] > 240 && tp[2] < 16, [...tp]);
  reset();
}

// ---------------------------------------------------------------- 10. lessons
{
  const m = lib.lessons.lessonsDialog(app);
  const rows = [...m.el.querySelectorAll('.lesson-row')];
  check('lessons-listed', rows.length === 3, rows.length);
  rows.find((r) => r.dataset.lesson === 'hole').click();
  await wait(50);
  const coach = app.coach;
  const step = async () => { await wait(60); return coach.lesson ? coach.at : -1; };
  check('lesson-started', coach.lesson && coach.at === 0 && document.querySelector('.coach.open') !== null);
  const b = add('box');
  check('lesson-box', (await step()) === 1, coach.at);
  const c = add('cylinder', 4, 0);
  check('lesson-cylinder', (await step()) === 2, coach.at);
  ed.select([c.id]); ed.setHole(true);
  check('lesson-hole', (await step()) === 3, coach.at);
  ed.select([b.id, c.id]);
  await ed.group('union');
  check('lesson-group', (await step()) === 4, coach.at);
  document.querySelector('.coach .btn-primary').click();
  check('lesson-finished', (await step()) === -1 && document.querySelector('.coach.open') === null);
  // skipping a step by hand
  reset();
  coach.start('first');
  await wait(60);
  check('lesson-skip', coach.lesson && coach.at === 0);
  document.querySelector('.coach .btn-outline').click();
  check('lesson-skipped', coach.lesson && coach.at === 1, coach.at);
  coach.stop();
  // the lay-flat lesson step ticks off when the tool has been used
  reset();
  coach.start('print');
  const n = add('box');
  check('lesson-print-1', (await step()) === 1, coach.at);
  const pick = app.layFlat();
  await wait(60);
  check('layflat-prompt', ed.tool === 'pick' && /Lay flat/.test(app.banner.textContent), app.banner.textContent);
  const vp = app.viewport, rect = vp.canvas.getBoundingClientRect();
  const bb = ed.bounds([n], true), at = vp.project(new THREE.Vector3((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, bb.max.z), {});
  vp.canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: rect.left + at.x, clientY: rect.top + at.y, button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse' }));
  check('layflat-by-click', (await pick) === true && near(ed.bounds([n]).min.z, 0, 1e-4) && ed.tool === 'select', ed.tool);
  check('lesson-print-2', (await step()) === 2, coach.at);
  coach.stop();
  reset(); closeModals();
}

// ---------------------------------------------------------------- the command palette knows them all
{
  const labels = lib.palette.paletteCommands(app).map((c) => c.label || c.name || c.title);
  if (labels) for (const want of ['Lay flat on a face', 'Arrange on the bed', 'Twist', 'Bend', 'Taper', 'Wrap round a cylinder', 'Sweep along an outline', 'Exploded view', 'Turntable animation (GIF)', 'Lessons'])
    check('palette-' + want, labels.includes(want));
  out.palette = labels ? labels.length : 'not checked';
}

return { out, fails };
