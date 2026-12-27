// CNC workspace check: node tools/run.js --smoke=tools/smoke-cnc.js --shots=<folder>
const app = window.dabble, ws = app.cnc, panel = ws.machinePanel, dev = ws.device;
const L = window.dabbleLib.laser, C = window.dabbleLib.cnc;
const dir = window.__shotDir;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { await wait(350); await window.dabbleNative.smokeShot(dir + '/' + name + '.png'); };
const out = {}; const fails = [];
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps;
const extent = (sections) => { const e = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 }; for (const s of sections) for (const p of s.paths) for (const q of p.pts) { e.x0 = Math.min(e.x0, q[0]); e.x1 = Math.max(e.x1, q[0]); e.y0 = Math.min(e.y0, q[1]); e.y1 = Math.max(e.y1, q[1]); e.z0 = Math.min(e.z0, q[2]); e.z1 = Math.max(e.z1, q[2]); } return e; };

document.querySelector('.btn[data-mode="cnc"]').click();
await wait(400);
check('cnc-mode', document.getElementById('app').classList.contains('cnc-mode') && ws.active && !app.laser.active);
check('laser-hidden', getComputedStyle(app.laserRoot).display === 'none' && getComputedStyle(app.cncRoot).display !== 'none');
check('job-defaults', ws.job.w === 300 && ws.job.t === 18 && ws.job.xyZero === 'bl');

// ---- draw: a plate with a pocket, two holes, some text, and a star from the shape library
const plate = L.model.makeRect(0, 50, 50, 100, 60), pocket = L.model.makeRect(0, 70, 65, 40, 30);
const hole1 = L.model.makeEllipse(0, 125, 60, 6, 6), hole2 = L.model.makeEllipse(0, 125, 94, 6, 6);
const text = L.model.makeText(0, 60, 150, 'CNC', 'Sans Bold', 28);
ws.add([plate, pocket, hole1, hole2, text]);
C.dialogs.insertShape(ws, 'star');
const star = ws.doc.shapes[ws.doc.shapes.length - 1];
check('shape-library', star.type === 'path' && near(L.model.boundsOf([star]).cx, 150, 0.5), L.model.boundsOf([star]));
star.m = L.model.mul(L.model.translate(60, -40), star.m);
ws.commit();

// ---- toolpaths
ws.select([pocket.id]); const tpPocket = ws.addToolpath('pocket');
ws.select([hole1.id, hole2.id]); const tpDrill = ws.addToolpath('drill');
ws.select([text.id]); const tpV = ws.addToolpath('vcarve');
ws.select([star.id]); const tpStar = ws.addToolpath('pocket'); tpStar.strategy = 'raster'; tpStar.depth = 2; tpStar.name = 'Star';
ws.select([plate.id]); const tpCut = ws.addToolpath('profile');
ws.commit();
ws._compute();
check('five-toolpaths', ws.doc.toolpaths.length === 5 && ws.doc.toolpaths.every((t) => ws.computed.get(t.id) && ws.computed.get(t.id).sections.length), ws.doc.toolpaths.map((t) => [t.type, (ws.computed.get(t.id) || {}).warnings]));
{
  // the plate is at x 50..150, y 190..250 in job coordinates (zero at the front left)
  const e = extent(ws.computed.get(tpCut.id).sections), r = 6.35 / 2;
  check('profile-outside', near(e.x0, 50 - r) && near(e.x1, 150 + r) && near(e.y0, 190 - r) && near(e.y1, 250 + r) && near(e.z0, -18.3), e);
  const pts = ws.computed.get(tpCut.id).sections[0].paths[0].pts;
  check('profile-tabs', pts.some((q) => near(q[2], -16.3, 1e-6)), 'no tab height');
  const p = extent(ws.computed.get(tpPocket.id).sections);
  check('pocket-inside', near(p.x0, 70 + r) && near(p.x1, 110 - r) && near(p.z0, -5), p);
  const d = ws.computed.get(tpDrill.id).sections[0];
  check('drill-centres', d.paths.length === 2 && d.paths.every((q) => near(q.pts[0][0], 128)) && near(extent([d]).z0, -18.3), d.paths.map((q) => q.pts[0]));
  const v = extent(ws.computed.get(tpV.id).sections);
  check('vcarve-depth', v.z0 < -1 && v.z0 > -12 && near(v.z1, 0), v);
  out.vcarve = v;
}
// automatic feeds follow the material
const softFeed = ws.resolve(tpPocket).feed;
ws.job.material = 'aluminium'; ws.commit();
check('auto-feeds', ws.resolve(tpPocket).feed < softFeed / 2 && ws.resolve(tpPocket).passDepth < 1, [softFeed, ws.resolve(tpPocket)]);
ws.job.material = 'softwood'; ws.commit();
// units: inches only change what is shown and written
ws.job.units = 'in'; ws.commit(); await wait(60);
check('inch-fields', near(parseFloat(ws.jobPanel.querySelector('[data-key="job-w"]').value), 11.811, 0.001), ws.jobPanel.querySelector('[data-key="job-w"]').value);
check('inch-gcode', ws.gcode(true).text.includes('G20'));
ws.job.units = 'mm'; ws.commit();
// XY zero in the centre moves the job coordinates, not the drawing
ws.job.xyZero = 'c'; ws.commit(); ws._compute();
check('zero-centre', near(extent(ws.computed.get(tpCut.id).sections).x0, 50 - 150 - 3.175), extent(ws.computed.get(tpCut.id).sections));
ws.job.xyZero = 'bl'; ws.commit(); ws._compute();
// a bit that cannot fit is reported instead of cutting nonsense
tpPocket.tool = { type: 'end', dia: 60, name: 'Too big' }; ws.commit(); ws._compute();
check('too-big-warning', ws.computed.get(tpPocket.id).warnings.length === 1 && !ws.computed.get(tpPocket.id).sections.length, ws.computed.get(tpPocket.id).warnings);
ws.undo(); ws._compute();
check('undo-toolpath', ws.doc.toolpaths.find((t) => t.id === tpPocket.id).tool.dia === 6.35 && ws.computed.get(tpPocket.id).sections.length === 1);
// deleting a shape drops it from its toolpath
ws.select([hole2.id]); ws.remove(); ws._compute();
check('shape-removed-from-toolpath', ws.doc.toolpaths.find((t) => t.type === 'drill').shapes.length === 1 && ws.computed.get(tpDrill.id).sections[0].paths.length === 1);
ws.undo(); ws._compute();
// round corners keeps the toolpath attached
ws.select([pocket.id]);
check('round-corners', C.dialogs.roundCorners(ws, 5) === 1 && ws.doc.shapes.find((s) => s.id === pocket.id).type === 'path');
ws._compute();
check('rounded-still-cut', ws.computed.get(tpPocket.id).sections.length === 1);

