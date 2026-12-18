// Clicking a resize square picks it (it turns red): a typed size then moves that end of the selection
// and leaves the opposite end where it is.
//   node tools/run.js --smoke=tools/smoke-grip.js [--shots=<folder>]
const app = window.dabble, ed = app.editor, vp = app.viewport, gz = app.gizmo;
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

const box = () => { const b = ed.bounds(ed.selectedNodes()); return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]; };
const same = (a, b, idx) => idx.every((i) => near(a[i], b[i]));
const MINX = 0, MINY = 1, MINZ = 2, MAXX = 3, MAXY = 4, MAXZ = 5;
// the squares, in the order they are made: four corners (x end, y end), four sides, the height square
const corner = (i, j) => document.querySelectorAll('.gz-corner:not(.gz-top)')[i * 2 + j];
const side = (axis, i) => document.querySelectorAll('.gz-edge')[i * 2 + (axis === 'y' ? 1 : 0)];
const topSq = () => document.querySelector('.gz-top');
const picked = () => [...document.querySelectorAll('.gz-picked')];
const at = (el, dx = 0, dy = 0) => { const r = el.getBoundingClientRect(); return { clientX: r.left + r.width / 2 + dx, clientY: r.top + r.height / 2 + dy }; };
const fire = (el, type, pos, extra = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, pointerType: 'mouse', ...pos, ...extra }));
/** Press a square and let go, with the pointer wandering `jitter` pixels in between. */
const click = (el, jitter = 0, extra = {}) => {
  vp.renderNow();
  const p = at(el);
  fire(el, 'pointerdown', p, extra);
  if (jitter) fire(el, 'pointermove', at(el, jitter, 0), extra);
  fire(el, 'pointerup', jitter ? at(el, jitter, 0) : p, extra);
  vp.renderNow();
};
/** Type a size into one of the numbers on the shape. */
const type = (key, text) => {
  vp.renderNow();
  gz.labels[key].el.click();
  const input = gz.labels[key].el.querySelector('input');
  if (!input) return false;
  input.value = text; input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  vp.renderNow();
  return true;
};
const steps = () => ed.history.index;

// ---------------------------------------------------------------- 1. nothing picked: as before
const a = add('box', 10, 10);
ed.select([a.id]);
vp.renderNow();
{
  check('squares-there', !!corner(1, 1) && !!side('x', 0) && !!topSq() && document.querySelectorAll('.gz-corner:not(.gz-top)').length === 4 && document.querySelectorAll('.gz-edge').length === 4);
  check('none-picked-at-first', picked().length === 0 && ed.sizeEnds() === null);
  const b0 = box();
  check('typed-x', type('x', '30'));
  let b = box();
  check('default-x-keeps-left', same(b, b0, [MINX, MINY, MINZ, MAXY, MAXZ]) && near(b[MAXX] - b[MINX], 30), b.map(r2));
  type('y', '26'); type('z', '14');
  b = box();
  check('default-keeps-left-front-bottom', same(b, b0, [MINX, MINY, MINZ]) && near(b[MAXY] - b[MINY], 26) && near(b[MAXZ] - b[MINZ], 14), b.map(r2));
  check('tip-says-click', /Click to make typed sizes move this corner/.test(corner(0, 0).title) && /Click/.test(side('x', 0).title) && /Click/.test(topSq().title), corner(0, 0).title);
}

