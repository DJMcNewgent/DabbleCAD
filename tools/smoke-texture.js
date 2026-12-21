// Textures: a pattern raised from or cut into the faces of a shape.
//   node tools/run.js --smoke=tools/smoke-texture.js [--shots=<folder>]
const app = window.dabble, ed = app.editor;
const lib = window.dabbleLib;
const { THREE, meshops: MO, texture: TX, textureui: TU } = lib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const solidOf = (M) => lib.solid.inspectSolid(MO.meshToGeo(M));
const reset = () => { ed.selectAll(); ed.deleteSelection(); };
const closeModals = () => document.querySelectorAll('.modal-backdrop').forEach((b) => b.remove());
const shot = async (name) => { if (window.__shotDir) { app.fit(); await wait(600); await window.dabbleNative.smokeShot(window.__shotDir + '/' + name + '.png'); } };
const box = (w, d, hh) => { const n = add('box'); ed.select([n.id]); ed.setShapeSize(0, w, false); ed.setShapeSize(1, d, false); ed.setShapeSize(2, hh, true); ed.sync(); return ed.node(n.id); };
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);

// ---------------------------------------------------------------- 1. the patterns
{
  for (const [kind] of TX.TEXTURES) {
    if (kind === 'picture') continue;
    let lo = Infinity, hi = -Infinity, bad = 0;
    for (let i = 0; i < 4000; i++) { const v = TX.textureHeight(kind, (i % 67) * 0.137 - 3, Math.floor(i / 67) * 0.119 - 2); if (!(v >= 0 && v <= 1)) bad += 1; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    check('pattern-range-' + kind, bad === 0 && hi - lo > 0.5, [kind, lo, hi, bad]);
  }
  // every pattern but the grain repeats once a repeat
  for (const kind of ['knurl', 'ribs', 'rings']) check('pattern-repeats-' + kind, near(TX.textureHeight(kind, 0.3, 0.7), TX.textureHeight(kind, 1.3, 1.7), 1e-9));
  const pic = { data: Float32Array.from([0, 1, 0, 1]), w: 2, h: 2 };
  check('picture-sampled', near(TX.textureHeight('picture', 0, 0.5, pic), 0, 1e-6) && TX.textureHeight('picture', 0.999, 0.5, pic) > 0.99);
}

// ---------------------------------------------------------------- 2. the sides of a box
{
  const n = box(30, 20, 15);
  const M = MO.nodeToMesh(n), bb = MO.meshBounds(M);
  const res = TX.textureMesh(M, n.matrix, { kind: 'knurl', size: 3, depth: 0.5, faces: 'sides', raised: true });
  const info = solidOf(res.mesh), tb = MO.meshBounds(res.mesh);
  out.box = { triangles: res.triangles, textured: res.textured, size: tb.size.map((v) => +v.toFixed(2)), closed: info.closed };
  check('box-closed', info.closed, out.box);
  check('box-many-triangles', res.triangles > 5000 && res.textured > 1000, out.box);
  // raised by up to the depth on the sides; the height is as it was
  check('box-grows-sideways', tb.size[0] > 30.5 && tb.size[0] <= 31.001 && tb.size[1] > 20.5 && tb.size[1] <= 21.001 && near(tb.size[2], 15, 1e-4), tb.size);
  check('box-volume-up', info.volume > 30 * 20 * 15 + 100 && info.volume < 31 * 21 * 15, info.volume);
  // the top and bottom are untouched: every point there is at its old height
  let moved = 0; for (let i = 0; i < res.mesh.v.length; i += 3) { const z = res.mesh.v[i + 2]; if (z < bb.min[2] - 1e-5 || z > bb.max[2] + 1e-5) moved += 1; }
  check('box-flat-ends', moved === 0, moved);
  // cut in instead: the shape keeps inside its own size
  const cut = TX.textureMesh(M, n.matrix, { kind: 'ribs', size: 2, depth: 0.4, faces: 'sides', raised: false });
  const cb = MO.meshBounds(cut.mesh), ci = solidOf(cut.mesh);
  check('cut-stays-inside', ci.closed && cb.size[0] <= 30.0001 && cb.size[1] <= 20.0001 && ci.volume < 30 * 20 * 15 - 50, [cb.size, ci.volume]);
  // the top only
  const top = TX.textureMesh(M, n.matrix, { kind: 'bumps', size: 4, depth: 0.8, faces: 'top', raised: true });
  const tpb = MO.meshBounds(top.mesh);
  check('top-only', solidOf(top.mesh).closed && tpb.size[2] > 15.5 && near(tpb.size[0], 30, 1e-4), tpb.size);
  check('needs-faces', (() => { try { TX.textureMesh(M, n.matrix, { kind: 'knurl', size: 0, depth: 1 }); return false; } catch { return true; } })());
  reset();
}

// ---------------------------------------------------------------- 3. round a cylinder, without a seam
{
  const n = add('cylinder');
  ed.select([n.id]); ed.setShapeSize(0, 24, false); ed.setShapeSize(1, 24, false); ed.setShapeSize(2, 30, true);
  const node = ed.node(n.id), M = MO.nodeToMesh(node);
  const res = TX.textureMesh(M, node.matrix, { kind: 'knurl', size: 2.5, depth: 0.5, faces: 'sides', raised: true, wrap: 'round' });
  const info = solidOf(res.mesh), tb = MO.meshBounds(res.mesh);
  out.cylinder = { triangles: res.triangles, size: tb.size.map((v) => +v.toFixed(2)), closed: info.closed };
  check('cylinder-closed', info.closed, out.cylinder);
  check('cylinder-grows', tb.size[0] > 24.6 && tb.size[0] <= 25.01 && near(tb.size[2], 30, 1e-4), tb.size);
  // no seam: the heights just either side of where the angle wraps round are the same
  const turns = Math.round((2 * Math.PI * 12) / 2.5);
  check('whole-repeats-round', near(TX.textureHeight('knurl', 0.001, 0.4), TX.textureHeight('knurl', turns + 0.001, 0.4), 1e-9), turns);
  // a shape that is turned over keeps the pattern on what were its sides
  ed.rotateSelection('x', 90);
  const turned = ed.node(n.id), M2 = MO.nodeToMesh(turned);
  const r2 = TX.textureMesh(M2, turned.matrix, { kind: 'ribs', size: 2.5, depth: 0.5, faces: 'sides', raised: true, wrap: 'round' });
  const b2 = MO.meshBounds(r2.mesh), b0 = MO.meshBounds(M2);
  check('turned-shape', solidOf(r2.mesh).closed && near(b2.size[1], b0.size[1], 1e-3) && b2.size[0] > b0.size[0] + 0.6, [b0.size, b2.size]);
  reset();
}

// ---------------------------------------------------------------- 4. the dialog
{
  const n = box(25, 25, 12);
  ed.select([n.id]);
  const m = TU.textureDialog(app), t = m.el.__tool;
  check('dialog-flat-for-a-box', t.state.wrap === 'flat' && t.state.faces === 'sides');
  t.state.kind = 'hex'; t.state.size = 4; t.state.depth = 0.5;
  const res = await t.run(); await wait(100);
  const made = ed.doc.nodes[0];
  check('dialog-makes-mesh', res && res.closed && ed.doc.nodes.length === 1 && made.kind === 'mesh' && made.color === n.color, [res && res.closed, made.kind]);
  check('dialog-in-place', near(ed.bounds([made]).min.z, 0, 1e-4));
  await shot('texture-hex');
  ed.undo();
  check('dialog-undo', ed.doc.nodes[0].kind === 'box');
  closeModals(); reset();
  const c = add('cylinder'); ed.select([c.id]);
  const m2 = TU.textureDialog(app);
  check('dialog-round-for-a-cylinder', m2.el.__tool.state.wrap === 'round');
  m2.el.__tool.state.kind = 'knurl';
  await m2.el.__tool.run(); await wait(100);
  await shot('texture-knurl');
  closeModals(); reset();
  check('in-menu', app.moreToolItems().some((i) => i.label === 'Texture…'));
}

return { out, fails };