ws.select([plate.id]); ws.tpSel = ws.doc.toolpaths.find((t) => t.type === 'profile').id; ws.refresh();
await wait(150);
check('editor-shown', !!ws.tpPanel.querySelector('.cnc-tp-editor') && ws.tpPanel.querySelectorAll('.cnc-tp-row').length === 5);
await shot('cnc-design');

// ---- G-code
const g = ws.gcode(true);
const lines = g.text.split('\n');
check('gcode-header', lines.some((l) => l === 'G21 G90 G17 G94') && lines.some((l) => /^M3 S\d+/.test(l)) && lines[lines.length - 2] === 'M30', lines.slice(0, 8));
check('gcode-bits', g.tools.length === 3 && lines.filter((l) => l === 'M0').length >= 2, [g.tools.map((t) => t.tool.name), lines.filter((l) => l === 'M0').length]);
check('gcode-bounds', near(g.stats.min[2], -18.3) && g.stats.time > 30, g.stats);
const parsed = C.gcode.parseGcode(g.text);
check('gcode-roundtrip', near(parsed.stats.cut, g.stats.cut, 1) && near(parsed.stats.min[0], g.stats.min[0], 0.01), [parsed.stats.cut, g.stats.cut]);
ws.job.zZero = 'bed'; ws.commit();
check('z-zero-bed', near(C.gcode.parseGcode(ws.gcode(true).text).stats.min[2], -0.3), C.gcode.parseGcode(ws.gcode(true).text).stats.min);
ws.job.zZero = 'top'; ws.commit();
out.gcodeLines = lines.length; out.minutes = +(g.stats.time / 60).toFixed(1);

// ---- 3D preview with material removal
ws.openPreview();
for (let i = 0; i < 80 && ws.preview.sim.done < ws.preview.events.length; i++) await wait(250);
const sim = ws.preview.sim;
let lowest = 0, cut = 0;
for (const v of sim.H) { if (v < lowest) lowest = v; if (v < -0.01) cut++; }
check('preview-open', ws.previewEl.classList.contains('open') && sim.done === ws.preview.events.length, [sim.done, ws.preview.events.length]);
check('preview-carved', near(lowest, -18, 0.01) && cut > 200, [lowest, cut]);
// the pocket floor is 5 mm down in the middle of the pocket (job x 90, y 220)
const cellAt = (x, y) => sim.H[Math.round((y - sim.stock.y0) / sim.cell) * sim.nx + Math.round((x - sim.stock.x0) / sim.cell)];
check('preview-pocket-floor', near(cellAt(90, 220), -5, 0.05) && near(cellAt(20, 20), 0, 1e-6), [cellAt(90, 220), cellAt(20, 20)]);
await shot('cnc-preview');
ws.preview.slider.value = 300; ws.preview.slider.dispatchEvent(new Event('input'));
await wait(300);
check('preview-scrub', sim.done < ws.preview.events.length && sim.done > 0, sim.done);
ws.closePreview();
check('preview-closed', !ws.previewEl.classList.contains('open'));

// ---- machine tab with the demo machine
ws.sendToMachine();
await wait(500);
check('machine-mode', ws.mode === 'machine' && getComputedStyle(ws.machineRoot).display !== 'none' && getComputedStyle(ws.designRoot).display === 'none');
check('program-loaded', panel.program && panel.program.lines.length > 100 && panel.program.parsed.moves.length > 100, panel.program && panel.program.lines.length);
const machine = new C.GrblSim({ speed: 1e9 });
check('connect', await panel.connect(machine));
await wait(1200);
check('idle', dev.status.state === 'Idle' && panel.stateEl.textContent === 'Ready', [dev.status.state, panel.stateEl.textContent]);
check('firmware-read', dev.settings[100] === '80' && /1\.1/.test(panel.fwEl.textContent), [dev.settings[100], panel.fwEl.textContent]);
// jog with the keyboard, then make that spot zero
panel.step = 10; panel._renderSteps();
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true }));
await dev.idle(5000);
check('key-jog', near(dev.status.mpos[0], 10) && near(dev.status.mpos[1], 10) && near(dev.status.mpos[2], -10), dev.status.mpos);
await panel.zero('XYZ'); await wait(500);
check('zero', dev.status.wpos.every((v) => near(v, 0)) && panel.dro.X.work.textContent === '0.000', [dev.status.wpos, panel.dro.X.work.textContent]);
// probing: Z plate, then a corner plate
machine.probeAt = { x: 8, y: 6, z: -30 };
check('probe-z', !!(await C.wizards.probeZ(panel)));
await wait(500);
check('probe-z-zero', near(dev.status.wco[2], -30 - 15) && near(dev.status.wpos[2], 20), [dev.status.wco, dev.status.wpos]);
check('probe-corner', (await C.wizards.probeCorner(panel)) === true);
await wait(500);
// the bit's edge met the plate at machine x 8, y 6: the corner is one plate edge and one bit radius further on
check('probe-corner-zero', near(dev.status.wco[0], 8 + 10 + 3.175) && near(dev.status.wco[1], 6 + 10 + 3.175) && near(dev.status.wpos[0], 0) && near(dev.status.wpos[1], 0), [dev.status.wco, dev.status.wpos]);
machine.probeAt = { x: [15, 30], y: [12, 28], z: -999 };
const centre = await C.wizards.probeCentre(panel);
await wait(400);
check('probe-centre', centre && near(centre[0], 22.5) && near(centre[1], 20) && near(dev.status.wpos[0], 0) && near(dev.status.wpos[1], 0), [centre, dev.status.wpos]);
// a probe that finds nothing raises an alarm, which is explained and can be cleared
check('probe-miss', (await C.wizards.probeZ(panel)) === null);
await wait(500);
check('alarm-banner', dev.status.state === 'Alarm' && panel.banner.classList.contains('alarm') && /probe/i.test(panel.banner.textContent), panel.banner.textContent);
await panel.unlock(); await wait(500);
check('unlocked', dev.status.state === 'Idle' && !panel.banner.classList.contains('open'), dev.status.state);
await panel.cmd('G0 X0 Y0 Z20'); await dev.idle(5000);
check('absolute-after-unlock', near(dev.status.wpos[2], 20) && near(dev.status.wpos[0], 0), dev.status.wpos);

