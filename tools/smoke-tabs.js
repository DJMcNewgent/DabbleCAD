// Several designs open at once (one tab each), copy and paste between them, and the rotate
// handles that lie in the plane they turn in.
//   node tools/run.js --smoke=tools/smoke-tabs.js [--shots=<folder>]
const app = window.dabble, ed = app.editor, vp = app.viewport;
const lib = window.dabbleLib, native = window.dabbleNative;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (kind) => { const n = lib.doc.makeShape(kind, lib.shapes.defaultParams(kind)); ed.addNode(n); return n; };
const onDisk = async (id) => { const has = (await native.listDesigns()).some((m) => m.id === id); return has ? lib.doc.deserializeDoc(await native.loadDesign(id)) : null; };
const tabEls = () => [...document.querySelectorAll('.design-tabs .design-tab')];
const tabEl = (id) => tabEls().find((el) => el.dataset.id === id);
const kinds = () => ed.doc.nodes.map((n) => n.kind).join(',');
const saveDialog = () => [...document.querySelectorAll('.modal')].find((m) => m.querySelector('.modal-title')?.textContent === 'Save changes?');
const answer = async (pending, choice) => {
  await wait(80);
  const dialog = saveDialog();
  if (dialog) [...dialog.querySelectorAll('button')].find((b) => b.textContent.trim() === choice).click();
  return { asked: !!dialog, result: await pending };
};
const shot = async (name) => { if (window.__shotDir) { await wait(400); await native.smokeShot(window.__shotDir + '/' + name + '.png'); } };

app.settings.autosave = true;
app.dashboard.hide();
await wait(300);

// ---------------------------------------------------------------- 1. a second design opens beside the first
await app.newDesign();
await app.closeOtherTabs();
check('start-one-tab', app.tabs.length === 1 && tabEls().length === 1 && tabEl(app.designId).classList.contains('active'), [app.tabs.length, tabEls().length]);
check('plus-button', !!document.querySelector('.design-tabs .design-tab-new'));
const a = app.designId;
const boxA = add('box'); add('sphere');
ed.doc.name = 'Tab test A'; app.nameInput.value = 'Tab test A'; app._title();
vp.theta = 1.234; vp.radius = 321;
await app.newDesign();
const b = app.designId;
check('new-tab', b !== a && app.tabs.length === 2 && ed.doc.nodes.length === 0 && !ed.history.canUndo, [app.tabs.length, ed.doc.nodes.length]);
check('new-tab-order', app.tabs.map((t) => t.id).join() === [a, b].join() && tabEl(b).classList.contains('active') && !tabEl(a).classList.contains('active'));
check('tab-name', tabEl(a).textContent.includes('Tab test A'), tabEl(a).textContent);
check('first-saved-on-leaving', ((await onDisk(a)) || { nodes: [] }).nodes.length === 2);

// ---------------------------------------------------------------- 2. copy in one, paste in the other
check('back-to-first', (await app.openDesign(a)) && app.designId === a && kinds() === 'box,sphere', kinds());
check('view-kept', near(vp.theta, 1.234, 1e-9) && near(vp.radius, 321, 1e-9), [vp.theta, vp.radius]);
check('undo-kept', ed.history.canUndo && !app.dirty);
ed.select([boxA.id]);
ed.copy();
await app.openDesign(b);
check('paste-ready', ed.doc.nodes.length === 0 && !!ed.clipboard && !app.btn.paste.classList.contains('disabled'));
ed.paste();
check('paste-across', kinds() === 'box' && ed.doc.nodes[0].id !== boxA.id, kinds());
await shot('tabs');
ed.undo();
check('undo-is-per-design', ed.doc.nodes.length === 0);
ed.redo();
await app.openDesign(a);
ed.undo();
check('undo-in-first', kinds() === 'box', kinds());
ed.redo();
check('redo-in-first', kinds() === 'box,sphere', kinds());
await app.openDesign(b);
check('second-kept', kinds() === 'box', kinds());