// ---------------------------------------------------------------- 2. a clicked corner turns red and is the one that moves
{
  const b0 = box(), m0 = [...ed.node(a.id).matrix], s0 = steps();
  click(corner(0, 0)); // left, front
  check('click-picks', picked().length === 1 && picked()[0] === corner(0, 0) && JSON.stringify(ed.sizeEnds()) === '{"x":0,"y":0}', [picked().length, ed.sizeEnds()]);
  check('click-changes-nothing', ed.node(a.id).matrix.every((v, i) => v === m0[i]) && steps() === s0, [steps(), s0]);
  check('picked-is-red', getComputedStyle(corner(0, 0)).backgroundColor === 'rgb(255, 82, 82)' && getComputedStyle(corner(1, 1)).backgroundColor !== 'rgb(255, 82, 82)', getComputedStyle(corner(0, 0)).backgroundColor);
  check('picked-tip', /opposite corner stays/.test(corner(0, 0).title) && /Click to make/.test(corner(1, 1).title), corner(0, 0).title);
  await shot('grip-picked');
  type('x', '40');
  let b = box();
  check('picked-x-keeps-right', same(b, b0, [MAXX, MINY, MAXY, MINZ, MAXZ]) && near(b[MAXX] - b[MINX], 40), b.map(r2));
  type('y', '18');
  b = box();
  check('picked-y-keeps-back', same(b, b0, [MAXX, MAXY, MINZ, MAXZ]) && near(b[MAXY] - b[MINY], 18), b.map(r2));
  type('z', '9');
  b = box();
  check('picked-corner-height-from-bottom', same(b, b0, [MAXX, MAXY, MINZ]) && near(b[MAXZ], b0[MINZ] + 9), b.map(r2));
  check('still-picked-after-typing', picked().length === 1 && picked()[0] === corner(0, 0));
  // each typed size is one step of undo, and the square stays picked
  ed.undo(); vp.renderNow();
  b = box();
  check('undo-one-step', near(b[MAXZ] - b[MINZ], b0[MAXZ] - b0[MINZ]) && near(b[MAXY] - b[MINY], 18) && picked()[0] === corner(0, 0), b.map(r2));
  await shot('grip-typed');

  // Position & size in the side panel goes by the same corner
  const sizeRow = [...document.querySelectorAll('.inspector .xyz')].find((r) => r.firstElementChild && r.firstElementChild.textContent === 'Size');
  const field = sizeRow && sizeRow.querySelector('input.ax-x');
  check('panel-size-field', !!field);
  if (field) {
    const b1 = box();
    field.value = '25'; field.dispatchEvent(new Event('change', { bubbles: true })); vp.renderNow();
    b = box();
    check('panel-x-keeps-right', same(b, b1, [MAXX, MINY, MAXY, MINZ, MAXZ]) && near(b[MAXX] - b[MINX], 25), b.map(r2));
    // with "Scale all axes together" the far corner still stays (and the bottom)
    app.inspector.uniform.checked = true;
    field.value = '50'; field.dispatchEvent(new Event('change', { bubbles: true })); vp.renderNow();
    b = box();
    check('panel-uniform-keeps-corner', same(b, b1, [MAXX, MAXY, MINZ]) && near(b[MAXX] - b[MINX], 50) && near(b[MAXY] - b[MINY], 2 * (b1[MAXY] - b1[MINY])) && near(b[MAXZ] - b[MINZ], 2 * (b1[MAXZ] - b1[MINZ])), b.map(r2));
    app.inspector.uniform.checked = false;
  }

  // another corner takes over; only one is red
  click(corner(1, 0)); // right, front
  check('other-corner-takes-over', picked().length === 1 && picked()[0] === corner(1, 0) && JSON.stringify(ed.sizeEnds()) === '{"x":1,"y":0}', ed.sizeEnds());
  const b2 = box();
  type('x', '20'); type('y', '20');
  b = box();
  check('right-front-moves', same(b, b2, [MINX, MAXY, MINZ, MAXZ]) && near(b[MAXX] - b[MINX], 20) && near(b[MAXY] - b[MINY], 20), b.map(r2));
  // clicking it again lets it go
  click(corner(1, 0));
  check('click-again-lets-go', picked().length === 0 && ed.sizeEnds() === null && /Click to make/.test(corner(1, 0).title));
  out.corner = box().map(r2);
}

