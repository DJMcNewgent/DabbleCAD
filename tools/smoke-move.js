// Center on grid, the lines through the middle of the workplane, and the distances shown (and typed)
// while and after a shape is dragged.
//   node tools/run.js --smoke=tools/smoke-move.js [--shots=<folder>]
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
const mid = (nodes) => { const b = ed.bounds(nodes); return [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.min.z]; };
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);
reset();

// ---------------------------------------------------------------- 1. Center on grid
{
  const btn = app.btn.center;
  check('center-button', !!btn && btn.querySelectorAll('svg path').length === 3 && btn.textContent === 'Center' && btn.classList.contains('disabled'), btn && [btn.querySelectorAll('svg path').length, btn.textContent, btn.className]);
  // it sits between Mirror and Cruise
  check('center-button-place', btn.previousElementSibling === app.btn.mirror && btn.nextElementSibling === app.btn.cruise);
  const a = add('box', 30, 20), b = add('cylinder', 62, 47);
  ed.select([b.id]); ed.transformSelection(new THREE.Matrix4().makeTranslation(0, 0, 7)); // one of them is off the workplane
  ed.select([a.id, b.id]);
  check('center-enabled', !btn.classList.contains('disabled'));
  const a0 = mid([a]), b0 = mid([b]), turn0 = [...ed.node(b.id).matrix].slice(0, 3);
  btn.click();
  const all = mid([ed.node(a.id), ed.node(b.id)]), a1 = mid([ed.node(a.id)]), b1 = mid([ed.node(b.id)]);
  check('center-both', near(all[0], 0) && near(all[1], 0), all.map(r2));
  // they are as far from each other as before, turned the same way, and at the same heights
  check('center-keeps-apart', near(b1[0] - a1[0], b0[0] - a0[0]) && near(b1[1] - a1[1], b0[1] - a0[1]) && near(a1[2], a0[2]) && near(b1[2], 7) && [...ed.node(b.id).matrix].slice(0, 3).every((v, i) => near(v, turn0[i])), [a0, b0, a1, b1].map((p) => p.map(r2)));
  check('center-again-nothing', ed.centerOnGrid() === false);
  ed.undo();
  check('center-undo', near(mid([ed.node(a.id)])[0], a0[0]) && near(mid([ed.node(b.id)])[1], b0[1]));
  // one shape on its own goes to the middle itself
  ed.select([a.id]); ed.centerOnGrid();
  const one = mid([ed.node(a.id)]);
  check('center-one', near(one[0], 0) && near(one[1], 0) && !near(mid([ed.node(b.id)])[0], 0), one.map(r2));
  // a locked shape stays where it is
  ed.select([b.id]); ed.toggleLock();
  check('center-locked', ed.centerOnGrid() === false && btn.classList.contains('disabled'));
  ed.toggleLock();
  out.center = [all.map(r2), one.map(r2)];
}

// ---------------------------------------------------------------- 2. the lines through the middle of the workplane
{
  const u = vp.gridMat.uniforms;
  check('centre-lines', !!u.uCentre && /uCentre/.test(vp.gridMat.fragmentShader) && u.uCentre.value.getHex() !== u.uMajor.value.getHex() && u.uCentre.value.getHex() !== u.uPlane.value.getHex(), u.uCentre && u.uCentre.value.getHexString());
  // they stand out more from the workplane than the other lines do, light or dark
  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const was = vp.theme;
  for (const theme of ['light', 'dark']) {
    vp.setTheme(theme);
    const p = lum(u.uPlane.value), c = Math.abs(lum(u.uCentre.value) - p), m = Math.abs(lum(u.uMajor.value) - p);
    check('centre-lines-' + theme, c > m * 1.5 && (theme === 'light' ? lum(u.uCentre.value) < lum(u.uMajor.value) : lum(u.uCentre.value) > lum(u.uMajor.value)), [r2(c), r2(m)]);
  }
  vp.setTheme(was);
}