// run the job: it pauses for each bit change and carries on when told
let pauses = 0;
dev.on('jobpause', () => { pauses += 1; setTimeout(() => { out.banner = panel.banner.textContent; panel.pauseResume(); }, 150); });
machine.cutLength = 0;
const res = await panel.start({ confirm: false });
check('job-done', res && res.done && !res.errors.length && res.sent === res.total, res);
check('job-pauses', pauses === lines.filter((l) => l === 'M0').length && /Change the bit|waiting/.test(out.banner || ''), [pauses, out.banner]);
check('job-cut-length', near(machine.cutLength, g.stats.cut, 1), [machine.cutLength, g.stats.cut]);
check('job-progress', panel.bar.firstChild.style.width === '100%' && /Finished/.test(panel.jobInfo.textContent), panel.jobInfo.textContent);
await wait(300);
await shot('cnc-machine');

// feed hold and stop at real speed
machine.speed = 1;
panel.loadProgram({ name: 'slow.gcode', text: 'G21 G90\nG1 X150 F900\nG1 X0\n' });
const slow = panel.start({ confirm: false });
await wait(900);
check('running', dev.status.state === 'Run', dev.status.state);
panel.pauseResume(); await wait(500);
check('hold', dev.status.state === 'Hold' && panel.banner.classList.contains('wait'), dev.status.state);
panel.pauseResume(); await wait(500);
check('resumed', dev.status.state === 'Run', dev.status.state);
await panel.stop();
const stopped = await slow; await wait(700);
check('stopped', stopped && !stopped.done && /Stopped/.test(panel.jobInfo.textContent), [stopped, panel.jobInfo.textContent]);
if (dev.status.state === 'Alarm') { await panel.unlock(); await wait(400); }
machine.speed = 1e9;

// Setup > When finished > Go to the home position: the machine homes itself once the job is done
ws.saveCfg({ park: 'home' });
check('park-home-gcode', /M5\nM30\n$/.test(ws.gcode().text), ws.gcode().text.slice(-40));
await panel.cmd('$22=1'); await wait(300);
check('park-home-preflight', panel._homesAfterJob() === true, dev.settings[22]);
panel.loadProgram({ name: 'home.gcode', text: 'G21 G90\nG1 X20 Y10 F900\nM30\n' });
machine.homed = false;
const homed = await panel.start({ confirm: false }); await wait(500);
check('home-after-job', homed && homed.done && machine.homed === true && dev.status.state === 'Idle' && dev.status.mpos.every((v) => near(v, -1)), [dev.status.state, dev.status.mpos, machine.homed]);
// a job that was stopped leaves the machine where it is
machine.speed = 1; machine.homed = false;
panel.loadProgram({ name: 'slow.gcode', text: 'G21 G90\nG1 X150 F900\nG1 X0\n' });
const cutJob = panel.start({ confirm: false });
await wait(700); await panel.stop();
const cutRes = await cutJob; await wait(700);
check('no-home-after-stop', cutRes && !cutRes.done && machine.homed === false && !machine.queue.some((q) => q.type === 'home'), [cutRes, machine.homed]);
if (dev.status.state === 'Alarm') { await panel.unlock(); await wait(400); }
machine.speed = 1e9;
// with homing switched off in the controller the machine stays, and the console says why
await panel.cmd('$22=0'); await wait(300);
panel.loadProgram({ name: 'home.gcode', text: 'G21 G90\nG1 X20 Y10 F900\nM30\n' });
const stayed = await panel.start({ confirm: false }); await wait(500);
check('home-after-job-off', stayed && stayed.done && machine.homed === false && panel._homesAfterJob() === false && near(dev.status.wpos[0], 20) && [...panel.consoleLog.children].some((r) => /homing is switched off/.test(r.textContent)), [dev.status.wpos, machine.homed]);
ws.saveCfg({ park: 'none' });
panel.loadProgram({ name: 'home.gcode', text: 'G21 G90\nG1 X30 Y10 F900\nM30\n' });
const plain = await panel.start({ confirm: false }); await wait(300);
check('no-home-by-default', plain && plain.done && machine.homed === false && near(dev.status.wpos[0], 30), dev.status.wpos);

