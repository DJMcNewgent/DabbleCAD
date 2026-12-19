// Both mouse buttons held and dragged slide the view (pan) in the 3D design view, whichever
// button went down first; one button on its own does what it did before.
//   node tools/run.js --smoke=tools/smoke-pan.js
const app = window.dabble, ed = app.editor, vp = app.viewport, cv = vp.canvas;
const lib = window.dabbleLib;
const { THREE } = lib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const reset = () => { ed.selectAll(); ed.deleteSelection(); };
const scr = (x, y, z) => { const p = vp.project(new THREE.Vector3(x, y, z), {}); const r = cv.getBoundingClientRect(); return [r.left + p.x, r.top + p.y]; };
// a mouse: `button` is the one that changed (-1 for none), `buttons` the ones held (1 left, 2 right)
const mouse = (type, [x, y], button, buttons, kind = 'mouse') => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: kind, isPrimary: true, button, buttons, clientX: x, clientY: y }));
const view = () => ({ theta: vp.theta, phi: vp.phi, target: vp.target.toArray() });
const turned = (a, b) => !near(a.theta, b.theta) || !near(a.phi, b.phi);
const slid = (a, b) => Math.hypot(a.target[0] - b.target[0], a.target[1] - b.target[1], a.target[2] - b.target[2]);
const menus = () => document.querySelectorAll('.menu').length;
const closeMenus = () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); };
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);
reset();
vp.home(); await wait(700);
const box = add('box', 0, 0);
ed.clearSelection();
const onBox = scr(0, 0, 10), empty = scr(70, -70, 0);
const by = (p, dx, dy) => [p[0] + dx, p[1] + dy];

// ---------------------------------------------------------------- 1. one button on its own, as before
{
  let v0 = view();
  mouse('pointerdown', empty, 2, 2); mouse('pointermove', by(empty, 60, 20), -1, 2); mouse('pointerup', by(empty, 60, 20), 2, 0);
  let v1 = view();
  check('right-drag-orbits', turned(v0, v1) && slid(v0, v1) < 1e-6, [v0, v1]);
  check('right-drag-no-menu', menus() === 0);
  v0 = view();
  mouse('pointerdown', empty, 1, 4); mouse('pointermove', by(empty, 40, 30), -1, 4); mouse('pointerup', by(empty, 40, 30), 1, 0);
  v1 = view();
  check('middle-drag-pans', !turned(v0, v1) && slid(v0, v1) > 1);
  // a right click that does not move still opens the menu
  ed.select([box.id]);
  const p = scr(0, 0, 10);
  mouse('pointerdown', p, 2, 2); mouse('pointerup', p, 2, 0);
  await wait(60);
  check('right-click-menu', menus() === 1, menus());
  closeMenus(); await wait(60);
  [...document.querySelectorAll('.menu')].forEach((m) => m.remove());
  vp.home(); await wait(700);
}

// ---------------------------------------------------------------- 2. right first, then left as well
{
  const v0 = view();
  mouse('pointerdown', empty, 2, 2);
  mouse('pointermove', empty, 0, 3); // the left button goes down too
  mouse('pointermove', by(empty, 80, 0), -1, 3);
  mouse('pointermove', by(empty, 80, 50), -1, 3);
  const v1 = view();
  check('both-pans', !turned(v0, v1) && slid(v0, v1) > 1, [v0, v1]);
  // letting one of them go does not start turning the view: it slides until both are up
  mouse('pointermove', by(empty, 80, 50), 0, 2);
  mouse('pointermove', by(empty, 130, 90), -1, 2);
  const v2 = view();
  check('both-then-one-still-pans', !turned(v1, v2) && slid(v1, v2) > 1, [v1, v2]);
  mouse('pointerup', by(empty, 130, 90), 2, 0);
  await wait(60);
  check('both-no-menu', menus() === 0, menus());
  check('both-ends', vp.navigating === false);
  out.slid = +slid(v0, v2).toFixed(2);
  vp.home(); await wait(700);
}

