// The Bent Pipe shape, and length settings in the Shape panel that stay true after a resize.
//   node tools/run.js --smoke=tools/smoke-pipe.js [--shots=<folder>]
const app = window.dabble, ed = app.editor, vp = app.viewport;
const lib = window.dabbleLib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const r2 = (v) => +v.toFixed(2);
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const reset = () => { ed.selectAll(); ed.deleteSelection(); };
const shot = async (name) => { if (window.__shotDir) { vp.renderNow(); await wait(500); await window.dabbleNative.smokeShot(window.__shotDir + '/' + name + '.png'); } };
const sizeOf = (n) => { const b = ed.bounds([ed.node(n.id)]); return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map(r2); };
const solidInfo = (n) => lib.solid.inspectSolid(lib.geometry.getGeometry(ed.node(n.id)).toNonIndexed());
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);
reset();

// ---------------------------------------------------------------- 1. the pipe as it arrives
{
  const n = add('gen-bentpipe'); ed.select([n.id]);
  const info = solidInfo(n);
  // 20 mm pipe, 2 mm wall, 25 mm bend through 90 degrees, 20 mm straight at each end
  const len = 20 + 20 + 25 * Math.PI / 2, want = Math.PI * (100 - 64) * len;
  out.pipe = { size: sizeOf(n), volume: Math.round(info.volume), want: Math.round(want), parts: info.parts };
  check('pipe-closed', info.closed && info.parts === 1, info);
  check('pipe-volume', Math.abs(info.volume - want) / want < 0.015, out.pipe);
  check('pipe-size', near(sizeOf(n)[0], 55, 0.05) && near(sizeOf(n)[1], 55, 0.05) && near(sizeOf(n)[2], 20, 0.05), sizeOf(n));
  check('pipe-on-plate', near(ed.bounds([ed.node(n.id)]).min.z, 0, 0.01));
  await shot('pipe-default');

  // a solid rod
  ed.setParam('wall', 0);
  const rod = solidInfo(n), wantRod = Math.PI * 100 * len;
  check('rod', rod.closed && rod.parts === 1 && Math.abs(rod.volume - wantRod) / wantRod < 0.015, [Math.round(rod.volume), Math.round(wantRod)]);
  // a wall thicker than the pipe is a rod too, not a broken shape
  ed.setParam('wall', 50);
  check('rod-thick-wall', near(solidInfo(n).volume, rod.volume, 1) && solidInfo(n).closed);
  ed.setParam('wall', 2);

  // straight, and a U
  ed.setParam('angle', 0);
  check('pipe-straight', solidInfo(n).closed && near(sizeOf(n)[0], 20, 0.05) && near(sizeOf(n)[1], 40, 0.05), sizeOf(n));
  ed.setParam('angle', 180);
  check('pipe-u', solidInfo(n).closed && solidInfo(n).parts === 1 && near(sizeOf(n)[0], 70, 0.05) && near(sizeOf(n)[1], 55, 0.05), sizeOf(n));
  await shot('pipe-u');
  // a bend tighter than the pipe allows is held at the tightest that works
  ed.setParam('angle', 90); ed.setParam('radius', 1);
  const tight = solidInfo(n);
  check('pipe-tight', tight.closed && tight.parts === 1 && tight.volume > 1000, tight);
  // nothing but the bend, and nothing at all
  ed.setParam('radius', 25); ed.setParam('start', 0); ed.setParam('end', 0);
  check('pipe-bend-only', solidInfo(n).closed && near(sizeOf(n)[0], 35, 0.05) && near(sizeOf(n)[1], 35, 0.05), sizeOf(n));
  ed.setParam('angle', 0);
  check('pipe-nothing', solidInfo(n).closed && solidInfo(n).volume > 100, sizeOf(n));
  // few sides
  ed.setParam('angle', 120); ed.setParam('start', 10); ed.setParam('end', 30); ed.setParam('sides', 8);
  check('pipe-8-sides', solidInfo(n).closed && solidInfo(n).parts === 1);

  // it prints: the exported mesh faces outward
  ed.setParam('sides', 48);
  const g = lib.geometry.bakedWorldGeometry(ed.node(n.id), false), p = g.attributes.position.array, ix = g.index ? g.index.array : null;
  let vol = 0;
  const count = ix ? ix.length : p.length / 3;
  for (let i = 0; i < count; i += 3) {
    const a = (ix ? ix[i] : i) * 3, b = (ix ? ix[i + 1] : i + 1) * 3, c = (ix ? ix[i + 2] : i + 2) * 3;
    vol += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
  }
  check('pipe-outward', vol > 1000, Math.round(vol));

  // found in the shapes panel by other words for it
  const find = (q) => { app.shapes.query = q; const ids = app.shapes.entries().map((e) => e.id); app.shapes.query = ''; return ids; };
  check('pipe-search', find('pipe').includes('gen-bentpipe') && find('elbow').includes('gen-bentpipe') && find('bent').includes('gen-bentpipe') && !find('elbow').includes('box'), [find('pipe'), find('elbow')]);
  // as a hole it cuts a bent channel
  reset();
  const block = add('box', 0, 0); ed.select([block.id]); ed.setSize('x', 60); ed.setSize('y', 60);
  const hole = add('gen-bentpipe', 0, 0); ed.select([hole.id]); ed.setParam('wall', 0); ed.setParam('diameter', 8); ed.setHole(true);
  ed.setPosition('z', 6);
  ed.select([block.id, hole.id]); await ed.group();
  const cut = solidInfo(ed.selectedNodes()[0]);
  check('pipe-hole', cut.closed && cut.volume < 60 * 60 * 20 - 1500 && cut.volume > 60 * 60 * 20 - 6000, Math.round(cut.volume));
  await shot('pipe-channel');
  reset();
}

