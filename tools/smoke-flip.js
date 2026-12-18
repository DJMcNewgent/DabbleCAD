// A resize square dragged past the side that stays keeps going: the size goes below nothing and the
// shape is turned over (mirrored) about that side.
//   node tools/run.js --smoke=tools/smoke-flip.js [--shots=<folder>]
const app = window.dabble, ed = app.editor, vp = app.viewport;
const lib = window.dabbleLib;
const { THREE } = lib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const r2 = (v) => +v.toFixed(2);
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const reset = () => { ed.selectAll(); ed.deleteSelection(); };
const shot = async (name) => { if (window.__shotDir) { await wait(500); await window.dabbleNative.smokeShot(window.__shotDir + '/' + name + '.png'); } };
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);
reset();

const corner = (i, j) => document.querySelectorAll('.gz-corner:not(.gz-top)')[i * 2 + j];
const side = (axis, i) => document.querySelectorAll('.gz-edge')[i * 2 + (axis === 'y' ? 1 : 0)];
const topSq = () => document.querySelector('.gz-top');
const fire = (el, type, pos, extra = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, pointerType: 'mouse', ...pos, ...extra }));
const client = (p) => { const q = vp.project(new THREE.Vector3(p[0], p[1], p[2]), {}), r = vp.canvas.getBoundingClientRect(); return { clientX: r.left + q.x, clientY: r.top + q.y }; };
/** Drag a square from one place on the workplane (or up the height) to another. */
const drag = (el, from, to, extra = {}) => {
  vp.renderNow();
  fire(el, 'pointerdown', client(from), extra);
  for (const f of [0.4, 0.8, 1]) fire(el, 'pointermove', client(from.map((v, i) => v + (to[i] - v) * f)), extra);
  fire(el, 'pointerup', client(to), extra);
  vp.renderNow();
};
const MINX = 0, MINY = 1, MINZ = 2, MAXX = 3, MAXY = 4, MAXZ = 5;
const box = () => { const b = ed.bounds(ed.selectedNodes()); return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]; };
const det = (n) => new THREE.Matrix4().fromArray(ed.node(n.id).matrix).determinant();
const eps = 0.02;
const is = (b, want) => want.every((v, i) => v == null || near(b[i], v, eps));
/** A new box on its own, selected. */
const fresh = () => { reset(); const n = add('box', 10, 10); ed.select([n.id]); vp.renderNow(); return n; };
const step = ed.snap > 0 ? ed.snap : 0.01;
out.snap = ed.snap;

// ---------------------------------------------------------------- 1. a corner past one side
{
  const n = fresh(), b0 = box(), s0 = ed.history.index;
  check('starts-the-right-way', det(n) > 0);
  drag(corner(1, 1), [b0[MAXX], b0[MAXY], b0[MINZ]], [b0[MINX] - 15, b0[MAXY] + 5, b0[MINZ]]);
  const b = box();
  // the left side stayed; the shape now lies to the left of it
  check('corner-past-left', is(b, [b0[MINX] - 15, b0[MINY], b0[MINZ], b0[MINX], b0[MAXY] + 5, b0[MAXZ]]), b.map(r2));
  check('corner-past-left-turned-over', det(n) < 0, det(n));
  check('one-step', ed.history.index === s0 + 1, [ed.history.index, s0]);
  await shot('flip-corner');
  ed.undo(); vp.renderNow();
  check('undo-puts-it-back', is(box(), b0) && det(n) > 0, box().map(r2));
}

// ---------------------------------------------------------------- 2. a corner past both sides
{
  const n = fresh(), b0 = box();
  drag(corner(1, 1), [b0[MAXX], b0[MAXY], b0[MINZ]], [b0[MINX] - 10, b0[MINY] - 12, b0[MINZ]]);
  const b = box();
  check('corner-past-both', is(b, [b0[MINX] - 10, b0[MINY] - 12, b0[MINZ], b0[MINX], b0[MINY], b0[MAXZ]]), b.map(r2));
  // turned over twice is a half turn: it is the right way out again
  check('corner-past-both-not-mirrored', det(n) > 0, det(n));
}

// ---------------------------------------------------------------- 3. the middle of a side
{
  const n = fresh(), b0 = box(), cy = (b0[MINY] + b0[MAXY]) / 2;
  drag(side('x', 0), [b0[MINX], cy, b0[MINZ]], [b0[MAXX] + 8, cy, b0[MINZ]]);
  const b = box();
  check('side-past-right', is(b, [b0[MAXX], b0[MINY], b0[MINZ], b0[MAXX] + 8, b0[MAXY], b0[MAXZ]]), b.map(r2));
  check('side-past-right-turned-over', det(n) < 0, det(n));
}

