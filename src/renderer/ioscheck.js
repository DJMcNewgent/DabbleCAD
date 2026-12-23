// The iPad app's own check (tools/ios-check.js).
//
// A simulator build started with "-dabbleCheck <name>" sets window.dabbleCheck. The page then
// tests the parts that only exist on an iPad (the native file plugin, the safe areas, the 3D
// view and the WebAssembly modeller in Safari's engine) and writes what it found where the
// build can read it. With the name "shots" it also sets up a few scenes and waits while the
// build takes a picture of each. On a real iPad nothing sets the flag and this file is never
// loaded.

const cap = window.Capacitor;
const plugin = (method, options = {}) => cap.nativePromise('DabbleNative', method, options);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));

export async function run(app, mode) {
  const out = { mode, fails: [], info: {} };
  const check = (name, ok, info) => { if (!ok) out.fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
  const step = async (name, fn) => {
    // (Safari's stack does not hold the message, so both are written)
    try { await fn(); } catch (err) { out.fails.push(name + ' threw: ' + (err && err.message ? err.message + '\n' : '') + (err && err.stack ? err.stack : err)); }
  };
  // start from a clean screen: the welcome guide is open on a first start
  for (let i = 0; i < 4 && document.querySelector('.modal-backdrop'); i++) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    await wait(50);
  }
  await step('page', () => page(app, out, check));
  await step('files', () => files(out, check));
  await step('designs', () => designs(check));
  await step('modelling', () => modelling(app, out, check));
  await step('graphics', () => graphics(app, out, check));
  await step('pencil', () => pencil(app, check));
  if (mode === 'shots') await step('shots', () => shots(app, out));
  await plugin('writeText', { path: 'check/result.json', text: JSON.stringify(out, null, 1) });
}

async function page(app, out, check) {
  const root = document.documentElement, body = getComputedStyle(document.body);
  out.info.agent = navigator.userAgent;
  out.info.screen = [innerWidth, innerHeight, devicePixelRatio];
  out.info.safe = [body.paddingTop, body.paddingRight, body.paddingBottom, body.paddingLeft];
  // what the app measures itself and what Safari reports should agree on a full screen
  let measured = null;
  try { measured = (await plugin('insets')).top; } catch (err) { measured = String(err && err.message); }
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top)';
  document.body.appendChild(probe);
  out.info.top = { measured, reported: probe.getBoundingClientRect().height, used: body.paddingTop };
  probe.remove();
  check('top-is-measured', Number.isFinite(measured) && measured >= 20 && parseFloat(body.paddingTop) >= measured, out.info.top);
  check('is-the-ipad-app', cap.getPlatform() === 'ios' && root.classList.contains('ios') && app.settings.platform === 'ios', [cap.getPlatform(), app.settings.platform]);
  check('clear-of-the-status-bar', parseFloat(body.paddingTop) >= 20, body.paddingTop);
  check('page-does-not-zoom', /user-scalable=no/.test(document.querySelector('meta[name=viewport]').content));
  check('text-is-not-selectable', body.webkitUserSelect === 'none', body.webkitUserSelect);
  check('fills-the-screen', document.getElementById('app').getBoundingClientRect().height > innerHeight * 0.9 && document.documentElement.scrollHeight <= innerHeight + 1, [document.documentElement.scrollHeight, innerHeight]);
  const vp = app.viewport, gl = vp.renderer.getContext();
  for (let i = 0; i < 40 && gl.isContextLost(); i++) await wait(250); // a context that stumbled at the start is given back
  out.info.gl = [gl.getParameter(gl.VERSION), vp.canvas.width, vp.canvas.height];
  check('3d-view-is-webgl2', typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext && !gl.isContextLost());
  check('3d-view-has-a-size', vp.canvas.width > 500 && vp.canvas.height > 300, [vp.canvas.width, vp.canvas.height]);
  let bars = true;
  try { await cap.nativePromise('SystemBars', 'setStyle', { style: root.dataset.theme === 'light' ? 'LIGHT' : 'DARK' }); } catch { bars = false; }
  check('status-bar-style-is-set', bars);
}