// ---------------------------------------------------------------- 3. left first on empty space, then right as well
{
  ed.select([box.id]);
  const v0 = view();
  mouse('pointerdown', empty, 0, 1);
  mouse('pointermove', by(empty, 2, 1), 2, 3); // the right button goes down too
  mouse('pointermove', by(empty, 70, 40), -1, 3);
  const v1 = view();
  check('left-then-right-pans', !turned(v0, v1) && slid(v0, v1) > 1, [v0, v1]);
  check('left-then-right-no-box', !document.querySelector('.marquee'));
  mouse('pointerup', by(empty, 70, 40), 0, 0);
  await wait(60);
  check('left-then-right-keeps-selection', ed.selection.size === 1 && ed.selection.has(box.id), [...ed.selection]);
  check('left-then-right-no-menu', menus() === 0 && !document.querySelector('.marquee'));
  // a selection box that was already being drawn is put away, and nothing is selected by it
  ed.clearSelection();
  const far = scr(-70, 70, 0);
  mouse('pointerdown', far, 0, 1);
  mouse('pointermove', onBox, -1, 1);
  check('box-drawn', !!document.querySelector('.marquee'));
  mouse('pointermove', onBox, 2, 3);
  check('box-put-away', !document.querySelector('.marquee'));
  mouse('pointermove', by(onBox, 30, 30), -1, 3);
  mouse('pointerup', by(onBox, 30, 30), 0, 0);
  check('box-selects-nothing', ed.selection.size === 0, [...ed.selection]);
  vp.home(); await wait(700);
}

// ---------------------------------------------------------------- 4. left first on a shape, then right as well
{
  ed.clearSelection();
  const at = () => { const b = ed.bounds([ed.node(box.id)]); return [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2]; };
  const p0 = at(), v0 = view(), p = scr(0, 0, 20);
  mouse('pointerdown', p, 0, 1);
  mouse('pointermove', by(p, 1, 1), 2, 3);
  mouse('pointermove', by(p, 90, 30), -1, 3);
  mouse('pointerup', by(p, 90, 30), 0, 0);
  const v1 = view(), p1 = at();
  check('on-shape-pans', !turned(v0, v1) && slid(v0, v1) > 1, [v0, v1]);
  check('on-shape-stays', near(p0[0], p1[0]) && near(p0[1], p1[1]), [p0, p1]);
  // a shape that was already being dragged is put down where it had got to, as one undo step
  vp.home(); await wait(700);
  const q = scr(0, 0, 20);
  mouse('pointerdown', q, 0, 1);
  mouse('pointermove', by(q, 60, 0), -1, 1);
  mouse('pointermove', by(q, 120, 0), -1, 1);
  const mid = at();
  check('drag-moves-first', Math.hypot(mid[0] - p1[0], mid[1] - p1[1]) > 1, [p1, mid]);
  const v2 = view();
  mouse('pointermove', by(q, 120, 0), 2, 3);
  mouse('pointermove', by(q, 200, 60), -1, 3);
  mouse('pointerup', by(q, 200, 60), 0, 0);
  const v3 = view(), end = at();
  check('drag-then-both-pans', !turned(v2, v3) && slid(v2, v3) > 1);
  check('drag-put-down', near(end[0], mid[0]) && near(end[1], mid[1]), [mid, end]);
  ed.undo();
  const back = at();
  check('drag-one-undo', near(back[0], p1[0]) && near(back[1], p1[1]), [p1, back]);
  vp.home(); await wait(700);
}

// ---------------------------------------------------------------- 5. a pen and a finger are not a mouse
{
  ed.clearSelection();
  const v0 = view();
  // a pen's side button with the tip down reports both: it must not slide the view by that rule
  mouse('pointerdown', empty, 0, 1, 'pen');
  mouse('pointermove', by(empty, 3, 3), 2, 3, 'pen');
  mouse('pointermove', by(empty, 60, 40), -1, 3, 'pen');
  const drawn = !!document.querySelector('.marquee');
  mouse('pointerup', by(empty, 60, 40), 0, 0, 'pen');
  const v1 = view();
  check('pen-not-both', drawn && slid(v0, v1) < 1e-6 && !turned(v0, v1), [drawn, v0, v1]);
  check('pen-leaves-nothing', !document.querySelector('.marquee') && vp.navigating === false);
}

reset();
vp.home();
return { out, fails };
