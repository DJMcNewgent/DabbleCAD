// Nesting and tiling, run inside the app:  node tools/run.js --smoke=tools/smoke-v2c.js --shots=<folder>
const app = window.dabble, lib = window.dabbleLib;
const L = lib.laser, C = lib.cnc, T = lib.tiling;
const dir = window.__shotDir;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { if (!dir) return; await wait(500); await window.dabbleNative.smokeShot(dir + '/' + name + '.png'); };
const text = (bytes) => new TextDecoder('latin1').decode(bytes);
document.querySelectorAll('.modal-head .btn').forEach((b) => b.click());

// ---------------------------------------------------------------- true-shape nesting
{
  const ws = app.cnc;
  app.setViewMode('cnc'); await wait(400);
  // an L-shaped part (80 x 80 with a 50 x 50 bite out of it) and a 40 x 40 square that fits in the bite
  const ell = L.model.pathFromPolys(0, [{ closed: true, pts: [[0, 0], [80, 0], [80, 30], [30, 30], [30, 80], [0, 80]] }]);
  const sq = L.model.makeRect(0, 200, 200, 40, 40);
  ell.m = L.model.mul(L.model.translate(150, 20), ell.m);
  ws.add([ell, sq]);
  const r = L.nest.nestShapes([ell, sq], { width: 300, height: 300, gap: 4, margin: 5, rotate: true });
  check('nest-placed', r.placed.length === 2 && r.missed.length === 0, [r.placed.length, r.missed.length]);
  const place = (shape) => L.model.boundsOf([{ ...shape, m: r.placed.find((p) => p.shape === shape).m }]);
  const be = place(ell), bs = place(sq);
  out.nest = { ell: [be.x0, be.y0, be.x1, be.y1].map(Math.round), sq: [bs.x0, bs.y0, bs.x1, bs.y1].map(Math.round) };
  // the square sits inside the L's bounding box, which a box packer could never do
  const overlapBoxes = bs.x0 < be.x1 - 1 && bs.x1 > be.x0 + 1 && bs.y0 < be.y1 - 1 && bs.y1 > be.y0 + 1;
  check('nest-true-shape', overlapBoxes, out.nest);
  check('nest-on-sheet', [be, bs].every((b) => b.x0 >= 4.9 && b.y0 >= 4.9 && b.x1 <= 295.1 && b.y1 <= 295.1), out.nest);
  // but the shapes themselves keep the gap: no corner of the square is inside the L or within 3 mm of it
  const lp = L.model.flatten({ ...ell, m: r.placed.find((p) => p.shape === ell).m })[0].pts;
  const dist = (p) => { let best = Infinity; for (let i = 0; i < lp.length; i++) { const a = lp[i], b = lp[(i + 1) % lp.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)); } return best; };
  const inL = (p) => { let hit = false; for (let i = 0, k = lp.length - 1; i < lp.length; k = i++) { const a = lp[i], b = lp[k]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit; } return hit; };
  const corners = [[bs.x0, bs.y0], [bs.x1, bs.y0], [bs.x1, bs.y1], [bs.x0, bs.y1], [bs.cx, bs.cy]];
  out.nest.clear = Math.min(...corners.map(dist));
  check('nest-gap', corners.every((c) => !inL(c)) && out.nest.clear >= 3, out.nest.clear);
  // packed towards the front left: everything within the first 100 mm
  check('nest-compact', Math.max(be.x1, bs.x1) < 100 && Math.min(be.y0, bs.y0) > 200, out.nest);
  // without turning, and when a part cannot fit
  const fixed = L.nest.nestShapes([ell, sq], { width: 300, height: 300, gap: 4, margin: 5, rotate: false });
  check('nest-no-rotate', fixed.placed.every((p) => p.angle === 0) && fixed.placed.length === 2);
  const tight = L.nest.nestShapes([ell, sq], { width: 90, height: 90, gap: 30, margin: 5, rotate: true });
  check('nest-missed', tight.placed.length === 1 && tight.missed.length === 1, [tight.placed.length, tight.missed.length]);
  // many parts: twelve 40 mm discs on a 300 mm sheet all fit, none touching
  const discs = Array.from({ length: 12 }, () => L.model.makeEllipse(0, 0, 0, 40, 40));
  const many = L.nest.nestShapes(discs, { width: 300, height: 300, gap: 3, margin: 3 });
  const centres = many.placed.map((p) => { const b = L.model.boundsOf([{ ...p.shape, m: p.m }]); return [b.cx, b.cy]; });
  let closest = Infinity; for (let i = 0; i < centres.length; i++) for (let k = i + 1; k < centres.length; k++) closest = Math.min(closest, Math.hypot(centres[i][0] - centres[k][0], centres[i][1] - centres[k][1]));
  out.nest.discs = { placed: many.placed.length, closest: Math.round(closest * 10) / 10 };
  check('nest-many', many.placed.length === 12 && closest >= 42.5, out.nest.discs);
  // through the menu: the dialog moves the real shapes and keeps their toolpaths
  ws.select([sq.id]); const tp = ws.addToolpath('pocket');
  ws.select([]);
  C.dialogs.nestSelection(ws); await wait(150);
  check('nest-dialog', /real outline/.test(document.querySelector('.modal').textContent));
  await shot('n-nest-dialog');
  [...document.querySelectorAll('.modal .btn')].find((b) => b.textContent === 'Arrange').click(); await wait(200);
  const after = L.model.boundsOf([ws.doc.shapes.find((s) => s.id === sq.id)]);
  check('nest-applied', after.x1 < 110 && after.y0 > 190 && ws.doc.toolpaths.find((t) => t.id === tp.id).shapes[0] === sq.id, [after.x0, after.y0]);
  await shot('n-nested');
  ws.undo();
  check('nest-undo', near(L.model.boundsOf([ws.doc.shapes.find((s) => s.id === sq.id)]).x0, 200));

  // ---------------------------------------------------------------- tiling a CNC job
  const grid = T.tileGrid({ x0: 0, y0: 0, x1: 600, y1: 300 }, 250, 300, 10);
  check('grid', grid.length === 3 && grid.map((t) => t.label).join() === 'A1,B1,C1' && near(grid[1].x0, 240) && near(grid[2].x0, 480) && near(grid[2].x1, 600) && near(grid[0].x1, 250), grid.map((t) => [t.label, t.x0, t.x1]));
  check('grid-single', T.tileGrid({ x0: 0, y0: 0, x1: 200, y1: 100 }, 250, 300, 10).length === 1 && T.tileGrid({ x0: 0, y0: 0, x1: 500, y1: 500 }, 250, 250, 0).length === 4);
  check('clip', JSON.stringify(T.clipSegment([-10, 5], [30, 5], { x0: 0, y0: 0, x1: 20, y1: 10 })) === '[0.25,0.75]' && T.clipSegment([-10, 50], [30, 50], { x0: 0, y0: 0, x1: 20, y1: 10 }) === null);
  // a straight cut right across a 600 mm board, 2 mm deep, in three tiles
  const tool = { type: 'end', dia: 6 };
  const prog = { name: 'Long', sections: [{ name: 'Slot', tool, feed: 900, plunge: 300, rpm: 12000, paths: [{ pts: [[20, 100, -2], [580, 100, -2]] }, { pts: [[300, 200, -3]] }, { pts: [[100, 250, -1], [150, 250, -1]] }] }] };
  const parts = grid.map((t) => T.tileCncProgram(prog, t));
  const flat = (p) => p.sections.flatMap((s) => s.paths.map((q) => q.pts.map((v) => v.map((n) => Math.round(n * 100) / 100))));
  out.tiles = parts.map(flat);
  // tile A: the slot from 20 to its edge at 250, and the short cut; tile B (240..490): 0..250, and the drill at 300 -> 60; tile C: 0..100
  check('tile-a', JSON.stringify(out.tiles[0]) === JSON.stringify([[[20, 100, -2], [250, 100, -2]], [[100, 250, -1], [150, 250, -1]]]), out.tiles[0]);
  check('tile-b', JSON.stringify(out.tiles[1]) === JSON.stringify([[[0, 100, -2], [250, 100, -2]], [[60, 200, -3]]]), out.tiles[1]);
  check('tile-c', JSON.stringify(out.tiles[2]) === JSON.stringify([[[0, 100, -2], [100, 100, -2]]]), out.tiles[2]);
  // together the tiles cut the whole slot: 230 + 250 + 100 = 580, which is its 560 plus the two 10 mm overlaps
  const len = out.tiles.reduce((n, t) => n + (t[0][1][0] - t[0][0][0]), 0);
  check('tile-covers', near(len, 580), len);
  // a sloping cut keeps its depth where it is cut off
  const ramp = T.tileCncProgram({ sections: [{ tool, paths: [{ pts: [[0, 0, 0], [100, 0, -10]] }] }] }, { x0: 50, y0: -5, x1: 200, y1: 5 });
  check('tile-depth', JSON.stringify(ramp.sections[0].paths[0].pts) === '[[0,5,-5],[50,5,-10]]', ramp.sections[0].paths[0].pts);
  // a path that is not touched keeps "carry straight on"; a cut one never does
  const linked = T.tileCncProgram({ sections: [{ tool, paths: [{ pts: [[10, 10, -1], [20, 10, -1]] }, { pts: [[20, 10, -2], [10, 10, -2]], link: true }, { pts: [[10, 10, -3], [400, 10, -3]], link: true }] }] }, grid[0]);
  check('tile-link', JSON.stringify(linked.sections[0].paths.map((p) => p.link)) === '[false,true,false]', linked.sections[0].paths.map((p) => p.link));

  // the real workspace: a 600 x 200 board with a long slot, on a machine that travels 250 mm
  ws.selectAll(); ws.remove();
  ws.job.w = 600; ws.job.h = 200; ws._syncMachine(); ws.commit();
  const slot = L.model.makeRect(0, 30, 80, 540, 40);
  ws.add([slot]); ws.select([slot.id]);
  const pocket = ws.addToolpath('pocket'); pocket.depth = 2; ws.commit();
  const whole = ws.gcode(true);
  const tiles = ws.tileGcode({ tileW: 250, tileH: 250, overlap: 10 });
  out.cncTiles = tiles.map((t) => [t.tile.label, Math.round(t.stats.max[0]), Math.round(t.stats.min[0])]);
  check('cnc-tiles', tiles.length === 3 && tiles.every((t) => /G1 /.test(t.text) && t.stats.min[0] >= -0.01 && t.stats.max[0] <= 250.01 && t.stats.max[1] <= 200.01), out.cncTiles);
  check('cnc-tile-notes', /Tile B1: X0 Y0 is 240 mm from the left edge and 0 mm from the front edge/.test(tiles[1].text) && /Long|tile B1/.test(tiles[1].text), tiles[1].text.split('\n').slice(0, 4));
  // nothing is lost: the tiles together cut at least as much as the whole job
  const cut = tiles.reduce((n, t) => n + t.stats.cut, 0);
  check('cnc-tile-total', cut >= whole.stats.cut * 0.98 && cut < whole.stats.cut * 1.6, [cut, whole.stats.cut]);
  // every tile runs on the simulated controller
  let errors = 0;
  for (const t of tiles) { const sim = new C.GrblSim({ settings: { 22: 0 } }); sim._boot(false); for (const line of t.text.split('\n')) { const res = sim._line(line); if (typeof res === 'string' && res.startsWith('error')) errors += 1; } }
  check('cnc-tile-sim', errors === 0, errors);
  const note = ws.tileNote();
  const zip = lib.tiledialog.tilesZip(tiles, { base: 'Board', ...note });
  check('cnc-tile-zip', zip.data[0] === 0x50 && zip.names.length === 4 && zip.names.includes('Board tile B1.gcode') && zip.names.includes('READ ME FIRST.txt') && note.where(tiles[2].tile).startsWith('X0 Y0 at 480 mm from the left edge') && note.ext === 'gcode', zip.names);
  lib.tiledialog.tileDialog(ws, 'cnc'); await wait(200);
  check('cnc-tile-dialog', /2 tiles: A1, B1./.test(document.querySelector('.modal').textContent), document.querySelector('.modal').textContent.slice(0, 300));
  await shot('n-tile-dialog');
  document.querySelector('.modal-head .btn').click();
  ws.selectAll(); ws.remove(); ws.job.w = 300; ws.job.h = 300; ws._syncMachine(); ws.commit();
}

