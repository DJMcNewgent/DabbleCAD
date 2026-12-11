// A pen or Apple Pencil (src/renderer/touch.js): node tools/run.js --smoke=tools/smoke-pen.js
const app = window.dabble, ed = app.editor, vp = app.viewport;
const { CATALOG, nodeFromCatalog } = window.dabbleLib.shapes;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (id, x, y) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const out = {}; const fails = [];
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const V3 = vp.target.constructor;
const cv = vp.canvas;
const scr = (x, y, z) => { const p = vp.project(new V3(x, y, z), {}); const r = cv.getBoundingClientRect(); return [r.left + p.x, r.top + p.y]; };
const point = (kind, el, type, id, [x, y], button = 0) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: kind, isPrimary: true, button: type === 'pointermove' ? -1 : button, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y, pressure: type === 'pointerup' ? 0 : 0.5 }));
const pen = (type, at, button) => point('pen', cv, type, 21, at, button);
const finger = (type, id, at) => point('touch', cv, type, id, at);
const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

const a = add('box', -30, 0), b = add('box', 30, 0);
// (undo puts the design back from a copy, so a shape is looked up again each time it is measured)
const left = (n) => ed.bounds([ed.node(n.id)]).min.x;
ed.clearSelection(); vp.home(); await wait(700); vp.renderNow();
const r = cv.getBoundingClientRect();
const empty = [r.left + r.width * 0.5, r.top + r.height * 0.93];
check('empty-spot-is-empty', !ed.pickNode({ clientX: empty[0], clientY: empty[1] }));

// the pen on a shape selects and drags it, like the left mouse button
{
  const from = scr(-30, 0, 10), to = [from[0] + 60, from[1] + 10];
  const x0 = left(a);
  pen('pointerdown', from); pen('pointermove', [from[0] + 30, from[1] + 5]); pen('pointermove', to); pen('pointerup', to);
  const x1 = left(a);
  check('pen-drags-shape', ed.selection.has(a.id) && Math.abs(x1 - x0) > 3, [x0, x1]);
  ed.undo(); ed.clearSelection(); vp.renderNow();
}

// the pen on empty space draws a selection box and leaves the view alone: fingers turn the view
{
  const t0 = vp.theta, p0 = vp.phi;
  pen('pointerdown', empty); pen('pointermove', [empty[0] + 60, empty[1] - 30]);
  check('pen-draws-a-box', !!document.querySelector('.marquee') && vp.theta === t0 && vp.phi === p0);
  pen('pointerup', [empty[0] + 60, empty[1] - 30]);
  check('pen-box-ends', !document.querySelector('.marquee'));
  ed.clearSelection();
  // moving the pen above the screen without touching it is not a drag
  cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 21, pointerType: 'pen', button: -1, buttons: 0, clientX: empty[0] + 20, clientY: empty[1] - 60 }));
  check('pen-hover-does-nothing', !document.querySelector('.marquee') && vp.theta === t0 && !vp.navigating && ed.selection.size === 0);
}

// pressing and holding the pen on a shape opens its menu
{
  const at = scr(30, 0, 10), x0 = left(b);
  pen('pointerdown', at);
  await wait(650);
  check('pen-hold-opens-menu', !!document.querySelector('.menu') && ed.selection.has(b.id), [!!document.querySelector('.menu'), [...ed.selection]]);
  // the rest of that stroke belongs to nobody: the shape does not follow the pen under the menu
  pen('pointermove', [at[0] + 50, at[1] + 20]); pen('pointerup', [at[0] + 50, at[1] + 20]);
  check('menu-stays-after-lift', !!document.querySelector('.menu'));
  check('held-pen-does-not-drag', Math.abs(left(b) - x0) < 1e-6, [x0, left(b)]);
  escape(); await wait(50);
  check('menu-closes', !document.querySelector('.menu'));
  ed.clearSelection();
}

// a pen that moves before the time is up is drawing, not asking for a menu
{
  pen('pointerdown', empty); pen('pointermove', [empty[0] + 40, empty[1]]);
  await wait(650);
  check('moved-pen-no-menu', !document.querySelector('.menu'));
  pen('pointerup', [empty[0] + 40, empty[1]]);
  ed.clearSelection();
}