// ---------------------------------------------------------------- 2. sizes in the Shape panel after a resize
{
  const row = (label) => [...app.inspector.host.querySelectorAll('.param')].find((p) => p.querySelector('label') && p.querySelector('label').textContent.trim() === label);
  const numOf = (label) => row(label).querySelector('input.input');
  const type = (label, v) => { const el = numOf(label); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const note = () => [...app.inspector.host.querySelectorAll('.insp-note')].some((n) => /stretched more one way/.test(n.textContent));

  const cone = add('cone', 0, 0); ed.select([cone.id]);
  check('cone-start', +numOf('Base Radius').value === 10 && +numOf('Top Radius').value === 0 && !note(), numOf('Base Radius').value);
  // made 40 x 40 with the squares: the panel follows
  ed.setSize('x', 40); ed.setSize('y', 40); ed.emit('selection');
  check('cone-resized-shows-20', +numOf('Base Radius').value === 20 && !note(), numOf('Base Radius').value);
  // a radius typed now is the radius the cone gets: 15 mm, so 30 across (it used to become 60)
  type('Base Radius', 15);
  check('cone-typed-15', near(sizeOf(cone)[0], 30, 0.02) && near(sizeOf(cone)[1], 30, 0.02) && +numOf('Base Radius').value === 15, sizeOf(cone));
  type('Top Radius', 5);
  { const b = lib.geometry.getGeometry(ed.node(cone.id)); b.computeBoundingBox(); }
  check('cone-top', near(ed.node(cone.id).params.top * 2, 5, 0.001) && +numOf('Top Radius').value === 5, ed.node(cone.id).params.top);
  // one undo step for one typed value
  const h0 = ed.history.index; type('Base Radius', 12);
  check('cone-one-step', ed.history.index === h0 + 1);
  ed.undo();
  check('cone-undo', near(sizeOf(cone)[0], 30, 0.02), sizeOf(cone));
  // taller only: the radii still run across, so nothing to warn about
  ed.setSize('z', 50); ed.emit('selection');
  check('cone-taller', +numOf('Base Radius').value === 15 && !note(), numOf('Base Radius').value);
  // stretched into an oval: said so, and measured along the width
  ed.setSize('x', 60); ed.emit('selection');
  check('cone-oval', note() && +numOf('Base Radius').value === 30, numOf('Base Radius').value);
  await shot('cone-oval-note');
  // a fresh cone takes a radius far past the old 20 mm limit
  reset();
  const big = add('cone', 0, 0); ed.select([big.id]);
  type('Base Radius', 100);
  check('cone-100', near(sizeOf(big)[0], 200, 0.05) && +numOf('Base Radius').value === 100, sizeOf(big));
  type('Base Radius', 999);
  check('cone-limit', +numOf('Base Radius').value === 150 && near(sizeOf(big)[0], 300, 0.05), numOf('Base Radius').value);
  reset();

  // a real-size part: a bolt made twice as long shows twice the thread length and the same diameter
  const bolt = add('gen-bolt', 0, 0); ed.select([bolt.id]);
  const d0 = +numOf('Diameter (mm)').value, l0 = +numOf('Thread length (mm)').value, z0 = sizeOf(bolt)[2];
  ed.setSize('z', z0 * 2); ed.emit('selection');
  check('bolt-longer', +numOf('Diameter (mm)').value === d0 && near(+numOf('Thread length (mm)').value, l0 * 2, 0.02), [numOf('Diameter (mm)').value, numOf('Thread length (mm)').value]);
  reset();

  // a tube is built at its real size already: its wall is not multiplied
  const tube = add('tube', 0, 0); ed.select([tube.id]);
  ed.setSize('x', 60); ed.setSize('y', 60); ed.emit('selection');
  check('tube-wall', +numOf('Wall Thickness').value === 2.5 && !note(), numOf('Wall Thickness').value);
  reset();

  // two cones of different sizes take the same real radius from one typed value
  const a = add('cone', -30, 0), b = add('cone', 30, 0);
  ed.select([b.id]); ed.setSize('x', 40); ed.setSize('y', 40);
  ed.select([a.id, b.id]); ed.emit('selection');
  type('Base Radius', 8);
  check('two-cones', near(sizeOf(a)[0], 16, 0.02) && near(sizeOf(b)[0], 16, 0.02), [sizeOf(a), sizeOf(b)]);
  // the editor's own setParam is unchanged: it sets the stored value
  ed.select([b.id]); ed.setParam('base', 10);
  check('setparam-raw', ed.node(b.id).params.base === 10 && near(sizeOf(b)[0], 40, 0.02), sizeOf(b));
  reset();
}

return { out, fails };