// ---------------------------------------------------------------- 3. a click is not a drag, a drag is not a click
{
  const m0 = [...ed.node(a.id).matrix], s0 = steps();
  // a pointer that wanders a couple of pixels while it is pressed still clicks, and the shape keeps its size
  click(corner(1, 1), 3);
  check('wobbly-click-picks', picked()[0] === corner(1, 1) && ed.node(a.id).matrix.every((v, i) => v === m0[i]) && steps() === s0, [ed.sizeEnds(), steps() - s0]);
  click(corner(1, 1), 8, { pointerType: 'touch' }); // a finger wanders further
  check('finger-click-lets-go', picked().length === 0 && ed.node(a.id).matrix.every((v, i) => v === m0[i]) && steps() === s0);
  // a real drag resizes as before, against the opposite corner, and picks nothing
  click(corner(0, 0));
  const b0 = box();
  vp.renderNow();
  const el = corner(1, 1), client = (x, y, z) => { const p = vp.project(new THREE.Vector3(x, y, z), {}), r = vp.canvas.getBoundingClientRect(); return { clientX: r.left + p.x, clientY: r.top + p.y }; };
  fire(el, 'pointerdown', client(b0[MAXX], b0[MAXY], b0[MINZ]));
  fire(el, 'pointermove', client(b0[MAXX] + 10, b0[MAXY] + 5, b0[MINZ]));
  fire(el, 'pointerup', client(b0[MAXX] + 10, b0[MAXY] + 5, b0[MINZ]));
  vp.renderNow();
  const b = box();
  check('drag-resizes', same(b, b0, [MINX, MINY, MINZ, MAXZ]) && near(b[MAXX], b0[MAXX] + 10, 1.01) && near(b[MAXY], b0[MAXY] + 5, 1.01) && steps() === s0 + 1, b.map(r2));
  check('drag-does-not-pick', picked().length === 1 && picked()[0] === corner(0, 0));
  click(corner(0, 0));
  check('let-go', picked().length === 0);
  // only the left button picks
  { const sq = corner(1, 0), p = at(sq); fire(sq, 'pointerdown', p, { button: 2, buttons: 2 }); fire(sq, 'pointerup', p, { button: 2 }); vp.renderNow(); }
  check('right-button-picks-nothing', picked().length === 0 && ed.sizeEnds() === null);
  // On a touch screen the squares of a small shape share the space a finger can press, and the press
  // lands on whichever is drawn on top. It goes to the square whose middle is nearest.
  { vp.renderNow(); const sq = side('x', 1), p = at(corner(1, 1)); fire(sq, 'pointerdown', p); fire(sq, 'pointerup', p); vp.renderNow(); }
  check('nearest-square-takes-press', picked().length === 1 && picked()[0] === corner(1, 1), ed.sizeEnds());
  { const sq = corner(1, 1), p = at(side('y', 0)), q = box(); fire(sq, 'pointerdown', p); fire(sq, 'pointermove', { clientX: p.clientX, clientY: p.clientY + 40 }); fire(sq, 'pointerup', { clientX: p.clientX, clientY: p.clientY + 40 }); vp.renderNow();
    const r = box(); check('nearest-square-takes-drag', same(r, q, [MINX, MAXX, MAXY, MINZ, MAXZ]) && r[MINY] < q[MINY] - 1, [q.map(r2), r.map(r2)]); ed.undo(); ed.select([a.id]); }
  click(corner(1, 1));
  check('let-go-again', picked().length === 0);
}