// ---------------------------------------------------------------- 4. the height, down through the bottom
{
  const n = fresh(), b0 = box(), cx = (b0[MINX] + b0[MAXX]) / 2, cy = (b0[MINY] + b0[MAXY]) / 2;
  drag(topSq(), [cx, cy, b0[MAXZ]], [cx, cy, b0[MINZ] - 6]);
  const b = box();
  check('height-past-bottom', is(b, [b0[MINX], b0[MINY], b0[MINZ] - 6, b0[MAXX], b0[MAXY], b0[MINZ]]), b.map(r2));
  check('height-past-bottom-turned-over', det(n) < 0, det(n));
  await shot('flip-height');
}

// ---------------------------------------------------------------- 5. it is never nothing
{
  let n = fresh(), b0 = box();
  // exactly on the side that stays: the smallest size, still the right way round
  drag(corner(1, 1), [b0[MAXX], b0[MAXY], b0[MINZ]], [b0[MINX] + step * 0.2, b0[MAXY], b0[MINZ]]);
  let b = box();
  check('at-the-side-smallest', near(b[MAXX] - b[MINX], step, eps) && near(b[MINX], b0[MINX], eps) && det(n) > 0, [b.map(r2), det(n)]);
  n = fresh(); b0 = box();
  // a hair past it: the smallest size on the other side
  drag(corner(1, 1), [b0[MAXX], b0[MAXY], b0[MINZ]], [b0[MINX] - step * 0.2, b0[MAXY], b0[MINZ]]);
  b = box();
  check('just-past-smallest', near(b[MAXX] - b[MINX], step, eps) && near(b[MAXX], b0[MINX], eps) && det(n) < 0, [b.map(r2), det(n)]);
}

// ---------------------------------------------------------------- 6. Shift: the same amount every way, turned over only where it is dragged
{
  const n = fresh(), b0 = box(), w = b0[MAXX] - b0[MINX], l = b0[MAXY] - b0[MINY], hgt = b0[MAXZ] - b0[MINZ];
  drag(corner(1, 1), [b0[MAXX], b0[MAXY], b0[MINZ]], [b0[MINX] - 2 * w, b0[MAXY], b0[MINZ]], { shiftKey: true });
  const b = box();
  check('shift-twice-the-size', is(b, [b0[MINX] - 2 * w, b0[MINY], b0[MINZ], b0[MINX], b0[MINY] + 2 * l, b0[MINZ] + 2 * hgt]), b.map(r2));
  check('shift-turned-over-once', det(n) < 0, det(n));
}

// ---------------------------------------------------------------- 7. Alt: from the middle
{
  const n = fresh(), b0 = box(), cx = (b0[MINX] + b0[MAXX]) / 2, cy = (b0[MINY] + b0[MAXY]) / 2;
  drag(side('x', 1), [b0[MAXX], cy, b0[MINZ]], [cx - 7, cy, b0[MINZ]], { altKey: true });
  const b = box();
  check('alt-through-the-middle', is(b, [cx - 7, b0[MINY], b0[MINZ], cx + 7, b0[MAXY], b0[MAXZ]]), b.map(r2));
  check('alt-turned-over', det(n) < 0, det(n));
}

// ---------------------------------------------------------------- 8. dragging the ordinary way is as before
{
  const n = fresh(), b0 = box();
  drag(corner(1, 1), [b0[MAXX], b0[MAXY], b0[MINZ]], [b0[MAXX] + 6, b0[MAXY] + 4, b0[MINZ]]);
  const b = box();
  check('bigger-as-before', is(b, [b0[MINX], b0[MINY], b0[MINZ], b0[MAXX] + 6, b0[MAXY] + 4, b0[MAXZ]]) && det(n) > 0, b.map(r2));
}

// ---------------------------------------------------------------- 9. a turned-over shape still exports the right way out
{
  reset();
  const n = add('wedge', 10, 10); ed.select([n.id]); vp.renderNow();
  const b0 = box();
  drag(corner(1, 1), [b0[MAXX], b0[MAXY], b0[MINZ]], [b0[MINX] - (b0[MAXX] - b0[MINX]), b0[MAXY], b0[MINZ]]);
  check('wedge-turned-over', det(n) < 0, det(n));
  const g = lib.geometry && lib.geometry.bakedWorldGeometry ? lib.geometry.bakedWorldGeometry(ed.node(n.id), false) : null;
  if (g) {
    // signed volume of the triangles: positive when they face outwards
    const p = g.attributes.position.array, ix = g.index ? g.index.array : null, cnt = ix ? ix.length : p.length / 3;
    let vol = 0;
    for (let i = 0; i < cnt; i += 3) {
      const a = (ix ? ix[i] : i) * 3, c = (ix ? ix[i + 1] : i + 1) * 3, d = (ix ? ix[i + 2] : i + 2) * 3;
      vol += p[a] * (p[c + 1] * p[d + 2] - p[c + 2] * p[d + 1]) - p[a + 1] * (p[c] * p[d + 2] - p[c + 2] * p[d]) + p[a + 2] * (p[c] * p[d + 1] - p[c + 1] * p[d]);
    }
    out.wedgeVolume = r2(vol / 6);
    check('wedge-exports-outwards', vol > 0, vol);
  } else out.wedgeVolume = 'not checked';
  await shot('flip-wedge');
}

reset();
return { out, fails };
