// The graphics context is taken away and given back (src/renderer/view/glcontext.js), as iPadOS does to an app
// that sat in the background:   node tools/run.js --smoke=tools/smoke-glcontext.js
const app = window.dabble, ed = app.editor, vp = app.viewport;
const lib = window.dabbleLib;
const { THREE } = lib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const out = {}; const fails = [];
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const heard = (el, type, ms = 3000) => new Promise((resolve) => { el.addEventListener(type, () => resolve(true), { once: true }); setTimeout(() => resolve(false), ms); });
const uncaught = [];
window.addEventListener('error', (e) => uncaught.push(String(e.message)));
// a small copy of a picture, to compare two of them and to see that something is drawn
const small = async (source) => {
  let from = source;
  if (typeof source === 'string') { from = new Image(); from.src = source; await from.decode(); }
  const c = document.createElement('canvas'); c.width = 64; c.height = 48;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(from, 0, 0, 64, 48);
  return ctx.getImageData(0, 0, 64, 48).data;
};
const differ = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d / a.length; };
const colours = (d) => { const seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2] + ',' + d[i + 3]); return seen.size; };
const opaque = (d) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; };

document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);
ed.selectAll(); ed.deleteSelection();
add('box', -20, 0); add('cone', 25, 10);
ed.clearSelection(); vp.home(); await wait(700);

// ---------------------------------------------------------------- 1. the 3D design view
{
  const gl = vp.renderer.getContext(), ext = gl.getExtension('WEBGL_lose_context');
  let draws = 0; vp.onRender(() => draws++);
  check('view-draws', vp.renderNow() === true);
  const before = await small(vp.screenshot());
  check('view-shows-the-shapes', colours(before) > 6, colours(before));
  const thumb = vp.snapshot(240, 180);
  check('view-gives-a-picture', /^data:image\/jpeg/.test(thumb));
  const designs = async () => (await lib.platform.listDesigns()).find((m) => m.id === app.designId) || {};
  check('saved-with-a-picture', (await app.flushSave(true)) !== false && /^data:image\/jpeg/.test((await designs()).thumb || ''));
  const picture = (await designs()).thumb;

  const lost = heard(vp.canvas, 'webglcontextlost');
  ext.loseContext();
  // the moment before three.js hears of it: something new to draw makes it build a shader on the dead context
  const fresh = new THREE.Mesh(new THREE.TorusKnotGeometry(8, 2), new THREE.MeshNormalMaterial());
  vp.helpers.add(fresh);
  const at = draws;
  let threw = '';
  try { vp.requestRender(); vp._tick(); } catch (err) { threw = String(err && err.message); } // one turn of the drawing loop
  check('drawing-loop-is-safe-without-a-context', !threw && draws === at, [threw, at, draws]);
  check('drawing-loop-draws-later', vp._needsRender === true);
  threw = '';
  try { check('no-drawing-without-a-context', vp.renderNow() === false); } catch (err) { threw = String(err && err.message); }
  check('drawing-without-a-context-is-safe', !threw, threw);
  let shot = 'x', snap = 'x';
  try { shot = vp.screenshot(); snap = vp.snapshot(240, 180); } catch (err) { threw = String(err && err.message); }
  check('no-picture-without-a-context', shot === '' && snap === '', [shot.length, snap.length, threw]);
  check('context-loss-is-announced', await lost);
  vp.requestRender(); vp._tick(); await wait(120);
  check('nothing-drawn-while-away', draws === at, [at, draws]);
  check('no-error-while-away', uncaught.length === 0, uncaught);

  // a design saved now keeps the picture it had
  ed.addNode(nodeFromCatalog(CATALOG.find((c) => c.id === 'sphere')));
  const saved = await app.flushSave(true);
  const meta = await designs();
  check('saves-without-a-context', saved !== false && meta.shapes === 3, [saved, meta.shapes]);
  check('saved-design-keeps-its-picture', meta.thumb === picture, (meta.thumb || '').length);
  ed.undo();

  vp._needsRender = false;
  const back = heard(vp.canvas, 'webglcontextrestored');
  ext.restoreContext();
  check('context-comes-back', await back);
  check('view-asks-to-be-drawn-again', vp._needsRender === true);
  vp._tick();
  check('view-draws-itself-again', draws > at, [at, draws]);
  vp.helpers.remove(fresh); fresh.geometry.dispose(); fresh.material.dispose();
  check('view-draws-after', vp.renderNow() === true);
  const after = await small(vp.screenshot());
  out.viewDiffers = +differ(before, after).toFixed(2);
  check('view-looks-the-same-after', colours(after) > 6 && differ(before, after) < 2, [colours(after), out.viewDiffers]);
  check('no-error-after', uncaught.length === 0, uncaught);

  // the loss shows in the middle of a drawing: the call that meets it fails, and three.js has not heard yet
  const draw = vp.renderer.render;
  const gone = heard(vp.canvas, 'webglcontextlost');
  vp.renderer.render = () => { ext.loseContext(); throw new TypeError('Argument 1 (\'shader\') to WebGL2RenderingContext.shaderSource must be an instance of WebGLShader'); };
  let failed = '', drawn = null;
  vp._needsRender = false;
  try { drawn = vp.renderNow(); } catch (err) { failed = String(err && err.message); }
  vp.renderer.render = draw;
  check('a-context-lost-while-drawing-is-safe', drawn === false && !failed && vp._needsRender === true, [drawn, failed, vp._needsRender]);
  await gone; await wait(60); // (giving it back is allowed once the announcement has been heard out)
  const again = heard(vp.canvas, 'webglcontextrestored');
  ext.restoreContext();
  check('context-comes-back-again', await again);
  vp._tick();
  const third = await small(vp.screenshot());
  check('view-looks-the-same-again', differ(before, third) < 2, +differ(before, third).toFixed(2));
  // a mistake that has nothing to do with the context is not hidden
  vp.renderer.render = () => { throw new Error('not about the context'); };
  failed = '';
  try { vp.renderNow(); } catch (err) { failed = String(err && err.message); }
  vp.renderer.render = draw;
  check('other-mistakes-still-show', failed === 'not about the context', failed);
  check('view-draws-at-the-end', vp.renderNow() === true);
}