// ---------------------------------------------------------------- 4. the squares in the middle of a side, and the height square
{
  click(side('x', 0)); // the left side
  check('side-picks', picked().length === 1 && picked()[0] === side('x', 0) && JSON.stringify(ed.sizeEnds()) === '{"x":0}', ed.sizeEnds());
  check('side-is-red', getComputedStyle(side('x', 0)).backgroundColor === 'rgb(255, 82, 82)');
  let b0 = box();
  type('x', '12'); type('y', '30');
  let b = box();
  check('left-side-moves', same(b, b0, [MAXX, MINY, MINZ, MAXZ]) && near(b[MAXX] - b[MINX], 12) && near(b[MAXY] - b[MINY], 30), b.map(r2));
  click(side('y', 1)); // the back
  b0 = box();
  type('y', '22');
  b = box();
  check('back-side-moves', picked()[0] === side('y', 1) && same(b, b0, [MINX, MAXX, MINY]) && near(b[MAXY] - b[MINY], 22), b.map(r2));

  // the height square, from above: the top moves
  click(topSq());
  check('top-picks', picked().length === 1 && picked()[0] === topSq() && JSON.stringify(ed.sizeEnds()) === '{"z":1}', ed.sizeEnds());
  b0 = box();
  type('z', '16');
  b = box();
  check('top-moves', same(b, b0, [MINX, MINY, MINZ, MAXX, MAXY]) && near(b[MAXZ] - b[MINZ], 16), b.map(r2));
  // seen from below, the square stands under the shape: picked there, the underside moves and the top stays
  // (the camera is put there by hand, so nothing here may draw the view again before the checks are done)
  const cam = vp.camera, saved = cam.position.clone();
  cam.position.z = -Math.abs(saved.z) - 50; cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true); gz.layout();
  check('view-below-lets-go', gz.below && picked().length === 0 && ed.sizeEnds() === null, [gz.below, ed.sizeEnds()]);
  { const p = at(topSq()); fire(topSq(), 'pointerdown', p); fire(topSq(), 'pointerup', p); gz.layout(); }
  check('bottom-picks', gz.below && JSON.stringify(ed.sizeEnds()) === '{"z":0}' && picked()[0] === topSq(), ed.sizeEnds());
  b0 = box();
  ed.setSize('z', 24); gz.layout();
  b = box();
  check('underside-moves', gz.below && same(b, b0, [MINX, MINY, MAXX, MAXY, MAXZ]) && near(b[MAXZ] - b[MINZ], 24), b.map(r2));
  ed.undo(); ed.select([a.id]);
  cam.position.copy(saved); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true); gz.layout();
  check('view-above-lets-go', !gz.below && picked().length === 0 && ed.sizeEnds() === null, [gz.below, ed.sizeEnds()]);
}