// while the pen touches the screen it is the only pointer: a finger that lands (the hand that
// holds the pen) does not turn the view, does not move the shape and does not stop the pen's menu
{
  const at = scr(30, 0, 10), t0 = vp.theta, p0 = vp.phi, x0 = left(b);
  pen('pointerdown', at);
  await wait(200);
  finger('pointerdown', 1, empty); finger('pointermove', 1, [empty[0] + 80, empty[1] - 30]);
  check('resting-hand-leaves-view', vp.theta === t0 && vp.phi === p0, [vp.theta - t0, vp.phi - p0]);
  check('resting-hand-leaves-shape', Math.abs(left(b) - x0) < 1e-6, left(b) - x0);
  await wait(450);
  check('pen-menu-with-hand-down', !!document.querySelector('.menu') && ed.selection.has(b.id));
  pen('pointerup', at);
  // the hand stays out after the pen is lifted, until it is lifted too
  finger('pointermove', 1, [empty[0] + 120, empty[1] - 60]); finger('pointerup', 1, [empty[0] + 120, empty[1] - 60]);
  check('hand-stays-out', vp.theta === t0 && vp.phi === p0 && !document.querySelector('.marquee'));
  escape(); await wait(50);
  ed.clearSelection();
}

// a finger is turning the view and the pen lands: the turning ends and the pen works
{
  const t0 = vp.theta;
  finger('pointerdown', 2, empty); finger('pointermove', 2, [empty[0] + 40, empty[1]]);
  const t1 = vp.theta;
  check('finger-turns-view', Math.abs(t1 - t0) > 0.1, t1 - t0);
  // the pen held just above the glass meanwhile is not part of the turning
  cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 21, pointerType: 'pen', button: -1, buttons: 0, clientX: empty[0] - 200, clientY: empty[1] - 200 }));
  check('hovering-pen-leaves-turning', vp.theta === t1, vp.theta - t1);
  vp.renderNow();
  const at = scr(30, 0, 10), x0 = left(b);
  pen('pointerdown', at);
  check('pen-ends-turning', !vp.navigating);
  finger('pointermove', 2, [empty[0] + 90, empty[1]]);
  const t2 = vp.theta;
  check('finger-is-out', t2 === t1, t2 - t1);
  pen('pointermove', [at[0] + 30, at[1] + 5]); pen('pointermove', [at[0] + 60, at[1] + 10]); pen('pointerup', [at[0] + 60, at[1] + 10]);
  check('pen-works-after-finger', ed.selection.has(b.id) && Math.abs(left(b) - x0) > 3 && vp.theta === t2, [left(b) - x0, vp.theta - t2]);
  finger('pointerup', 2, [empty[0] + 90, empty[1]]);
  ed.undo(); ed.clearSelection(); vp.home(); await wait(900); vp.renderNow();
}

// two fingers are moving the view and the pen lands: the same
{
  const tx = vp.target.x, ty = vp.target.y;
  const f1 = [empty[0] - 40, empty[1] - 40], f2 = [empty[0] + 40, empty[1] - 40];
  finger('pointerdown', 3, f1); finger('pointerdown', 4, f2);
  finger('pointermove', 3, [f1[0] + 50, f1[1]]); finger('pointermove', 4, [f2[0] + 50, f2[1]]);
  const moved = Math.hypot(vp.target.x - tx, vp.target.y - ty);
  check('two-fingers-pan', moved > 1 && vp.navigating, moved);
  vp.renderNow();
  const at = scr(30, 0, 10);
  pen('pointerdown', at);
  check('pen-ends-pan', !vp.navigating);
  const mx = vp.target.x, my = vp.target.y;
  finger('pointermove', 3, [f1[0] + 120, f1[1]]); finger('pointermove', 4, [f2[0] + 120, f2[1]]);
  check('fingers-are-out', vp.target.x === mx && vp.target.y === my);
  pen('pointerup', at);
  finger('pointerup', 3, [f1[0] + 120, f1[1]]); finger('pointerup', 4, [f2[0] + 120, f2[1]]);
  check('pen-tap-selects', ed.selection.has(b.id));
  // with everything lifted, fingers work again
  const t0 = vp.theta;
  finger('pointerdown', 5, empty); finger('pointermove', 5, [empty[0] + 40, empty[1]]); finger('pointerup', 5, [empty[0] + 40, empty[1]]);
  check('fingers-work-again', Math.abs(vp.theta - t0) > 0.1, vp.theta - t0);
  ed.clearSelection(); vp.home(); await wait(900); vp.renderNow();
}

// the button on the side of a pen is the right button already: nothing is added to it
{
  const at = scr(30, 0, 10);
  pen('pointerdown', at, 2);
  await wait(650);
  check('side-button-is-left-alone', !document.querySelector('.menu'));
  pen('pointerup', at, 2);
  await wait(50);
  escape(); await wait(50);
  ed.clearSelection();
}