// ---------------------------------------------------------------- 3. an empty new design
await app.newDesign();
const c = app.designId;
check('third-tab-beside', app.tabs.map((t) => t.id).join() === [a, b, c].join(), app.tabs.length);
// it waits in its tab while another tab is looked at (to copy something for it, say)
await app.openDesign(a);
check('empty-tab-stays', app.tabs.length === 3 && !!tabEl(c), app.tabs.length);
check('empty-tab-back', (await app.openDesign(c)) && app.designId === c && ed.doc.nodes.length === 0);
// a design opened from the library takes the place of an untouched new one
await app.closeTab(a);
check('closed-in-background', app.tabs.map((t) => t.id).join() === [b, c].join() && app.designId === c);
await app.openDesign(a);
check('empty-tab-replaced', app.tabs.map((t) => t.id).join() === [b, a].join() && app.designId === a && tabEls().length === 2 && kinds() === 'box,sphere', [app.tabs.length, kinds()]);

// ---------------------------------------------------------------- 4. clicking, stepping and closing tabs
tabEl(b).click();
await wait(400);
check('click-tab', app.designId === b && kinds() === 'box');
await app.cycleTab(1);
check('cycle', app.designId === a);
await app.cycleTab(-1);
check('cycle-back', app.designId === b);
tabEl(a).querySelector('.design-tab-close').click();
await wait(400);
check('close-other-tab', app.tabs.length === 1 && app.designId === b && !!(await onDisk(a)), app.tabs.length);
check('remembered', app.settings.openTabs.active === b && app.settings.openTabs.ids.join() === b);
await app.openDesign(a);
check('reopened-from-library', app.tabs.length === 2 && kinds() === 'box,sphere');
await app.closeTab();
check('close-shows-neighbour', app.tabs.length === 1 && app.designId === b && kinds() === 'box', [app.tabs.length, kinds()]);
await app.closeTab();
check('close-last-gives-new', app.tabs.length === 1 && app.designId !== b && ed.doc.nodes.length === 0 && ((await onDisk(b)) || { nodes: [] }).nodes.length === 1);

// ---------------------------------------------------------------- 5. deleting a design that is open in another tab
await app.openDesign(a);
await app.openDesign(b);
check('two-again', app.tabs.length === 2);
await app.deleteDesign(a);
check('delete-closes-its-tab', app.tabs.length === 1 && app.designId === b && !(await onDisk(a)));