async function files(out, check) {
  const text = 'Größe ✓ 設計 ' + 'x'.repeat(300000);
  await plugin('writeText', { path: 'check/a.txt', text });
  check('file-comes-back-the-same', (await plugin('readText', { path: 'check/a.txt' })).text === text);
  await plugin('writeText', { path: 'check/a.txt', text: 'second' });
  check('file-is-replaced', (await plugin('readText', { path: 'check/a.txt' })).text === 'second');
  await plugin('remove', { path: 'check/a.txt' });
  check('file-is-removed', (await plugin('readText', { path: 'check/a.txt' })).text === null);
  let left = false;
  try { await plugin('writeText', { path: '../outside.txt', text: 'x' }); left = true; } catch { /* refused, as it should be */ }
  try { await plugin('readText', { path: 'designs/../../outside.txt' }); left = true; } catch { /* refused */ }
  check('cannot-leave-its-folder', !left);
  // an export is handed over in pieces; the save screen itself needs a person
  let staged = true;
  try {
    await plugin('stageFile', { data: btoa('abc'), first: true });
    await plugin('stageFile', { data: btoa('def'), first: false });
    await plugin('stageFile', { data: '', first: true });
  } catch (err) { staged = false; out.info.stage = String(err && err.message); }
  check('export-is-staged', staged, out.info.stage);
  let bad = false;
  try { await plugin('openUrl', { url: 'file:///etc/passwd' }); bad = true; } catch { /* refused */ }
  check('only-web-links-open', !bad);
}

async function designs(check) {
  const { platform } = window.dabbleLib;
  const id = 'check-' + Date.now(), json = JSON.stringify({ check: true, text: 'ß'.repeat(1000) });
  check('design-is-saved', await platform.saveDesign(id, json, { name: 'Check', modified: Date.now() }));
  check('design-is-listed', (await platform.listDesigns()).some((m) => m.id === id && m.name === 'Check'));
  check('design-is-loaded', (await platform.loadDesign(id)) === json);
  await platform.patchDesignMeta(id, { name: 'Renamed' });
  check('design-is-renamed', (await platform.listDesigns()).some((m) => m.id === id && m.name === 'Renamed'));
  await platform.deleteDesign(id);
  check('design-is-deleted', !(await platform.listDesigns()).some((m) => m.id === id) && (await platform.loadDesign(id)) == null);
}

const adder = (app) => {
  const { CATALOG, nodeFromCatalog } = window.dabbleLib.shapes, ed = app.editor;
  return (id, x, y) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
};

async function modelling(app, out, check) {
  const ed = app.editor, lib = window.dabbleLib, add = adder(app);
  // a box with a round hole through it: the modeller is WebAssembly
  const box = add('box', 0, 0), hole = add('cylinder-hole', 0, 0);
  ed.select([hole.id]); ed.setSize('x', 10); ed.setSize('y', 10); ed.setPosition('x', -5); ed.setPosition('y', -5); ed.setPosition('z', -1); ed.setSize('z', 22);
  ed.select([box.id, hole.id]);
  await ed.group('union');
  const volume = ed.measureNodes(ed.selectedNodes()).volume;
  out.info.volume = Math.round(volume);
  check('hole-is-cut', Math.abs(volume - (8000 - 1566)) < 15, volume);
  const text = add('text', -60, 60);
  check('text-has-a-shape', lib.geometry.getGeometry(text).attributes.position.count > 200);
  out.info.exports = {};
  for (const kind of ['stl', '3mf', 'svg']) {
    const made = await lib.io.exportModel(ed, kind, {});
    out.info.exports[kind] = made.data.length || made.data.byteLength;
    check('export-' + kind, out.info.exports[kind] > 200, out.info.exports[kind]);
  }
  const stl = await lib.io.exportModel(ed, 'stl', {});
  const back = await lib.io.importFiles([{ name: 'part.stl', data: stl.data.buffer }], { fitTo: 200 });
  check('stl-opens-again', back.nodes.length === 1, back.messages);
  // the picture on screen is not empty: read a few points of the 3D view back
  ed.selectAll(); app.viewport.home(); await wait(900); app.viewport.renderNow();
  const gl = app.viewport.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4), seen = new Set();
  for (let i = 1; i < 12; i++) for (let j = 1; j < 8; j++) { gl.readPixels(Math.floor(w * i / 12), Math.floor(h * j / 8), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); seen.add(px[0] + ',' + px[1] + ',' + px[2]); }
  out.info.colours = seen.size;
  check('3d-view-draws', seen.size > 3, seen.size);
  ed.selectAll(); ed.deleteSelection();
}