// Apple Pencil, a double tap on its side: undo, as Ctrl+Z would
{
  const n0 = ed.doc.nodes.length;
  add('sphere', 0, 40);
  check('shape-added', ed.doc.nodes.length === n0 + 1);
  window.dispatchEvent(Object.assign(new Event('dabblePencil'), { kind: 'tap' }));
  await wait(30);
  check('double-tap-undoes', ed.doc.nodes.length === n0, ed.doc.nodes.length);
  // an open dialog is left alone
  add('sphere', 0, 40);
  const m = window.dabbleLib.dialogs.shortcutsDialog ? window.dabbleLib.dialogs.shortcutsDialog(app) : null;
  await wait(30);
  if (document.querySelector('.modal-backdrop')) {
    window.dispatchEvent(Object.assign(new Event('dabblePencil'), { kind: 'tap' }));
    await wait(30);
    check('double-tap-leaves-dialogs-alone', ed.doc.nodes.length === n0 + 1, ed.doc.nodes.length);
    escape(); await wait(50);
  } else out.noDialog = !m;
  ed.undo(); ed.clearSelection(); vp.renderNow();
  await wait(100);
}

// Apple Pencil Pro, a squeeze: the menu where the tip is
{
  const at = scr(30, 0, 10);
  window.dispatchEvent(Object.assign(new Event('dabblePencil'), { kind: 'squeeze', x: at[0], y: at[1] }));
  await wait(50);
  const menu = document.querySelector('.menu');
  check('squeeze-opens-menu', !!menu && ed.selection.has(b.id), [!!menu, [...ed.selection]]);
  escape(); await wait(50);
  // a squeeze that does not say where the pencil is does nothing
  ed.clearSelection();
  window.dispatchEvent(Object.assign(new Event('dabblePencil'), { kind: 'squeeze' }));
  await wait(50);
  check('squeeze-without-a-place', !document.querySelector('.menu'));
}

// iPad: pressing and holding something that has a right-click menu of its own asks for that menu,
// and lifting the finger afterwards is not also a tap on it
{
  window.dabbleLib.touch.installHoldMenus();
  const tile = document.createElement('div');
  tile.style.cssText = 'position:fixed;left:8px;top:8px;width:60px;height:60px;z-index:999';
  document.body.appendChild(tile);
  let menus = 0, taps = 0, where = null;
  tile.addEventListener('contextmenu', (e) => { e.preventDefault(); menus++; where = [e.clientX, e.clientY]; });
  tile.addEventListener('click', () => taps++);
  const at = [30, 30];
  point('touch', tile, 'pointerdown', 31, at);
  await wait(650);
  check('hold-asks-for-the-menu', menus === 1 && where && where[0] === 30 && where[1] === 30, [menus, where]);
  point('touch', tile, 'pointerup', 31, at);
  tile.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 }));
  check('lifting-is-not-a-tap', taps === 0, taps);
  await wait(450);
  tile.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 }));
  check('later-taps-work', taps === 1, taps);
  // a finger that moves is scrolling, and a short tap is a tap
  point('touch', tile, 'pointerdown', 32, at); point('touch', tile, 'pointermove', 32, [30, 60]);
  await wait(650);
  point('touch', tile, 'pointerup', 32, [30, 60]);
  point('pen', tile, 'pointerdown', 33, at); point('pen', tile, 'pointerup', 33, at);
  await wait(650);
  check('moving-or-tapping-is-no-menu', menus === 1, menus);
  // the pencil holds the same way
  point('pen', tile, 'pointerdown', 34, at);
  await wait(650);
  point('pen', tile, 'pointerup', 34, at);
  check('pencil-hold-asks-too', menus === 2, menus);
  // a text box keeps the long press for the cursor
  const box = document.createElement('input');
  box.style.cssText = 'position:fixed;left:80px;top:8px;width:80px;z-index:999';
  document.body.appendChild(box);
  let boxMenus = 0;
  box.addEventListener('contextmenu', () => boxMenus++);
  point('touch', box, 'pointerdown', 35, [100, 16]);
  await wait(650);
  point('touch', box, 'pointerup', 35, [100, 16]);
  check('text-boxes-are-left-alone', boxMenus === 0, boxMenus);
  tile.remove(); box.remove();
  await wait(450);
}

return { fails, ...out };