// ---------------------------------------------------------------- 5. the pick is about what is selected
{
  const c = add('cylinder', -40, -30);
  ed.select([a.id]);
  click(corner(0, 1)); // left, back
  check('picked-again', picked()[0] === corner(0, 1));
  ed.select([c.id]); vp.renderNow();
  check('other-selection-none', picked().length === 0 && ed.sizeEnds() === null);
  ed.select([a.id]); vp.renderNow();
  check('back-to-it-none', picked().length === 0 && ed.sizeEnds() === null);

  // several shapes: the corner is the corner of all of them together
  ed.select([a.id, c.id]);
  click(corner(1, 1)); // right, back
  const b0 = box(), wa = (() => { const b = ed.bounds([ed.node(a.id)]); return b.max.x - b.min.x; })();
  type('x', String(r2((b0[MAXX] - b0[MINX]) * 1.5)));
  const b = box(), wa1 = (() => { const q = ed.bounds([ed.node(a.id)]); return q.max.x - q.min.x; })();
  check('several-keep-far-corner', same(b, b0, [MINX, MINY, MAXY, MINZ, MAXZ]) && near(b[MAXX] - b[MINX], (b0[MAXX] - b0[MINX]) * 1.5, 0.01) && near(wa1, wa * 1.5, 0.01), [b.map(r2), r2(wa), r2(wa1)]);
  ed.undo(); // (undo also brings back what was selected then)

  // the sliders of a shape (its own width, length and height) go by the picked corner too;
  // with none picked they keep the shape centred, as before
  ed.select([a.id]); vp.renderNow();
  let s0 = box();
  const w = ed.shapeSize(ed.node(a.id));
  ed.setShapeSize(0, w[0] + 10);
  let s1 = box();
  check('slider-centred-without-pick', near(s1[MINX], s0[MINX] - 5) && near(s1[MAXX], s0[MAXX] + 5) && same(s1, s0, [MINY, MAXY, MINZ, MAXZ]), s1.map(r2));
  ed.undo(); ed.select([a.id]);
  click(corner(0, 0));
  s0 = box();
  ed.setShapeSize(0, w[0] + 10); ed.setShapeSize(1, w[1] + 4); ed.setShapeSize(2, w[2] + 6);
  s1 = box();
  check('slider-keeps-far-corner', near(s1[MINX], s0[MINX] - 10) && near(s1[MINY], s0[MINY] - 4) && near(s1[MAXZ], s0[MAXZ] + 6) && same(s1, s0, [MAXX, MAXY, MINZ]), [s0.map(r2), s1.map(r2)]);
  // a shape that is turned: its far corner on the workplane still stays
  ed.rotateSelection('z', 30); vp.renderNow();
  check('turning-keeps-pick', picked()[0] === corner(0, 0));
  s0 = box();
  ed.setShapeSize(0, w[0] + 30);
  s1 = box();
  check('turned-keeps-far-corner', same(s1, s0, [MAXX, MAXY, MINZ]) && s1[MINX] < s0[MINX] - 1 && s1[MINY] < s0[MINY] - 1, [s0.map(r2), s1.map(r2)]);

  // a round shape's diameter
  ed.select([c.id]);
  click(corner(1, 0)); // right, front
  s0 = box();
  ed.setShapeDiameter(40);
  s1 = box();
  check('diameter-keeps-far-corner', same(s1, s0, [MINX, MAXY, MINZ, MAXZ]) && s1[MAXX] > s0[MAXX] + 1 && s1[MINY] < s0[MINY] - 1 && near(s1[MAXX] - s1[MINX], s1[MAXY] - s1[MINY], 0.01), [s0.map(r2), s1.map(r2)]);
  await shot('grip-cylinder');

  // a new design starts with none picked
  out.endPick = ed.sizeEnds();
  ed.select([]); vp.renderNow();
  check('nothing-selected-none', picked().length === 0 && ed.sizeEnds() === null && ed.sizeGrip === null);
}

// ---------------------------------------------------------------- 6. the distances of a move stay when a square is only clicked
reset();
{
  const n = add('box', 0, 0);
  ed.select([]);
  await wait(200);
  const rect = () => vp.canvas.getBoundingClientRect();
  const client = (x, y, z) => { const p = vp.project(new THREE.Vector3(x, y, z), {}), r = rect(); return { clientX: r.left + p.x, clientY: r.top + p.y }; };
  const b = ed.bounds([ed.node(n.id)]), cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2, z = b.max.z;
  fire(vp.canvas, 'pointerdown', client(cx, cy, z));
  for (const f of [0.3, 0.7, 1]) fire(vp.canvas, 'pointermove', client(cx + 12 * f, cy - 8 * f, z));
  fire(vp.canvas, 'pointerup', client(cx + 12, cy - 8, z));
  vp.renderNow();
  check('moved-shown', !!ed.moved && gz.labels.mx.el.style.display !== 'none', !!ed.moved);
  click(corner(1, 1));
  check('click-keeps-distances', !!ed.moved && picked()[0] === corner(1, 1) && gz.labels.mx.el.style.display !== 'none', [!!ed.moved, picked().length]);
  // a drag of the square takes them away, as before
  const q = ed.bounds([ed.node(n.id)]);
  fire(corner(1, 1), 'pointerdown', client(q.max.x, q.max.y, q.min.z));
  fire(corner(1, 1), 'pointermove', client(q.max.x + 10, q.max.y + 10, q.min.z));
  fire(corner(1, 1), 'pointerup', client(q.max.x + 10, q.max.y + 10, q.min.z));
  check('drag-ends-distances', !ed.moved);
}

await shot('grip-end');
return { out, fails };