// The graphics context is taken away and given back, as iPadOS does to an app that sat in the background.
// The 3D view and the pictures of the shapes carry on (src/renderer/view/glcontext.js).
async function graphics(app, out, check) {
  const lib = window.dabbleLib, ed = app.editor, vp = app.viewport, { THREE } = lib;
  const { CATALOG, nodeFromCatalog } = lib.shapes;
  const heard = (el, type) => new Promise((resolve) => { el.addEventListener(type, () => resolve(true), { once: true }); setTimeout(() => resolve(false), 5000); });
  const errors = [];
  const note = (e) => errors.push(String(e.message));
  window.addEventListener('error', note);
  ed.addNode(nodeFromCatalog(CATALOG.find((c) => c.id === 'box')));
  ed.clearSelection(); vp.home(); await wait(900);
  const gl = vp.renderer.getContext(), ext = gl.getExtension('WEBGL_lose_context');
  check('context-can-be-taken', !!ext);
  if (ext) {
    const lost = heard(vp.canvas, 'webglcontextlost');
    ext.loseContext();
    out.info.lost = [gl.isContextLost(), String(gl.createShader(gl.VERTEX_SHADER))];
    // something new to draw in the moment before three.js hears of the loss: it would build a shader on the dead context
    const fresh = new THREE.Mesh(new THREE.TorusKnotGeometry(8, 2), new THREE.MeshNormalMaterial());
    vp.scene.add(fresh);
    let threw = '';
    try { vp.requestRender(); vp._tick(); check('view-waits-without-a-context', vp.renderNow() === false && vp.snapshot() === ''); } catch (err) { threw = String(err && err.message); }
    check('drawing-without-a-context-is-safe', !threw, threw);
    check('loss-is-announced', await lost);
    await wait(100);
    vp._needsRender = false; // nothing asks for a drawing: the view has to do that itself
    const back = heard(vp.canvas, 'webglcontextrestored');
    ext.restoreContext();
    check('context-comes-back', await back);
    check('view-asks-to-be-drawn-again', vp._needsRender === true);
    await frame(); await frame();
    vp.scene.remove(fresh); fresh.geometry.dispose(); fresh.material.dispose();
    check('view-draws-again', vp.renderNow() === true);
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4), seen = new Set();
    for (let i = 1; i < 12; i++) for (let j = 1; j < 8; j++) { gl.readPixels(Math.floor(w * i / 12), Math.floor(h * j / 8), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); seen.add(px[0] + ',' + px[1] + ',' + px[2]); }
    check('view-shows-the-shape-again', seen.size > 3, seen.size);
  }
  const { thumbnail, thumbContext, dropThumbnail } = lib.thumbs;
  const tgl = thumbContext(), text = tgl.getExtension('WEBGL_lose_context');
  if (text) {
    const lost = heard(tgl.canvas, 'webglcontextlost');
    text.loseContext();
    const asked = thumbnail('check-thumb', () => nodeFromCatalog(CATALOG.find((c) => c.id === 'cone')));
    check('shape-picture-loss-is-announced', await lost);
    await wait(100);
    text.restoreContext();
    const url = await Promise.race([asked, wait(6000).then(() => null)]);
    check('shape-picture-comes-after', !!url && /^data:image\/png/.test(url) && url.length > 1000, url && url.length);
    dropThumbnail('check-thumb');
  }
  window.removeEventListener('error', note);
  check('no-errors-around-the-loss', errors.length === 0, errors);
  ed.selectAll(); ed.deleteSelection();
}

async function pencil(app, check) {
  const ed = app.editor, add = adder(app);
  const before = ed.doc.nodes.length;
  add('box', 0, 0);
  check('shape-added', ed.doc.nodes.length === before + 1);
  // what the app does when the side of the pencil is tapped twice (the tap itself needs a pencil)
  window.dispatchEvent(Object.assign(new Event('dabblePencil'), { kind: 'tap' }));
  await wait(50);
  check('double-tap-undoes', ed.doc.nodes.length === before, ed.doc.nodes.length);
}