// ---------------------------------------------------------------- 2. the pictures of the shapes
{
  const { thumbnail, thumbContext } = lib.thumbs;
  const node = (id) => () => nodeFromCatalog(CATALOG.find((c) => c.id === id));
  const first = await thumbnail('glcheck-before', node('cylinder'));
  check('thumb-before', opaque(await small(first)) > 300);
  const gl = thumbContext(), ext = gl.getExtension('WEBGL_lose_context');
  const lost = heard(gl.canvas, 'webglcontextlost');
  ext.loseContext();
  let done = 0;
  const asked = [thumbnail('glcheck-a', node('cone')), thumbnail('glcheck-b', node('torus'))];
  asked.forEach((p) => p.then(() => done++));
  await wait(300);
  check('thumb-loss-is-announced', await lost);
  check('thumbs-wait-for-the-context', done === 0, done);
  const kept = await thumbnail('glcheck-before', node('cylinder'));
  check('finished-thumbs-stay', kept === first);
  ext.restoreContext();
  const urls = await Promise.race([Promise.all(asked), wait(4000).then(() => null)]);
  check('thumbs-come-after', !!urls);
  if (urls) {
    const filled = [];
    for (const url of urls) filled.push(/^data:image\/png/.test(url) ? opaque(await small(url)) : -1);
    check('thumbs-are-pictures', filled.every((n) => n > 300), filled);
  }
  // the next one is made straight away
  const next = await Promise.race([thumbnail('glcheck-c', node('pyramid')), wait(4000).then(() => null)]);
  check('thumbs-carry-on', !!next && opaque(await small(next)) > 300);
  // a picture that cannot be read back (the context stumbled without saying so) is made again, not kept
  const read = gl.canvas.toDataURL;
  let empties = 0;
  gl.canvas.toDataURL = function (...args) { if (empties++ < 2) return 'data:,'; return read.apply(this, args); };
  const retried = await Promise.race([thumbnail('glcheck-d', node('heart')), wait(6000).then(() => null)]);
  gl.canvas.toDataURL = read;
  check('an-empty-thumb-is-made-again', empties >= 3 && !!retried && /^data:image\/png/.test(retried) && opaque(await small(retried)) > 300, [empties, retried && retried.slice(0, 20)]);
  ['glcheck-before', 'glcheck-a', 'glcheck-b', 'glcheck-c', 'glcheck-d'].forEach(lib.thumbs.dropThumbnail);
  check('no-error-in-thumbs', uncaught.length === 0, uncaught);
}

// ---------------------------------------------------------------- 3. the 3D view of a CNC job
{
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:240px;z-index:-1';
  document.body.appendChild(host);
  const frames = window.requestAnimationFrame;
  window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16);
  const view = new lib.PathView3D(host, {});
  let draws = 0;
  const draw = view.renderer.render;
  view.renderer.render = function (...args) { draws++; return draw.apply(this, args); };
  view.render(); await wait(150);
  check('job-view-draws', draws > 0, draws);
  const gl = view.renderer.getContext(), ext = gl.getExtension('WEBGL_lose_context');
  const lost = heard(view.canvas, 'webglcontextlost');
  ext.loseContext();
  view.scene.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshNormalMaterial()));
  const at = draws;
  view.render(); await wait(150);
  check('job-view-loss-is-announced', await lost);
  view.render(); await wait(150);
  check('job-view-waits', draws === at, [at, draws]);
  const back = heard(view.canvas, 'webglcontextrestored');
  ext.restoreContext();
  check('job-view-context-comes-back', await back);
  await wait(300);
  check('job-view-draws-itself-again', draws > at, [at, draws]);
  check('no-error-in-job-view', uncaught.length === 0, uncaught);
  view.renderer.dispose(); host.remove();
  window.requestAnimationFrame = frames;
}

ed.selectAll(); ed.deleteSelection();
out.fails = fails;
return out;