// wizards and panes
panel.showTab('tools');
panel.tabBody.querySelector('.cm-card .btn-primary').click();
check('surfacing', panel.program.name === 'Surfacing' && panel.program.parsed.stats.max[0] === 300 && near(panel.program.parsed.stats.min[2], -0.5), panel.program.parsed.stats);
panel.showTab('firmware');
const rows = panel.tabBody.querySelectorAll('.cm-fw-row');
check('firmware-table', rows.length >= 30 && /steps per mm/i.test(panel.tabBody.textContent), rows.length);
const inp = [...rows].find((r) => r.querySelector('code').textContent === '$110').querySelector('input');
inp.value = '4000'; inp.dispatchEvent(new Event('input'));
panel.tabBody.querySelector('.cm-fw-actions .btn-primary').click();
await wait(900);
check('firmware-saved', machine.settings[110] === 4000 && dev.settings[110] === '4000', [machine.settings[110], dev.settings[110]]);
panel.showTab('macros');
check('macros', panel.tabBody.querySelectorAll('.cm-macros .btn').length === 5);
await panel.cmd('G0 X25 Y25'); await dev.idle(5000);
await C.wizards.runMacro(panel, 'G90 G0 X0 Y0'); await dev.idle(5000);
check('macro-ran', near(dev.status.wpos[0], 0) && near(dev.status.wpos[1], 0), dev.status.wpos);
panel.showTab('pins');
check('pins', panel.tabBody.querySelectorAll('.cm-lamp').length === 8);
panel.showTab('console');
check('console-log', panel.consoleLog.children.length > 5);
await dev.disconnect(); await wait(200);
check('disconnected', panel.stateEl.textContent === 'Not connected');

// ---- the remaining toolpath kinds, each on its own shape
ws.setMode('design'); await wait(200);
const before = ws.doc.toolpaths.length;
const box = L.model.makeRect(0, 180, 190, 60, 40);
const line = L.model.makePath(0, [{ closed: false, nodes: [{ x: 30, y: 250 }, { x: 120, y: 270 }] }]);
const cvs = document.createElement('canvas'); cvs.width = 64; cvs.height = 48;
{ const c2 = cvs.getContext('2d'); const grad = c2.createRadialGradient(32, 24, 2, 32, 24, 30); grad.addColorStop(0, '#fff'); grad.addColorStop(1, '#000'); c2.fillStyle = grad; c2.fillRect(0, 0, 64, 48); }
const pic = L.model.makeImage(0, 30, 190, 64, 48, cvs.toDataURL('image/png'), 64, 48);
ws.add([box, line, pic]);
for (let i = 0; i < 40 && !ws.images.has(pic.id); i++) await wait(100);
const made = {};
for (const [type, shape, tweak] of [['engrave', line, (t) => { t.flute = 10; }], ['chamfer', box, null], ['inlay', box, (t) => { t.part = 'plug'; }], ['texture', box, null], ['relief', pic, (t) => { t.depth = 4; }], ['relief', pic, (t) => { t.mode = 'rough'; t.tool = { type: 'end', dia: 6.35, name: '1/4" end mill' }; }]]) {
  ws.select([shape.id]);
  const t = ws.addToolpath(type);
  if (tweak) tweak(t);
  made[type + (t.mode === 'rough' ? '-rough' : '')] = t;
}
ws.commit(); ws._compute();
for (const [k, t] of Object.entries(made)) { const c = ws.computed.get(t.id); check('extra-' + k, c && c.sections.length === 1 && c.sections[0].paths.length > 0 && !c.warnings.length, c && c.warnings); }
{
  const e = extent(ws.computed.get(made.relief.id).sections);
  // the picture is 64 x 48 mm at x 30..94; the bright centre stays high, the dark edge goes to full depth
  check('relief-extent', near(e.x0, 30, 0.2) && near(e.x1, 94, 0.3) && near(e.z0, -4, 0.01) && e.z1 > -0.6, e);
  const eng = ws.computed.get(made.engrave.id).sections[0].paths[0].pts;
  check('engrave-flute', near(eng[0][2], 0, 1e-6) && near(Math.min(...eng.map((q) => q[2])), -0.5, 1e-6), eng[0]);
  const ch = extent(ws.computed.get(made.chamfer.id).sections);
  check('chamfer-depth', near(ch.z0, -2, 1e-6), ch); // 1.5 wide + 0.5 tip offset with a 90 degree bit
}
check('relief-needs-picture', (() => { ws.select([box.id]); const n = ws.doc.toolpaths.length; ws.addToolpath('relief'); return ws.doc.toolpaths.length === n; })());
// nesting keeps parts on the material
ws.select([box.id, plate.id]);
const nested = C.dialogs.nest(ws, 10, 10);
const nb = L.model.boundsOf([ws.doc.shapes.find((s) => s.id === box.id), ws.doc.shapes.find((s) => s.id === plate.id)]);
check('nest', nested.placed === 2 && nested.missed === 0 && near(nb.x0, 10) && near(nb.y1, 290), [nested, nb]);
ws.undo();
// Alt+P opens the preview, Escape closes it
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', altKey: true, bubbles: true, cancelable: true }));
for (let i = 0; i < 80 && (!ws.preview.open || ws.preview.sim.done < ws.preview.events.length); i++) await wait(250);
check('alt-p-preview', ws.previewEl.classList.contains('open'));
await shot('cnc-preview-all');
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
check('escape-closes-preview', !ws.previewEl.classList.contains('open'));
// set-up dialog: machine settings and the bit library
C.dialogs.settingsDialog(ws, 'bits'); await wait(100);
const bitRows = document.querySelectorAll('.cnc-bit-row:not(.head)').length;
check('bits-dialog', bitRows === C.tooldb.DEFAULT_TOOLS.length, bitRows);
[...document.querySelectorAll('.modal .lz-row .btn')].find((b) => /Add a bit/.test(b.textContent)).click(); await wait(100);
check('bit-added', ws.bits().length === bitRows + 1 && app.settings.cnc.tools.length === bitRows + 1);
[...document.querySelectorAll('.modal .segmented .btn')].find((b) => /Machine/.test(b.textContent)).click(); await wait(100);
check('machine-settings', /Safe height/.test(document.querySelector('.cnc-setup-body').textContent) && document.querySelectorAll('.cnc-setup-body select').length >= 6);
document.querySelector('.modal-actions .btn-primary').click(); await wait(100);
check('dialog-closed', !document.querySelector('.modal-backdrop'));
ws.saveCfg({ post: 'linuxcnc' });
check('post-linuxcnc', /T1 M6/.test(ws.gcode(true).text) && ws.gcode(true).extension === 'ngc' && !/^M0$/m.test(ws.gcode(true).text));
ws.saveCfg({ post: 'grbl', tools: null });
// the pre-flight checklist stands between "Start" and the spindle
ws.sendToMachine(); await wait(300);
check('reconnect', await panel.connect(new C.GrblSim({ speed: 1e9 }))); await wait(900);
const pending = panel.start();
await wait(300);
check('preflight-shown', /Ready to cut/.test((document.querySelector('.modal-title') || {}).textContent || '') && document.querySelectorAll('.cm-checklist li').length === 4);
[...document.querySelectorAll('.modal-actions .btn')].find((b) => /Not yet/.test(b.textContent)).click();
check('preflight-declined', (await pending) === null && !dev.job);
await dev.disconnect(); await wait(200);
for (const t of Object.values(made)) ws.doc.toolpaths = ws.doc.toolpaths.filter((x) => x.id !== t.id);
ws.doc.shapes = ws.doc.shapes.filter((s) => ![box.id, line.id, pic.id].includes(s.id));
ws.commit();
check('extras-removed', ws.doc.toolpaths.length === before);