// ---------------------------------------------------------------- 6. auto-save off: unsaved changes stay with their tab
app.settings.autosave = false;
await app.flushSave(true);
add('cone');
check('dirty-dot', app.dirty && tabEl(b).classList.contains('dirty'));
await app.newDesign();
const d = app.designId;
check('unsaved-kept-in-tab', app._tab(b).stash.dirty && tabEl(b).classList.contains('dirty') && !saveDialog() && (await onDisk(b)).nodes.length === 1);
add('box');
await app.openDesign(b);
check('unsaved-back', app.dirty && kinds() === 'box,cone', kinds());
// closing a tab with unsaved changes asks; Cancel keeps it
let r = await answer(app.closeTab(b), 'Cancel');
check('close-asks', r.asked && r.result === false && app.designId === b && app.tabs.length === 2, r);
r = await answer(app.closeTab(b), 'Save');
check('close-saves', r.asked && r.result === true && app.tabs.length === 1 && app.designId === d && (await onDisk(b)).nodes.length === 2, r);
// a background tab with unsaved changes is shown, then asked about
await app.openDesign(b);
add('roof');
await app.openDesign(d);
r = await answer(app.closeTab(b), 'Don’t save');
check('close-background-asks', r.asked && r.result === true && app.tabs.length === 1 && (await onDisk(b)).nodes.length === 2, r);
// leaving the app asks about every design with unsaved changes
check('still-dirty', app.designId === d && app.dirty);
await app.openDesign(b);
add('pyramid');
{
  const pending = app.confirmLeaveAll();
  await wait(80);
  const first = saveDialog(), firstId = app.designId;
  if (first) [...first.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Save').click();
  await wait(500);
  const second = saveDialog(), secondId = app.designId;
  if (second) [...second.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Save').click();
  const ok = await pending;
  check('leave-all-asks-each', ok === true && !!first && !!second && firstId !== secondId, [ok, !!first, !!second]);
  check('leave-all-saved', (await onDisk(b)).nodes.length === 3 && (await onDisk(d)).nodes.length === 1 && !app.dirty && !app.tabs.some((t) => t.stash && t.stash.dirty));
}
// with auto-save on, the other tabs are saved without a word
await app.openDesign(b);
add('wedge');
await app.openDesign(d);
app.settings.autosave = true;
check('leave-all-quiet', (await app.confirmLeaveAll()) === true && !saveDialog() && (await onDisk(b)).nodes.length === 4);

// ---------------------------------------------------------------- 7. the palette and the keys know the tabs
{
  const labels = lib.palette.paletteCommands(app).map((x) => x.label);
  check('palette-tabs', labels.includes('Next open design') && labels.includes('Close this design\'s tab'), labels.filter((l) => /tab|design/i.test(l)));
  const before = app.designId;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', ctrlKey: true, bubbles: true }));
  await wait(500);
  check('ctrl-tab', app.designId !== before && app.tabs.length === 2);
}
await app.closeOtherTabs();

// ---------------------------------------------------------------- 8. rotate handles lie in the plane they turn in
{
  const { tiltTransform } = lib.gizmo;
  check('tilt-flat', tiltTransform(30, 0, 0, 30) === 'matrix(1, 0, 0, 1, 0, 0)', tiltTransform(30, 0, 0, 30));
  check('tilt-squashed', tiltTransform(30, 0, 0, 18) === 'matrix(1, 0, 0, 0.6, 0, 0)', tiltTransform(30, 0, 0, 18));
  check('tilt-never-a-line', tiltTransform(30, 0, 0, 1) === 'matrix(1, 0, 0, 0.45, 0, 0)', tiltTransform(30, 0, 0, 1));
  check('tilt-turned', tiltTransform(0, 30, -30, 0) === 'matrix(0, 1, -1, 0, 0, 0)', tiltTransform(0, 30, -30, 0));
  const n = add('box');
  ed.select([n.id]);
  app.viewport.home(); await wait(900);
  vp.renderNow();
  const m = (axis) => { const t = document.querySelector('.gz-rot-' + axis + ' .gz-rot-face').style.transform; const v = (t.match(/-?[\d.]+(?:e-?\d+)?/g) || []).map(Number); return { t, det: v.length >= 4 ? v[0] * v[3] - v[1] * v[2] : NaN }; };
  const z0 = m('z'), x0 = m('x'), y0 = m('y');
  out.tilt = [z0.t, x0.t, y0.t];
  check('tilt-home-all', [z0, x0, y0].every((f) => isFinite(f.det) && Math.abs(f.det) >= 0.449 && Math.abs(f.det) < 0.98), out.tilt);
  check('tilt-differ', z0.t !== x0.t && x0.t !== y0.t && z0.t !== y0.t, out.tilt);
  await shot('rotate-handles');
  // straight down: the Z handle is seen face on, the other two edge on
  vp._anim = null; vp.phi = 0.0001; vp.renderNow();
  const z1 = m('z'), x1 = m('x');
  check('tilt-top-view', near(Math.abs(z1.det), 1, 0.02) && near(Math.abs(x1.det), 0.45, 0.02), [z1.t, x1.t, vp.phi]);
  const r = document.querySelector('.gz-rot-z').getBoundingClientRect();
  check('handle-size', near(r.width, 34, 0.5) && near(r.height, 34, 0.5), [r.width, r.height]);
  app.viewport.home();
}

// ---------------------------------------------------------------- 9. the X rotate handle keeps clear of the height arrow
{
  const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
  const mid = (r) => [r.left + r.width / 2, r.top + r.height / 2];
  const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
  ed.doc.nodes = []; ed.selection = new Set(); ed.sync();
  const small = lib.doc.makeShape('box', { ...lib.shapes.defaultParams('box') });
  ed.addNode(small); ed.select([small.id]);
  vp._anim = null;
  let clash = 0, moved = 0, seen = 0;
  for (const radius of [150, 400, 900]) for (const phi of [0.5, 0.9, 1.2, 1.45]) for (let k = 0; k < 16; k++) {
    vp.radius = radius; vp.phi = phi; vp.theta = (k / 16) * 2 * Math.PI; vp.renderNow();
    const x = rect('.gz-rot-x'), lift = rect('.gz-lift'), top = rect('.gz-top');
    if (!x.width || !top.width) continue;
    seen++;
    if (!apart(x, lift) || !apart(x, top)) clash++;
    // seen from the front it would sit on the arrow: there it is found above the arrow instead
    if (Math.abs(mid(x)[0] - mid(top)[0]) < 8 && x.bottom <= lift.top + 0.5) moved++;
  }
  check('rot-x-clear-of-lift', seen > 100 && clash === 0 && moved > 0, [seen, clash, moved]);
  // the Z handle stands further off the corner than the corner square's own reach
  vp.radius = 300; vp.phi = 0.0001; vp.theta = 0; vp.renderNow();
  const z = mid(rect('.gz-rot-z'));
  const corner = [...document.querySelectorAll('.gz-corner:not(.gz-top)')].map((el) => mid(el.getBoundingClientRect())).map((c) => Math.hypot(c[0] - z[0], c[1] - z[1])).sort((a, b) => a - b)[0];
  // (handles sit on whole pixels, so a few pixels either way; it was 42 before)
  check('rot-z-off-corner', corner > 52 && corner < 66, corner);
  await shot('rotate-handles-clear');

  // the two footprint sizes are on the sides nearest the viewer, and never lie over a square
  {
    let n = 0, far = 0, over = 0, sides = new Set();
    const edges = () => [...document.querySelectorAll('.gz-edge')].map((el) => el.getBoundingClientRect()).filter((r) => r.width);
    for (const radius of [110, 150, 220, 300, 400, 550, 700, 900]) for (const phi of [0.3, 0.5, 0.7, 0.9, 1.05, 1.2, 1.33, 1.45]) for (let k = 0; k < 24; k++) {
      // thousands of drawings in one go starve the graphics process of a software renderer: let it catch up
      if (k % 8 === 0) await wait(16);
      vp.radius = radius; vp.phi = phi; vp.theta = ((k + 0.37) / 24) * 2 * Math.PI; vp.renderNow(); vp.renderNow();
      const es = edges();
      if (es.length !== 4) continue;
      for (const key of ['x', 'y']) {
        const l = rect('.gz-label-' + key);
        if (!l.width) continue;
        n++;
        if (es.some((e) => !apart(l, e))) over++;
        // seen from above, the nearer side of the shape is the lower one on the screen: the number is by the
        // square of that side (its own two squares are the two it is nearest to in line with it)
        const c = mid(l), byDist = es.map((e) => ({ e, d: Math.hypot(mid(e)[0] - c[0], mid(e)[1] - c[1]) })).sort((a, b) => a.d - b.d);
        const lowest = Math.max(...es.map((e) => mid(e)[1]));
        if (mid(byDist[0].e)[1] < lowest - 12 && mid(byDist[0].e)[1] < mid(byDist[3].e)[1] - 1 && byDist[0].d > byDist[3].d) far++;
      }
      sides.add(app.gizmo.near.x + '' + app.gizmo.near.y);
    }
    check('size-labels-face-viewer', n > 300 && over === 0 && far === 0 && sides.size === 4, [n, over, far, [...sides]]);
    // from each quarter the number of the X size is on the side of the shape the camera is on
    const camSide = () => { const cam = vp.camera.getWorldPosition(new lib.THREE.Vector3()); const b = app.gizmo.box, lx = rect('.gz-label-x'), ly = rect('.gz-label-y'); return [cam.x > (b.min.x + b.max.x) / 2 ? 1 : 0, cam.y > (b.min.y + b.max.y) / 2 ? 1 : 0, !!lx.width && !!ly.width]; };
    let agree = 0, tried = 0;
    for (let k = 0; k < 16; k++) { vp.radius = 300; vp.phi = 1; vp.theta = ((k + 0.37) / 16) * 2 * Math.PI; vp.renderNow(); vp.renderNow(); const s = camSide(); tried++; if (s[2] && s[0] === app.gizmo.near.x && s[1] === app.gizmo.near.y) agree++; }
    check('size-labels-follow-camera', tried === 16 && agree === 16, [agree, tried]);
    await shot('size-labels-near');
  }
  app.viewport.home(); await wait(900);
}

// ---------------------------------------------------------------- 10. Paste here: the front-left corner goes where the right-click was
{
  ed.select([ed.doc.nodes[0].id]);
  const from = ed.bounds(ed.selectedNodes());
  ed.copy();
  ed.clearSelection();
  ed.paste(false, { x: -41.3, y: 22.4 });
  let b = ed.bounds(ed.selectedNodes());
  check('paste-at-corner', ed.doc.nodes.length === 2 && near(b.min.x, ed.snapValue(-41.3)) && near(b.min.y, ed.snapValue(22.4)) && near(b.min.z, from.min.z) && near(b.max.z, from.max.z), [b.min.x, b.min.y, b.min.z]);
  ed.undo();
  check('paste-at-one-undo', ed.doc.nodes.length === 1);
  // from the right-click menu on the empty workplane
  vp.renderNow();
  const cv = vp.canvas.getBoundingClientRect();
  const e = { clientX: cv.left + cv.width * 0.3, clientY: cv.top + cv.height * 0.72 };
  const spot = ed.planePoint(e);
  check('paste-spot-is-empty', !!spot && !ed.pickNode(e), spot);
  app._contextMenu(e);
  const item = [...document.querySelectorAll('.menu .menu-item')].find((el) => el.querySelector('.menu-label').textContent === 'Paste here');
  check('paste-here-in-menu', !!item && !item.classList.contains('disabled'));
  if (item) item.click();
  b = ed.bounds(ed.selectedNodes());
  check('paste-here', ed.doc.nodes.length === 2 && near(b.min.x, ed.snapValue(spot.x)) && near(b.min.y, ed.snapValue(spot.y)), [b.min.x, b.min.y, spot && spot.x, spot && spot.y]);
  await shot('paste-here');
  // the keyboard and the toolbar still step each copy along from the original
  ed.paste();
  b = ed.bounds(ed.selectedNodes());
  check('paste-key-unchanged', ed.doc.nodes.length === 3 && near(b.min.y, from.min.y) && b.min.x > from.min.x, [b.min.x, b.min.y]);
  // on a shape, the menu keeps the ordinary Paste
  vp.renderNow();
  const t = document.querySelector('.gz-top').getBoundingClientRect(), on = { clientX: t.left + t.width / 2, clientY: t.top + t.height / 2 + 6 };
  app._contextMenu(on);
  const labels = [...document.querySelectorAll('.menu .menu-label')].map((el) => el.textContent);
  check('paste-on-shape-plain', !!ed.pickNode(on) && labels.includes('Paste') && !labels.includes('Paste here'), labels.slice(0, 4));
  document.querySelectorAll('.menu').forEach((m) => m.remove());
}

// ---------------------------------------------------------------- 11. faces in one plane, drag after Duplicate, steady align dots
{
  const V3 = lib.THREE.Vector3, S = lib.doc;
  const box = (x, y, w = 30) => { const n = S.makeShape('box', lib.shapes.defaultParams('box')); n.matrix[0] = n.matrix[5] = w / 20; n.matrix[12] = x; n.matrix[13] = y; return n; }; // (a box is 20 mm before it is sized)
  const reset = async (nodes) => {
    ed.setTool('select'); ed.doc.nodes = []; ed.selection = new Set(); ed.sync();
    nodes.forEach((n, i) => ed.addNode(n, { select: false, commit: i === nodes.length - 1 }));
    ed.clearSelection(); ed.fitView(); await wait(900); vp._anim = null; vp.renderNow();
  };
  const cv = () => vp.canvas.getBoundingClientRect();
  const at = (x, y, z) => { const s = vp.project(new V3(x, y, z).applyMatrix4(ed.frame), {}), r = cv(); return { clientX: r.left + s.x, clientY: r.top + s.y }; };
  const ptr = (type, p, extra = {}) => vp.canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, pointerType: 'mouse', ...p, ...extra }));

  // two boxes of one height that overlap: where their tops share a plane, one of them is on top
  const g = box(0, 0), y = box(15, 10);
  g.color = '#26a69a'; y.color = '#fdd835';
  await reset([g, y]);
  const gb = ed.bounds([g]), yb = ed.bounds([y]);
  const spots = [];
  for (const fx of [0.2, 0.5, 0.8]) for (const fy of [0.2, 0.5, 0.8]) spots.push(at(yb.min.x + (gb.max.x - yb.min.x) * fx, yb.min.y + (gb.max.y - yb.min.y) * fy, gb.max.z));
  const picked = () => spots.map((p) => { const hit = ed.pickNode(p); return hit ? hit.node.id : null; });
  const all = (id) => picked().every((p) => p === id);
  const units = (n) => { const m = ed.meshes.get(n.id).userData.solidMaterial; return m.polygonOffset ? m.polygonOffsetUnits : 0; };
  check('coplanar-later-on-top', all(y.id) && units(g) > units(y), [picked(), units(g), units(y)]);
  await shot('coplanar');
  ed.select([g.id]);
  check('coplanar-selected-on-top', all(g.id) && units(g) === 0 && units(y) > 0, [picked(), units(g), units(y)]);
  ed.select([y.id]);
  check('coplanar-other-selected', all(y.id) && units(y) === 0 && units(g) > 0, [picked(), units(g), units(y)]);
  ed.clearSelection();

  // Duplicate, then drag with the mouse: the copies lie exactly on the originals, and it is the copies that move
  ed.select([g.id, y.id]);
  ed.duplicate();
  const copies = ed.selectedNodes();
  const from = copies.map((n) => ed.bounds([n]).min.clone());
  const grab = at(gb.min.x + 4, gb.min.y + 4, gb.max.z);
  check('dup-pick-is-the-copy', copies.length === 2 && copies.some((n) => n.id === ed.pickNode(grab)?.node.id) && all(copies[1].id), [ed.pickNode(grab)?.node.id, copies.map((n) => n.id)]);
  ptr('pointerdown', grab);
  ptr('pointermove', { clientX: grab.clientX + 30, clientY: grab.clientY + 8 });
  ptr('pointermove', { clientX: grab.clientX + 90, clientY: grab.clientY + 24 });
  ptr('pointerup', { clientX: grab.clientX + 90, clientY: grab.clientY + 24 });
  const to = copies.map((n) => ed.bounds([n]).min.clone());
  const d0 = to[0].clone().sub(from[0]), d1 = to[1].clone().sub(from[1]);
  const still = near(ed.bounds([g]).min.x, gb.min.x) && near(ed.bounds([y]).min.x, yb.min.x) && near(ed.bounds([g]).min.y, gb.min.y);
  check('dup-drag-moves-all-copies', still && d0.length() > 5 && d0.distanceTo(d1) < 1e-6 && ed.selection.size === 2 && copies.every((n) => ed.selection.has(n.id)), [still, d0.toArray(), d1.toArray(), [...ed.selection]]);
  ed.duplicate(); // and the next press repeats that step
  const again = ed.selectedNodes().map((n) => ed.bounds([n]).min.clone());
  check('dup-drag-then-repeat', ed.doc.nodes.length === 6 && again[0].clone().sub(to[0]).distanceTo(d0) < 1e-6 && again[1].clone().sub(to[1]).distanceTo(d1) < 1e-6, [ed.doc.nodes.length, again[0].toArray()]);

  // Align: resting on a dot shows the result, and the dots stay put meanwhile (they used to follow the
  // shapes, slide from under the pointer and make the shapes jump to and fro)
  const p = box(-40, 0, 10), q = box(20, 30, 16);
  await reset([p, q]);
  ed.select([p.id, q.id]); ed.setTool('align'); vp.renderNow();
  const dots = () => [...document.querySelectorAll('.gz-align')];
  const dot = (title) => dots().find((el) => el.title === title);
  const places = () => dots().map((el) => el.style.transform).join('|');
  const over = (el, type) => el.dispatchEvent(new PointerEvent(type, { bubbles: type === 'pointerdown', pointerId: 1, pointerType: 'mouse' }));
  const pb = ed.bounds([p]), qb = ed.bounds([q]);
  // with a shape to align to, the dots go round that shape
  const free = places();
  ed.alignAnchor = p.id; ed.refreshOutlines(); ed.emit('selection'); vp.renderNow();
  const maxX = dot('Align maximum (X)'), minX = dot('Align minimum (X)');
  const o = vp.unitsPerPixel(ed.bounds([p, q]).getCenter(new V3()).applyMatrix4(ed.frame)) * 30;
  const want = at(pb.max.x, pb.min.y - o * 1.7, pb.min.z), r = maxX.getBoundingClientRect();
  check('align-dots-round-anchor', places() !== free && Math.hypot(r.left + r.width / 2 - want.clientX, r.top + r.height / 2 - want.clientY) < 2, [r.left + r.width / 2, want.clientX, r.top + r.height / 2, want.clientY]);
  const held = places();
  over(maxX, 'pointerenter'); vp.renderNow(); vp.renderNow();
  check('align-preview-shown', near(ed.bounds([q]).max.x, pb.max.x) && near(ed.bounds([p]).max.x, pb.max.x), [ed.bounds([q]).max.x, pb.max.x]);
  check('align-dots-steady-in-preview', places() === held, [places(), held]);
  over(maxX, 'pointerleave'); vp.renderNow();
  check('align-preview-undone', near(ed.bounds([q]).max.x, qb.max.x) && places() === held, ed.bounds([q]).max.x);
  // the tool ending while a dot is tried puts the shapes back
  over(maxX, 'pointerenter');
  ed.setTool('select');
  check('align-preview-ends-with-tool', near(ed.bounds([q]).max.x, qb.max.x) && !app.gizmo.alignPreview, ed.bounds([q]).max.x);
  // a dot that has been used is light grey: there is nothing left for it to do
  ed.select([p.id, q.id]); ed.setTool('align'); ed.alignAnchor = p.id; ed.refreshOutlines(); ed.emit('selection'); vp.renderNow();
  check('align-dots-start-dark', !maxX.classList.contains('gz-align-done') && !minX.classList.contains('gz-align-done'));
  over(maxX, 'pointerenter'); over(maxX, 'pointerdown'); vp.renderNow();
  const grey = getComputedStyle(maxX).backgroundColor, dark = getComputedStyle(minX).backgroundColor;
  check('align-used-dot-grey', near(ed.bounds([q]).max.x, pb.max.x) && near(ed.bounds([p]).max.x, pb.max.x) && maxX.classList.contains('gz-align-done') && !minX.classList.contains('gz-align-done') && grey !== dark, [grey, dark]);
  await shot('align-dots');
  ed.undo(); vp.renderNow();
  const P = () => ed.node(p.id), Q = () => ed.node(q.id); // (Undo puts new copies of the shapes in the design)
  check('align-one-undo', near(ed.bounds([Q()]).max.x, qb.max.x) && near(ed.bounds([P()]).max.x, pb.max.x), ed.bounds([Q()]).max.x);
  // without a shape to align to, the dots go round everything selected, and keep just as still
  ed.select([p.id, q.id]); ed.setTool('select'); ed.setTool('align'); vp.renderNow();
  const loose = places();
  check('align-dots-round-selection', loose === free && !app.gizmo.alignBox, [loose, free]);
  for (const el of dots()) { over(el, 'pointerenter'); vp.renderNow(); if (places() !== loose) check('align-dots-steady-no-anchor', false, el.title); over(el, 'pointerleave'); vp.renderNow(); }
  check('align-all-previews-undone', near(ed.bounds([Q()]).max.x, qb.max.x) && near(ed.bounds([P()]).min.y, pb.min.y) && near(ed.bounds([Q()]).min.z, qb.min.z));
  ed.setTool('select');
}

return { out, fails };