// ---------------------------------------------------------------- tiling a laser job, and nesting on the laser bed
{
  const ws = app.laser;
  app.setViewMode('laser'); await wait(400);
  const bw = ws.machine.bedW, bh = ws.machine.bedH;
  // a rectangle half as wide again as the bed
  const big = L.model.makeRect(0, 10, 20, bw * 1.5, 60);
  ws.add([big]);
  const plan = ws.plan();
  const tiles = ws.tileGcode({ overlap: 10 });
  out.laserTiles = tiles.map((t) => [t.tile.label, Math.round(t.stats.cut)]);
  check('laser-tiles', tiles.length === 2 && tiles[0].tile.label === 'A1' && tiles[1].tile.label === 'B1', out.laserTiles);
  // every tile stays on the bed, and burns
  const xs = (t) => [...t.text.matchAll(/X(-?[\d.]+)/g)].map((m) => +m[1]);
  check('laser-on-bed', tiles.every((t) => xs(t).length > 2 && Math.min(...xs(t)) >= -0.01 && Math.max(...xs(t)) <= bw + 0.01 && /S[1-9]/.test(t.text)), tiles.map((t) => [Math.min(...xs(t)), Math.max(...xs(t))]));
  // the rectangle's outline is 2 x (1.5 bw + 60); the tiles cut it all, plus the overlap twice
  const total = tiles.reduce((n, t) => n + t.stats.cut, 0);
  check('laser-total', Math.abs(total - (plan.stats.cut + 20)) < 1, [total, plan.stats.cut]);
  check('laser-note', /top left corner/.test(ws.tileNote().intro[1]) && ws.tileNote().where(tiles[1].tile).startsWith(`Starts ${+(bw - 10).toFixed(1)} mm from the left edge`), ws.tileNote().where(tiles[1].tile));
  // a job that fits is a single tile, the same cut as the ordinary file
  ws.selectAll(); ws.remove();
  const small = L.model.makeRect(0, 30, 30, 50, 40), small2 = L.model.makeEllipse(0, 200, 150, 30, 30);
  ws.add([small, small2]);
  const one = ws.tileGcode({ overlap: 10 });
  check('laser-one-tile', one.length === 1 && near(one[0].stats.cut, ws.plan().stats.cut, 0.01), one.length);
  // nesting from the laser's Modify menu
  const r = L.nest.nestOnSheet(ws, { gap: 2, margin: 3 });
  const b1 = L.model.boundsOf([ws.doc.shapes[0]]), b2 = L.model.boundsOf([ws.doc.shapes[1]]);
  check('laser-nest', r.placed === 2 && r.missed === 0 && Math.max(b1.x1, b2.x1) < 100 && Math.min(b1.y0, b2.y0) > bh - 60, [b1.x0, b1.y0, b2.x0, b2.y0]);
  ws.selectAll(); ws.remove();
}
app.setViewMode('design');

return { out, fails };
