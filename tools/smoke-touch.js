// Touch gestures (src/renderer/touch.js): node tools/run.js --smoke=tools/smoke-touch.js
const app = window.dabble, ed = app.editor, vp = app.viewport;
const { CATALOG, nodeFromCatalog } = window.dabbleLib.shapes;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (id, x, y) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const out = {}; const fails = [];
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const V3 = vp.target.constructor;
const cv = vp.canvas;
const scr = (x, y, z) => { const p = vp.project(new V3(x, y, z), {}); const r = cv.getBoundingClientRect(); return [r.left + p.x, r.top + p.y]; };
const finger = (type, id, [x, y]) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y }));
const near = (a, b, tol) => Math.abs(a - b) <= tol;

const a = add('box', -30, 0), b = add('box', 30, 0);
ed.clearSelection(); vp.home(); await wait(700); vp.renderNow();
const r = cv.getBoundingClientRect();
const empty = [r.left + r.width * 0.5, r.top + r.height * 0.93];
check('empty-spot-is-empty', !ed.pickNode({ clientX: empty[0], clientY: empty[1] }));

// one finger on empty space orbits; a tap there clears the selection
{
  ed.select([a.id]);
  const t0 = vp.theta, p0 = vp.phi;
  finger('pointerdown', 1, empty); finger('pointermove', 1, [empty[0] + 80, empty[1] - 30]); finger('pointerup', 1, [empty[0] + 80, empty[1] - 30]);
  out.orbit = [+(vp.theta - t0).toFixed(3), +(vp.phi - p0).toFixed(3)];
  check('one-finger-orbits', Math.abs(vp.theta - t0) > 0.3 && Math.abs(vp.phi - p0) > 0.1 && !vp.navigating, out.orbit);
  check('orbit-keeps-selection', ed.selection.has(a.id));
  finger('pointerdown', 1, empty); finger('pointerup', 1, empty);
  check('tap-empty-deselects', ed.selection.size === 0, ed.selection.size);
  vp.home(); await wait(700); vp.renderNow();
}

// one finger on a shape selects and drags it
{
  const from = scr(-30, 0, 10), to = [from[0] + 60, from[1] + 10];
  const x0 = ed.bounds([a]).min.x;
  finger('pointerdown', 1, from); finger('pointermove', 1, [from[0] + 30, from[1] + 5]); finger('pointermove', 1, to); finger('pointerup', 1, to);
  const x1 = ed.bounds([a]).min.x;
  check('finger-drags-shape', ed.selection.has(a.id) && Math.abs(x1 - x0) > 3, [x0, x1]);
  ed.undo(); ed.clearSelection(); vp.renderNow();
}

// two fingers: spreading zooms in about the middle, moving both pans
{
  const c = [r.left + r.width / 2, r.top + r.height / 2];
  const r0 = vp.radius, t0 = vp.theta;
  finger('pointerdown', 1, [c[0] - 50, c[1]]);
  finger('pointerdown', 2, [c[0] + 50, c[1]]);
  check('pinch-starts-pan', vp.navigating === true);
  finger('pointermove', 1, [c[0] - 100, c[1]]);
  finger('pointermove', 2, [c[0] + 100, c[1]]);
  out.pinch = +(vp.radius / r0).toFixed(3);
  check('pinch-zooms-in', near(vp.radius / r0, 0.5, 0.02), out.pinch);
  check('pinch-does-not-orbit', vp.theta === t0);
  const tgt = vp.target.clone();
  finger('pointermove', 1, [c[0] - 100, c[1] + 60]);
  finger('pointermove', 2, [c[0] + 100, c[1] + 60]);
  out.pan = +vp.target.distanceTo(tgt).toFixed(2);
  check('two-finger-pan', out.pan > 1 && near(vp.radius / r0, 0.5, 0.02), [out.pan, vp.radius / r0]);
  finger('pointerup', 1, [c[0] - 100, c[1] + 60]);
  check('pinch-ends', vp.navigating === false);
  // the finger left behind does nothing until it is lifted
  // (the first finger may have landed on a shape and selected it, depending on the window size)
  const t1 = vp.theta, sel1 = [...ed.selection].join();
  finger('pointermove', 2, [c[0] + 180, c[1] + 120]); finger('pointerup', 2, [c[0] + 180, c[1] + 120]);
  check('leftover-finger-ignored', vp.theta === t1 && [...ed.selection].join() === sel1, [vp.theta - t1, [...ed.selection]]);
  ed.clearSelection();
  vp.home(); await wait(700); vp.renderNow();
}

// a second finger ends a shape drag instead of dragging and zooming at once
{
  const from = scr(-30, 0, 10);
  finger('pointerdown', 1, from);
  finger('pointerdown', 2, [from[0] + 120, from[1]]);
  const x0 = ed.bounds([a]).min.x;
  finger('pointermove', 1, [from[0] - 40, from[1]]);
  finger('pointerup', 1, [from[0] - 40, from[1]]); finger('pointerup', 2, [from[0] + 120, from[1]]);
  check('pinch-cancels-drag', near(ed.bounds([a]).min.x, x0, 1e-6));
  ed.clearSelection(); vp.home(); await wait(700); vp.renderNow();
}

// press and hold on a shape opens its menu
{
  const at = scr(30, 0, 10);
  finger('pointerdown', 1, at);
  await wait(650);
  const menu = document.querySelector('.menu');
  check('long-press-menu', !!menu && ed.selection.has(b.id), [!!menu, [...ed.selection]]);
  finger('pointerup', 1, at);
  check('menu-stays-after-lift', !!document.querySelector('.menu'));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await wait(50);
  // moving before the hold time is a drag, not a long press
  ed.clearSelection();
  finger('pointerdown', 1, empty); finger('pointermove', 1, [empty[0] + 40, empty[1]]);
  await wait(650);
  check('moved-finger-no-menu', !document.querySelector('.menu'));
  finger('pointerup', 1, [empty[0] + 40, empty[1]]);
  vp.home(); await wait(700); vp.renderNow();
}

// press and hold on empty space, then drag: a selection box
{
  ed.clearSelection();
  const start = [r.left + r.width * 0.5, r.top + r.height * 0.93];
  const pa = scr(-30, 0, 10), pb = scr(30, 0, 10);
  finger('pointerdown', 1, start);
  await wait(650);
  const t0 = vp.theta;
  finger('pointermove', 1, [(pa[0] + pb[0]) / 2, start[1] - 40]);
  check('hold-then-drag-draws-box', !!document.querySelector('.marquee') && vp.theta === t0 && !document.querySelector('.menu'));
  // sweep a box that reaches both shapes
  const end = [Math.min(pa[0], pb[0]) - 5, Math.min(pa[1], pb[1])];
  finger('pointermove', 1, [Math.max(pa[0], pb[0]) + 5, end[1]]);
  finger('pointermove', 1, end);
  finger('pointerup', 1, end);
  out.boxSelect = ed.selection.size;
  check('box-select-by-touch', ed.selection.size >= 1 && !document.querySelector('.marquee'), out.boxSelect);
}

// the mouse is unaffected: a left drag on empty space still draws a selection box
{
  ed.clearSelection();
  const m = (type, [x, y]) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y }));
  const t0 = vp.theta;
  m('pointerdown', empty); m('pointermove', [empty[0] + 60, empty[1] - 30]);
  check('mouse-still-box-selects', !!document.querySelector('.marquee') && vp.theta === t0);
  m('pointerup', [empty[0] + 60, empty[1] - 30]);
}

return { fails, ...out };