/** Ask the build to take a picture of the screen, and wait until it has. */
async function shot(name) {
  for (let i = 0; i < 3; i++) await frame();
  await wait(700);
  await plugin('writeText', { path: 'check/shot.json', text: JSON.stringify({ name }) });
  // (taking a picture of the simulator can take more than half a minute on a shared runner)
  for (let i = 0; i < 800; i++) {
    await wait(150);
    // (a read at the moment the build removes the file fails: "couldn't be opened". Ask again.)
    let text;
    try { text = (await plugin('readText', { path: 'check/shot.json' })).text; } catch { continue; }
    if (text === null) return;
  }
  throw new Error('No picture was taken of ' + name);
}

async function shots(app, out) {
  const ed = app.editor, add = adder(app);
  // (the simulator stands upright, and iPadOS does not let an app turn it)
  // a small house: walls with a door cut out, a roof and a chimney
  const walls = add('box', 0, 0);
  ed.select([walls.id]); ed.setSize('x', 60); ed.setSize('y', 40); ed.setSize('z', 30);
  ed.setPosition('x', -30); ed.setPosition('y', -20);
  const door = add('box-hole', 0, 0);
  ed.select([door.id]); ed.setSize('x', 12); ed.setSize('y', 10); ed.setSize('z', 20);
  ed.setPosition('x', -6); ed.setPosition('y', -25); ed.setPosition('z', 0);
  ed.select([walls.id, door.id]);
  await ed.group('union');
  const roof = add('roof', 0, 0);
  ed.select([roof.id]); ed.setSize('x', 66); ed.setSize('y', 46); ed.setSize('z', 18);
  ed.setPosition('x', -33); ed.setPosition('y', -23); ed.setPosition('z', 30);
  ed.select([roof.id]);
  app.viewport.home(); await wait(900); app.viewport.renderNow();
  out.info.shots = [];
  // (wait until the design has been saved, so the top bar does not say Saving… in the picture)
  const take = async (name) => { await wait(2500); await shot(name); out.info.shots.push(name); };
  await take('01-3d-design');

  const L = window.dabbleLib.laser;
  const tab = async (mode) => { app.setViewMode(mode); await wait(600); };
  const around = (b, by) => ({ x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by });

  // the laser workspace: a key tag that is cut out, with a name engraved on it
  await tab('laser');
  {
    const ws = app.laser;
    const tag = L.model.makeRect(0, 60, 60, 150, 64, 14), eye = L.model.makeEllipse(0, 72, 84, 16, 16);
    const name = L.model.makeText(1, 100, 76, 'Dabble', 'Sans Bold', 30);
    ws.add([tag, eye, name]);
    Object.assign(L.model.layerOf(ws.doc, 1), { mode: 'fill' });
    ws.select([name.id]);
    ws.zoomTo(around(L.model.boundsOf([tag]), 40));
    ws.refresh();
    await take('02-laser');
  }

  // Visual CNC: a plate with a pocket and a hole, drawn on the left and carved on the right
  await tab('vcnc');
  {
    const ws = app.vcnc;
    const plate = L.model.makeRect(0, 40, 40, 160, 100, 12), pocket = L.model.makeRect(0, 60, 60, 70, 60, 8), hole = L.model.makeEllipse(0, 150, 70, 30, 30);
    ws.add([plate, pocket, hole]);
    await wait(100);
    ws.select([plate.id]); ws.setCut({ mode: 'outside', depth: ws.job.t });
    ws.select([hole.id]); ws.setCut({ mode: 'inside', depth: ws.job.t });
    ws.select([pocket.id]); ws.setCut({ depth: 6 });
    ws._compute();
    // (the 3D view carves the job as soon as it changes: wait until it has)
    await wait(400);
    for (let i = 0; i < 200; i++) { const pv = ws.preview; if (pv && pv.sim && pv.events && pv.sim.done >= pv.events.length) break; await wait(50); }
    await take('03-visual-cnc');
  }
  await tab('design');
}
