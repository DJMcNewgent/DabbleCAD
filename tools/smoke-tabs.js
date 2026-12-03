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

return { out, fails };