// ---------------------------------------------------------------- 3. the distances of a move
reset();
{
  const n = add('box', 10, 10);
  ed.select([]);
  await wait(200);
  const rect = () => vp.canvas.getBoundingClientRect();
  const top = () => { const b = ed.bounds([ed.node(n.id)]); return [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z]; };
  const client = (x, y, z) => { const p = vp.project(new THREE.Vector3(x, y, z), {}), r = rect(); return { clientX: r.left + p.x, clientY: r.top + p.y }; };
  const fire = (type, at, extra = {}) => vp.canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, pointerType: 'mouse', ...at, ...extra }));
  /** Press on the top of the box and drag it dx, dy millimetres; let go unless hold is set. */
  const drag = (dx, dy, hold = false) => {
    const [x, y, z] = top();
    fire('pointerdown', client(x, y, z));
    for (const f of [0.3, 0.7, 1]) fire('pointermove', client(x + dx * f, y + dy * f, z));
    if (!hold) fire('pointerup', client(x + dx, y + dy, z));
    return [x, y, z, dx, dy];
  };
  const L = gz.labels, shown = (el) => el.style.display !== 'none';
  const state = () => { gz.layout(); return [shown(L.mx.el), shown(L.my.el), L.mx.el.textContent, L.my.el.textContent, shown(gz.mbar.x), shown(gz.mbar.y), shown(gz.mdot)]; };
  check('no-distances-before', !shown(L.mx.el) && !shown(L.my.el) && !ed.moved, state());

  // while it is dragged: to the right and to the front are plus (the front is the low end of Y)
  const p0 = mid([ed.node(n.id)]);
  const held = drag(12, -8, true);
  check('distances-while-dragging', !!ed.moved && ed.moved.live && state().join() === 'true,true,12,8,true,true,true', state());
  await shot('move-dragging');
  fire('pointerup', client(held[0] + 12, held[1] - 8, held[2]));
  const p1 = mid([ed.node(n.id)]);
  check('dragged', near(p1[0] - p0[0], 12) && near(p1[1] - p0[1], -8), [p0, p1].map((p) => p.map(r2)));
  check('distances-after-letting-go', !!ed.moved && !ed.moved.live && state().join() === 'true,true,12,8,true,true,true', state());
  // the numbers sit off the bars, apart from each other
  { const a = L.mx.el.getBoundingClientRect(), b = L.my.el.getBoundingClientRect(); check('numbers-apart', a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top, [a.left, a.top, b.left, b.top].map(Math.round)); }
  // they stay at least four seconds
  await wait(3600);
  check('distances-stay-4s', state().slice(0, 2).join() === 'true,true', state());
  await wait(900);
  check('distances-go', !ed.moved && state().slice(0, 2).join() === 'false,false' && !shown(gz.mbar.x) && !shown(gz.mdot), state());

  // to the left and to the back are minus
  drag(-15, 10);
  check('left-and-back-minus', state().slice(2, 4).join() === '-15,-10', state());
  // moved on with the arrow keys, the numbers follow
  ed.nudge(1, 0, 0);
  check('nudge-follows', state().slice(2, 4).join() === '-14,-10', state());

  // a number can be typed over: the shape goes that far from where the drag started
  const start = [...ed.moved.from];
  L.my.el.click();
  let input = L.my.el.querySelector('input');
  check('number-edits', !!input && input.value === '-10' && gz.editingLabel === 'my', input && input.value);
  input.value = '20'; input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  await wait(60);
  let q = mid([ed.node(n.id)]);
  check('typed-front', near(q[1] - start[1], -20) && near(q[0] - start[0], -14), [start, q].map((p) => p.map(r2)));
  // Tab went on to the other number
  input = L.mx.el.querySelector('input');
  check('tab-to-other', !!input && gz.editingLabel === 'mx' && input.value === '-14', [gz.editingLabel, input && input.value]);
  // while one is being typed they do not go away
  await wait(4500);
  check('stay-while-typing', !!ed.moved && gz.editingLabel === 'mx' && state().slice(0, 2).join() === 'true,true', [gz.editingLabel, state()]);
  input.value = '7.5'; input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  q = mid([ed.node(n.id)]);
  check('typed-right', near(q[0] - start[0], 7.5) && near(q[1] - start[1], -20) && !gz.editingLabel && state().slice(2, 4).join() === '7.5,20', [q.map(r2), state()]);
  await shot('move-typed');
  // each typed distance is one step of undo
  ed.undo();
  check('typed-undo', near(mid([ed.node(n.id)])[0] - start[0], -14) && !ed.moved && state().slice(0, 2).join() === 'false,false', [mid([ed.node(n.id)]).map(r2), state()]);

  // picking something else takes them away at once; so does resizing
  const other = add('cylinder', -40, -30);
  ed.select([n.id]);
  drag(5, 5);
  check('shown-again', state().slice(0, 4).join() === 'true,true,5,-5', state());
  ed.select([other.id]);
  check('gone-with-selection', state().slice(0, 2).join() === 'false,false' && !ed.moved, state());
  // inches
  ed.select([n.id]);
  ed.setWorkplane({ units: 'in' });
  { // (the drag goes in whole millimetres, so about an inch)
    const before = mid([ed.node(n.id)]);
    drag(25.4, 0);
    const went = (mid([ed.node(n.id)])[0] - before[0]) / 25.4;
    check('inches', went > 0.9 && went < 1.1 && state().slice(2, 4).join() === went.toFixed(3).replace(/\.?0+$/, '') + ',0', [went, state()]);
  }
  ed.setWorkplane({ units: 'mm' });
  // with Align or Mirror on they are out of the way
  ed.setTool('align');
  check('hidden-in-align', state().slice(0, 2).join() === 'false,false', state());
  ed.setTool('select');
  out.moved = mid([ed.node(n.id)]).map(r2);
}

await shot('move-end');
return { out, fails };