// ---- saved with the design, restored on load
ws.setMode('design'); await wait(200);
const saved = JSON.parse(JSON.stringify(ws.getDoc()));
ws.load(null);
check('cleared', ws.doc.shapes.length === 0 && ws.doc.toolpaths.length === 0);
ws.load(saved); ws._compute();
check('reloaded', ws.doc.toolpaths.length === 5 && ws.doc.shapes.length === 6 && ws.computed.size === 5 && [...ws.computed.values()].every((c) => c.sections.length), [ws.doc.toolpaths.length, ws.doc.shapes.length]);
app._markDirty(); await app.flushSave(true);
const text2 = await window.dabbleNative.loadDesign(app.designId);
check('in-design-file', JSON.parse(text2).cnc && JSON.parse(text2).cnc.toolpaths.length === 5);
// ---- a G-code file through Import: its lines can go into the drawing, or it opens in the Machine tab
const router = 'G21 G90\nM3 S12000\nG0 Z5\nG0 X10 Y10\nG1 Z-1 F200\nG1 X50 F900\nG1 Y40\nG1 X10\nG1 Y10\nG1 Z-2 F200\nG1 X50 F900\nG1 Y40\nG1 X10\nG1 Y10\nG0 Z5\nG0 X70 Y20\nG1 Z-1\nG2 X70 Y20 I10 J0\nG0 Z5\nM5\nM30\n';
{
  const enc = (t) => new TextEncoder().encode(t).buffer;
  const dialog = () => { const all = document.querySelectorAll('.modal-backdrop'); return all[all.length - 1] || null; };
  const press = (label) => { const b = dialog() && [...dialog().querySelectorAll('button')].find((x) => x.textContent.trim() === label); if (b) b.click(); return !!b; };
  const G = C.gcode;
  // two passes of a square are one closed line; the circle is the other
  const res = G.gcodeLines(G.parseGcode(router));
  check('gcode-lines-router', res.mode === 'depth' && res.lines.length === 2 && res.lines.every((l) => l.closed) && res.lines[0].pts.length === 4 && near(res.bounds.x0, 10) && near(res.bounds.x1, 90, 0.05) && near(res.bounds.h, 30) && !res.tooMany, [res.mode, res.lines.map((l) => [l.closed, l.pts.length]), res.bounds]);
  const inch = G.gcodeLines(G.parseGcode('G20 G90\nG1 X1 Y0 F10\nG1 X1 Y1\n'));
  check('gcode-lines-inch', inch.mode === 'feed' && inch.lines.length === 1 && near(inch.lines[0].pts[2][1], 25.4), inch.lines);
  // a feed move before the spindle starts does not make a router file a laser file
  const late = G.gcodeLines(G.parseGcode('G21 G90\nG1 X5 Y5 F1000\nM3 S10000\nG1 Z-1 F200\nG1 X30 F900\nG0 Z5\nM5\n'));
  check('gcode-lines-late-spindle', late.mode === 'depth' && late.lines.length === 1 && near(late.lines[0].pts[1][0], 30), [late.mode, late.lines]);
  check('gcode-lines-limit', G.gcodeLines(G.parseGcode(router), { maxPoints: 10 }).tooMany === true);
  check('gcode-names', ['a.NC', 'b.tap', 'c.ngc', 'd.cnc', 'e.gcode', 'f.gc'].every((n) => G.isGcodeName(n)) && !G.isGcodeName('g.svg') && !G.isGcodeName('h.txt'));
  ws.setMode('design'); await wait(200);
  const before = ws.doc.shapes.length, programBefore = panel.program;
  ws.importData([{ name: 'plate.tap', data: enc(router) }]); await wait(250);
  check('gcode-asks-in-design', !!dialog() && /plate\.tap/.test(dialog().textContent) && !!dialog().querySelector('canvas.gcode-preview') && panel.program === programBefore);
  await shot('cnc-gcode-import');
  check('gcode-add-button', press('Add its lines to the drawing')); await wait(250);
  const added = ws.doc.shapes.slice(before), b = added.length ? L.model.boundsOf(added) : null;
  // the lines lie where the file has them, measured from the job's X0 Y0
  const p0 = ws.fromJob([10, 10]), p1 = ws.fromJob([90, 40]);
  check('gcode-drawn', !dialog() && added.length === 1 && added[0].type === 'group' && added[0].children.length === 2 && b && near(b.x0, Math.min(p0[0], p1[0]), 0.05) && near(b.x1, Math.max(p0[0], p1[0]), 0.05) && near(b.y0, Math.min(p0[1], p1[1]), 0.05) && near(b.y1, Math.max(p0[1], p1[1]), 0.05), [added.length, b, p0, p1]);
  ws.importData([{ name: 'plate.tap', data: enc(router) }]); await wait(250);
  check('gcode-open-button', press('Open it in the Machine tab')); await wait(300);
  check('gcode-to-machine', !dialog() && ws.mode === 'machine' && panel.program && panel.program.name === 'plate.tap' && panel.program.parsed.moves.length > 10, [ws.mode, panel.program && panel.program.name]);
  // with the Machine tab open there is nothing to ask
  ws.importData([{ name: 'second.ngc', data: enc(router) }]); await wait(250);
  check('gcode-straight-to-machine', !dialog() && panel.program.name === 'second.ngc', panel.program.name);
  // a file with no cutting moves can only be opened
  ws.setMode('design'); await wait(200);
  ws.importData([{ name: 'travel.nc', data: enc('G21 G90\nG0 X10 Y10\nG0 X20 Y5\n') }]); await wait(250);
  const addBtn = dialog() && [...dialog().querySelectorAll('button')].find((x) => x.textContent.trim() === 'Add its lines to the drawing');
  check('gcode-no-lines', !!addBtn && addBtn.disabled && /no cutting moves/.test(dialog().textContent));
  press('Cancel'); await wait(150);
  ws.doc.shapes = ws.doc.shapes.slice(0, before); ws.sel = []; ws.commit();
}
// ---- drag knife: a blade that trails behind the holder and is turned at each corner
{
  const cam = C.cam, G = C.gcode, d = 4;
  const knife = { type: 'knife', dia: 0.5, offset: d, name: 'Drag knife' };
  // follow the holder along its path and drag the blade behind it, as the material would
  const drag = (paths, u0 = [1, 0]) => {
    let u = [...u0]; const cuts = [], marks = [];
    for (const path of paths) {
      let prev = null, T = null;
      for (const p of path.pts) {
        if (prev) {
          const n = Math.max(1, Math.ceil(Math.hypot(p[0] - prev[0], p[1] - prev[1]) / 0.02));
          if (!T) T = [prev[0] - d * u[0], prev[1] - d * u[1]];
          for (let k = 1; k <= n; k++) {
            const f = k / n, c = [prev[0] + (p[0] - prev[0]) * f, prev[1] + (p[1] - prev[1]) * f], z = prev[2] + (p[2] - prev[2]) * f;
            if (z < 0) { const vx = c[0] - T[0], vy = c[1] - T[1], l = Math.hypot(vx, vy); if (l > 1e-12) u = [vx / l, vy / l]; }
            T = [c[0] - d * u[0], c[1] - d * u[1]];
            if (z < 0) (z < -0.6 ? cuts : marks).push([T[0], T[1], z]);
          }
        }
        prev = p;
      }
    }
    return { cuts, marks };
  };
  const off = (p, s) => { let best = Infinity; const n = s.pts.length; for (let i = 0; i < (s.closed ? n : n - 1); i++) { const a = s.pts[i], b = s.pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy; let t = len ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len : 0; t = Math.max(0, Math.min(1, t)); best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)); } return best; };
  const run = (shapes, tp = {}, u0) => {
    const res = cam.computeToolpath({ type: 'knife', tool: knife, depth: 2, passDepth: 2, swivelDepth: 0.5, swivelAngle: 25, ...tp }, { groups: shapes.map((s) => [s]) });
    const paths = res.sections[0] ? res.sections[0].paths : [], r = drag(paths, u0);
    const worst = (list) => list.reduce((m, c) => Math.max(m, Math.min(...shapes.map((s) => off(c, s)))), 0);
    // how far the worst place on the drawn lines is from a full-depth cut
    let uncut = 0;
    for (const s of shapes) { const n = s.pts.length; for (let i = 0; i < (s.closed ? n : n - 1); i++) for (let k = 0; k <= 10; k++) { const a = s.pts[i], b = s.pts[(i + 1) % n], q = [a[0] + (b[0] - a[0]) * k / 10, a[1] + (b[1] - a[1]) * k / 10]; let m = Infinity; for (const c of r.cuts) if (c[2] < -1.99) m = Math.min(m, Math.hypot(c[0] - q[0], c[1] - q[1])); uncut = Math.max(uncut, m); } }
    let lifts = 0, low = 0; for (const p of paths) for (let i = 1; i < p.pts.length; i++) { if (p.pts[i][2] > p.pts[i - 1][2] + 1e-9) lifts++; low = Math.min(low, p.pts[i][2]); }
    return { paths, cut: worst(r.cuts), mark: worst(r.marks), uncut, lifts, low, warnings: res.warnings };
  };
  const sq = { closed: true, pts: [[10, 10], [60, 10], [60, 40], [10, 40]] };
  const ring = { closed: true, pts: Array.from({ length: 72 }, (_, i) => [100 + 20 * Math.cos(i * Math.PI / 36), 50 + 20 * Math.sin(i * Math.PI / 36)]) };
  const line = { closed: false, pts: [[0, 60], [30, 60], [30, 80], [50, 100]] };
  const inner = { closed: true, pts: [[20, 15], [40, 15], [40, 30], [20, 30]] };
  const a = run([sq]);
  // the blade's tip stays on the drawn line, all of the line is cut to the full depth, and the blade is lifted once at each corner
  check('knife-square', a.paths.length === 1 && a.cut < 0.03 && a.mark < 0.03 && a.uncut < 0.03 && a.lifts === 4 && near(a.low, -2), a);
  // the holder runs ahead of the tip by the blade offset: it swings past each corner
  const ex = extent([{ paths: a.paths }]);
  check('knife-holder-ahead', near(ex.x1, 64, 0.01) && near(ex.y1, 44, 0.01) && near(ex.x0, 6, 0.01), ex);
  const b = run([ring]);
  check('knife-circle-no-lift', b.cut < 0.03 && b.uncut < 0.03 && b.lifts === 0, b);
  const c = run([line]);
  check('knife-open-line', c.paths.length === 1 && c.cut < 0.03 && c.mark < 0.03 && c.uncut < 0.03, c);
  const c2 = run([line], { passDepth: 1 });
  check('knife-open-two-passes', c2.paths.length === 2 && c2.cut < 0.03 && c2.uncut < 0.03, c2);
  const s2 = run([sq], { passDepth: 1 });
  check('knife-two-passes', s2.paths.length === 1 && s2.cut < 0.03 && s2.uncut < 0.03 && s2.lifts === 8 && s2.paths[0].pts.some((p) => near(p[2], -1)), s2);
  // a blade that starts out pointing the wrong way is pulled straight by the run-in, before the cut is at depth
  const w = run([sq], {}, [0, 1]);
  check('knife-run-in-lines-up', w.cut < 0.15 && w.uncut < 0.15 && w.mark > 1, w);
  // the same swivel depth as the cut: corners are turned without lifting
  const flat = run([sq], { swivelDepth: 2 });
  check('knife-no-lift', flat.lifts === 0 && flat.cut < 0.03 && flat.uncut < 0.03, flat);
  // the shape inside is cut before the one around it, and each is cut as drawn
  const nest = run([sq, inner]);
  const firstX = nest.paths[0].pts.map((p) => p[0]);
  check('knife-inside-first', nest.paths.length === 2 && Math.max(...firstX) < 46 && nest.cut < 0.03 && nest.uncut < 0.03, [nest.paths.length, Math.max(...firstX), nest.cut, nest.uncut]);
  const all = run([sq, ring, line]);
  check('knife-several', all.paths.length === 3 && all.cut < 0.03 && all.mark < 0.03 && all.uncut < 0.03, all);
  check('knife-needs-knife', cam.computeToolpath({ type: 'knife', tool: { type: 'end', dia: 3 }, depth: 1, passDepth: 1 }, { groups: [[sq]] }).warnings.some((x) => /needs a drag knife/.test(x)));
  check('knife-no-offset-warns', cam.computeToolpath({ type: 'knife', tool: { ...knife, offset: 0 }, depth: 1, passDepth: 1 }, { groups: [[sq]] }).warnings.some((x) => /blade offset/.test(x)));

  // G-code: the spindle is never started for a knife, and is stopped before one
  const mill = { name: 'Mill', tool: { type: 'end', dia: 3, name: '3 mm end mill' }, feed: 600, plunge: 200, rpm: 12000, paths: [{ pts: [[0, 0, -1], [10, 0, -1]] }] };
  const kn = { name: 'Knife', tool: knife, feed: 1500, plunge: 500, rpm: 0, paths: a.paths };
  const only = G.buildGcode({ sections: [kn] }, { post: 'grbl', spindle: 'auto' }).text.split('\n');
  check('knife-gcode-no-spindle', !only.some((l) => /^M0?3\b/.test(l)) && only.some((l) => /spindle must stay off/.test(l)) && only.some((l) => /^G1 .*Z-2/.test(l)), only.slice(0, 12));
  const mixed = G.buildGcode({ sections: [mill, kn, mill] }, { post: 'grbl', spindle: 'auto' }).text.split('\n');
  const iNote = mixed.findIndex((l) => /spindle must stay off/.test(l)), m3 = mixed.map((l, i) => (/^M3\b/.test(l) ? i : -1)).filter((i) => i >= 0), m5 = mixed.map((l, i) => (l === 'M5' ? i : -1)).filter((i) => i >= 0);
  check('knife-gcode-stops-spindle', m3.length === 2 && m3[0] < iNote && m3[1] > iNote && m5.some((i) => i > m3[0] && i < iNote) && !mixed.slice(iNote, m3[1]).some((l) => /^M3\b/.test(l)), [m3, m5, iNote]);
  check('knife-own-tool', G.toolKey(knife) !== G.toolKey({ ...knife, offset: 2 }) && G.toolLabel({ type: 'knife', dia: 0.5, offset: 4 }) === 'Drag knife');

  // the simulation cuts where the blade's tip is, not where the holder is
  const sim = new C.Simulator({ x0: 0, y0: 0, w: 120, h: 120, t: 3 }, 480);
  const ev = G.expandMoves({ sections: [kn] }, { safeZ: 5, clearZ: 1 });
  sim.run(ev, [kn]);
  const at = (x, y) => sim.H[Math.round(y / sim.cell) * sim.nx + Math.round(x / sim.cell)];
  check('knife-sim-cuts-the-line', near(at(35, 10), -2, 0.01) && near(at(60, 25), -2, 0.01) && near(at(10, 25), -2, 0.01), [at(35, 10), at(60, 25), at(10, 25)]);
  check('knife-sim-not-the-holder', near(at(63, 10), 0, 1e-6) && near(at(60, 43), 0, 1e-6) && near(at(35, 25), 0, 1e-6), [at(63, 10), at(60, 43), at(35, 25)]);

  // in the workspace: a toolpath with a knife, its settings, and the preview
  ws.setMode('design'); await wait(200);
  const before = ws.doc.shapes.length, others = ws.doc.toolpaths.map((t) => [t, t.enabled]);
  const card = L.model.makeRect(0, 200, 150, 60, 40);
  ws.add([card]); ws.select([card.id]);
  check('knife-button', !!document.querySelector('.cnc-add-btn[data-tp="knife"]'));
  document.querySelector('.cnc-add-btn[data-tp="knife"]').click(); await wait(300);
  const tp = ws.doc.toolpaths[ws.doc.toolpaths.length - 1];
  ws._compute();
  const comp = ws.computed.get(tp.id), res = ws.resolve(tp);
  check('knife-toolpath', tp.type === 'knife' && tp.tool.type === 'knife' && tp.tool.offset > 0 && tp.through === false && near(tp.depth, 1) && res.rpm === 0 && near(res.passDepth, 1) && comp && comp.sections.length === 1 && !comp.warnings.length, [tp, comp && comp.warnings]);
  const thick = ws.job.t; ws.job.t = 3;
  const thin = ws.newToolpath('knife', [card.id]);
  check('knife-thin-sheet-through', thin.through === true && near(ws.resolve(thin).depth, 3.3) && near(ws.resolve(thin).passDepth, 3.3), [thin.through, ws.resolve(thin).depth]);
  ws.job.t = thick;
  // other toolpaths are not offered the knife, and the knife toolpath is offered only knives
  const sideText = ws.side.textContent;
  check('knife-settings', /Swivel depth/.test(sideText) && /Corner angle/.test(sideText) && /Blade offset/.test(sideText) && /spindle stays off/i.test(sideText) && !/Spindle speed/.test(sideText) && /Run-in/.test(sideText) && /Overcut/.test(sideText), sideText.slice(-600));
  const knifeSel = [...ws.side.querySelectorAll('.cnc-tp-editor select')].find((s) => [...s.options].some((o) => /knife/i.test(o.textContent)));
  check('knife-picks-knives', !!knifeSel && [...knifeSel.options].every((o) => /knife/i.test(o.textContent)) && knifeSel.options.length >= 2, knifeSel && [...knifeSel.options].map((o) => o.textContent));
  await shot('cnc-knife-settings');
  ws.tpSel = others[0][0].id; ws.refresh(); await wait(250);
  const millSel = ws.side.querySelector('.cnc-tp-editor select');
  check('knife-not-for-milling', !!millSel && ![...millSel.options].some((o) => /knife/i.test(o.textContent)), millSel && millSel.options.length);
  // on its own in the 3D preview
  for (const [t] of others) t.enabled = false;
  ws.tpSel = tp.id; ws.commit(); await wait(250);
  const g = ws.gcode();
  check('knife-job-gcode', !!g && !/^M0?3( |$)/m.test(g.text) && /spindle must stay off/.test(g.text) && g.tools.length === 1, g && g.text.split('\n').slice(0, 14));
  ws.openPreview();
  for (let i = 0; i < 40 && ws.preview.sim.done < ws.preview.events.length; i++) await wait(250);
  let cutCells = 0; for (const v of ws.preview.sim.H) if (v < -0.5) cutCells++;
  check('knife-preview', ws.preview.sim.done === ws.preview.events.length && cutCells > 50, [ws.preview.sim.done, cutCells]);
  ws.preview.slider.value = 450; ws.preview.slider.dispatchEvent(new Event('input')); await wait(400);
  check('knife-preview-shows-knife', ws.preview.view.toolGroup.visible && ws.preview.view.toolGroup.children.length === 2);
  await shot('cnc-knife-preview');
  ws.closePreview();
  // the bit library shows a knife's blade offset in place of a diameter
  C.dialogs.settingsDialog(ws, 'bits'); await wait(150);
  const knifeRow = [...document.querySelectorAll('.cnc-bit-row:not(.head)')].find((r) => r.querySelector('select').value === 'knife');
  check('knife-in-bits', !!knifeRow && /blade offset/.test(knifeRow.textContent) && knifeRow.querySelectorAll('input[type=number]').length === 1, knifeRow && knifeRow.textContent);
  await shot('cnc-knife-bits');
  document.querySelector('.modal-actions .btn-primary').click(); await wait(100);
  // put everything back
  for (const [t, on] of others) t.enabled = on;
  ws.doc.toolpaths = ws.doc.toolpaths.filter((t) => t !== tp); ws.tpSel = null;
  ws.doc.shapes = ws.doc.shapes.slice(0, before); ws.sel = []; ws.commit(); await wait(200);
}
// the other workspaces are untouched
document.querySelector('.btn[data-mode="laser"]').click(); await wait(300);
check('laser-still-works', app.laser.active && !ws.active && getComputedStyle(app.cncRoot).display === 'none' && app.laser.doc.shapes.length === 0);
document.querySelector('.btn[data-mode="workspace-3d"]').click(); await wait(300);
check('3d-still-works', app.viewMode === 'design' && !document.getElementById('app').classList.contains('cnc-mode'));
// G-code imported in the 3D workspace is handed to the workspace of the machine
{
  const enc = (t) => new TextEncoder().encode(t).buffer;
  const dialog = () => { const all = document.querySelectorAll('.modal-backdrop'); return all[all.length - 1] || null; };
  const press = (label) => { const b = dialog() && [...dialog().querySelectorAll('button')].find((x) => x.textContent.trim() === label); if (b) b.click(); return !!b; };
  app.importData([{ name: 'part.cnc', data: enc(router) }]); await wait(250);
  check('gcode-from-3d-asks', !!dialog() && /part\.cnc/.test(dialog().textContent) && app.viewMode === 'design');
  check('gcode-from-3d-button', press('Open in the CNC workspace')); await wait(500);
  check('gcode-from-3d', app.viewMode === 'cnc' && !!dialog() && /part\.cnc/.test(dialog().textContent) && !!dialog().querySelector('canvas.gcode-preview'), app.viewMode);
  press('Cancel'); await wait(150);
  check('gcode-dialogs-closed', !dialog());
}
return { fails, out };
