// The machine from the Design tab of the CNC workspace: the Move the machine tool (a click sends the
// spindle to a spot, the arrow keys jog it) and tracing the job with the spindle off.
//   node tools/run.js --smoke=tools/smoke-cncmove.js [--shots=<folder>]
const app = window.dabble, ws = app.cnc, panel = ws.machinePanel, dev = ws.device;
const L = window.dabbleLib.laser, C = window.dabbleLib.cnc;
const dir = window.__shotDir;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { if (!dir) return; await wait(350); await window.dabbleNative.smokeShot(dir + '/' + name + '.png'); };
const out = {}; const fails = [];
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps;
const key = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const toasts = () => [...document.querySelectorAll('.toast-host > *')].map((t) => t.textContent).join(' | ');
const dialog = () => { const all = document.querySelectorAll('.modal-backdrop'); return all[all.length - 1] || null; };
const press = (label) => { const b = dialog() && [...dialog().querySelectorAll('button')].find((x) => x.textContent.trim() === label); if (b) b.click(); return !!b; };
// a press and release on the drawing at a spot of the job, in mm from XY zero; `slip`: how far the pointer moved in between
const click = (x, y, slip = 0) => {
  const p = ws.toScreen(ws.fromJob([x, y])), r = ws.canvas.getBoundingClientRect();
  const ev = (type, dx) => ws.canvas.dispatchEvent(new PointerEvent(type, { clientX: r.left + p[0] + dx, clientY: r.top + p[1], button: 0, pointerId: 1, bubbles: true, cancelable: true }));
  ev('pointerdown', 0); ev('pointerup', slip);
};
const settle = async () => { await wait(150); await dev.idle(8000); await wait(250); };

app.dashboard.hide();
await wait(300);
document.querySelector('.btn[data-mode="cnc"]').click();
await wait(400);
ws.load(null);
ws.saveCfg({ safeZ: 5, jogFeed: 2000, spindle: 'auto', trace: null });
check('cnc-open', ws.active && ws.mode === 'design');

// ---------------------------------------------------------------- a plate to cut out and a circle to engrave
const plate = L.model.makeRect(0, 50, 50, 100, 60), ring = L.model.makeEllipse(0, 200, 150, 40, 40);
ws.add([plate, ring]);
ws.select([plate.id]); const cutOut = ws.addToolpath('profile');
ws.select([ring.id]); ws.addToolpath('engrave');
ws._compute();
ws.select([plate.id]);
const plateAt = () => JSON.stringify(ws.doc.shapes.find((s) => s.id === plate.id).m);
const home = plateAt();

// ---------------------------------------------------------------- 1. the tool and its bar, before anything is connected
check('tool-button', !!ws.toolBtns.position && /Move the machine/.test(ws.toolBtns.position.title), ws.toolBtns.position && ws.toolBtns.position.title);
ws.toolBtns.position.click(); await wait(60);
check('tool-on', ws.tool === 'position' && ws.propBar.classList.contains('cnc-mb') && ws.toolBtns.position.classList.contains('active'));
const barText = () => ws.propBar.textContent;
check('bar-not-connected', /Not connected/.test(barText()) && [...ws.propBar.querySelectorAll('.btn')].some((b) => b.textContent.trim() === 'Connect') && /Click the drawing/.test(barText()), barText());
check('bar-steps', ws.propBar.querySelectorAll('.cnc-mb-steps .btn').length === 5 && !!ws.propBar.querySelector('input[title="Jog speed"]'));
key('ArrowRight'); await wait(60);
check('key-not-connected', /Connect to the machine first/.test(toasts()) && plateAt() === home, toasts());
ws.traceOnMachine(); await wait(60);
check('trace-not-connected', !dialog() && /Connect button is above the drawing/.test(toasts()), toasts());
// the other tools show the usual bar
ws.setTool('select'); await wait(30);
check('bar-back', !ws.propBar.classList.contains('cnc-mb') && !/Not connected/.test(barText()), barText());

// ---------------------------------------------------------------- 2. connected: the arrow keys jog, and only while the tool is on
check('connect', await panel.connect(new C.GrblSim({ speed: 1e9 })));
await wait(1200);
ws.setTool('position'); await wait(60);
check('bar-connected', ws.mbState.textContent === 'Ready' && /^X 0\.000 {3}Y 0\.000 {3}Z 0\.000$/.test(ws.mbPos.textContent) && [...ws.propBar.querySelectorAll('.btn')].some((b) => b.textContent.trim() === 'Disconnect'), [ws.mbState.textContent, ws.mbPos.textContent]);
// the step chosen in the bar is the one the Machine tab uses
[...ws.propBar.querySelectorAll('.cnc-mb-steps .btn')].find((b) => b.textContent.trim() === '10').click(); await wait(30);
check('step-shared', panel.step === 10 && ws.propBar.querySelector('.cnc-mb-steps .btn.active').textContent.trim() === '10' && panel.stepSeg.querySelector('.btn.active').textContent.trim() === '10', panel.step);
key('ArrowRight'); key('ArrowUp'); key('PageDown');
await settle();
check('key-jog', near(dev.status.mpos[0], 10) && near(dev.status.mpos[1], 10) && near(dev.status.mpos[2], -10) && plateAt() === home, dev.status.mpos);
check('bar-follows', /^X 10\.000 {3}Y 10\.000 {3}Z -10\.000$/.test(ws.mbPos.textContent), ws.mbPos.textContent);
// with the Select tool the same key moves the shape and leaves the machine alone
ws.setTool('select'); ws.select([plate.id]);
key('ArrowRight'); await settle();
check('key-nudges', plateAt() !== home && near(dev.status.mpos[0], 10), [plateAt(), dev.status.mpos]);
ws.undo(); await wait(60);
check('nudge-undone', plateAt() === home);
ws.setTool('position'); await wait(30);
await panel.zero('XYZ'); await wait(500);
check('zero', dev.status.wpos.every((v) => near(v, 0)), dev.status.wpos);

// ---------------------------------------------------------------- 3. a click sends the spindle there, raised to the safe height
check('safe-height', ws.safeHeight() === 5, ws.safeHeight());
click(40, 30); await settle();
check('click-moves', near(dev.status.wpos[0], 40, 0.3) && near(dev.status.wpos[1], 30, 0.3) && near(dev.status.wpos[2], 5), dev.status.wpos);
// a press that slips before the release is not a click
click(120, 90, 30); await settle();
check('drag-ignored', near(dev.status.wpos[0], 40, 0.3) && near(dev.status.wpos[1], 30, 0.3), dev.status.wpos);
// a bit that is higher than the safe height stays up there
await dev.jogTo([null, null, 20], 1000); await settle();
click(100, 80); await settle();
check('click-not-lowered', near(dev.status.wpos[0], 100, 0.3) && near(dev.status.wpos[1], 80, 0.3) && near(dev.status.wpos[2], 20), dev.status.wpos);
// with another tool a click on the drawing does not move the machine
ws.setTool('select'); click(10, 10); await settle();
check('select-click', near(dev.status.wpos[0], 100, 0.3) && near(dev.status.wpos[1], 80, 0.3), dev.status.wpos);
ws.select([]);
ws.setTool('position'); await wait(30);
await shot('cnc-move-tool');

// ---------------------------------------------------------------- 4. what a trace runs along
const lines = ws.traceLines();
const corners = [[50, 50], [150, 50], [150, 110], [50, 110]].map((q) => ws.toJob(q));
const rectLine = lines.shapes.find((l) => l.pts.length === 4), ringLine = lines.shapes.find((l) => l.pts.length > 4);
check('trace-shapes', lines.shapes.length === 2 && !!rectLine && rectLine.closed && corners.every((c) => rectLine.pts.some((q) => near(q[0], c[0]) && near(q[1], c[1]))), lines.shapes.map((l) => l.pts.length));
// the circle keeps its shape with far fewer points than it was drawn with
const mid = ws.toJob([220, 170]);
check('trace-thinned', !!ringLine && ringLine.closed && ringLine.pts.length >= 12 && ringLine.pts.length < 60 && ringLine.pts.every((q) => Math.abs(Math.hypot(q[0] - mid[0], q[1] - mid[1]) - 20) < 0.15), ringLine && ringLine.pts.length);
out.ringPoints = ringLine ? ringLine.pts.length : 0;
// the box is where the middle of the bit goes: the plate and half the bit round it
const rad = cutOut.tool.dia / 2, bx = lines.box[0].pts;
check('trace-box', lines.box.length === 1 && bx.length === 4 && near(Math.min(...bx.map((q) => q[0])), corners[0][0] - rad, 0.05) && near(Math.max(...bx.map((q) => q[0])), Math.max(mid[0] + 20, corners[1][0] + rad), 0.05), bx);
// nothing is switched on: nothing to trace
for (const tp of ws.doc.toolpaths) tp.enabled = false;
ws.commit(); ws._compute();
check('trace-nothing', ws.traceLines() === null);
ws.traceOnMachine(); await wait(60);
check('trace-nothing-said', !dialog() && /nothing to cut yet/.test(toasts()), toasts());
ws.undo(); ws._compute();
check('trace-again', !!ws.traceLines());

// ---------------------------------------------------------------- 5. the trace itself
const sent = [];
const sendAll = dev.sendAll.bind(dev);
dev.sendAll = (list, o) => { sent.push(...list); return sendAll(list, o); };
const run = async (pick) => {
  sent.length = 0;
  const m = ws.traceOnMachine(); await wait(120);
  if (!dialog()) return null;
  const said = dialog().textContent, sels = [...dialog().querySelectorAll('select')];
  if (pick) for (const [i, v] of pick) { sels[i].value = v; sels[i].dispatchEvent(new Event('change')); }
  const after = dialog().textContent;
  press('Start tracing');
  for (let i = 0; i < 200 && (panel.tracing || !sent.length); i++) await wait(30);
  await settle();
  void m;
  return { said, after, follow: [...sels[0].options].map((o) => o.value), height: [...sels[1].options].map((o) => o.textContent) };
};
const xy = (l) => { const m = /^G[01] X(-?[\d.]+) Y(-?[\d.]+)/.exec(l); return m ? [+m[1], +m[2]] : null; };
// the bit is at Z 20, higher than the safe height: it travels to the start, then comes down
await panel.cmd('M3 S1000'); await wait(500);
check('spindle-on', /S/.test(dev.status.acc), dev.status.acc);
let r = await run();
check('dialog', !!r && r.follow.join() === 'shapes,box' && /Z 5 mm/.test(r.height[0]) && /comes down from Z 20 to Z 5 mm/.test(r.said) && /spindle is switched off first/.test(r.said) && /2000 mm\/min/.test(r.said), r);
check('trace-start', sent[0] === 'G90' && sent[1] === 'M5' && /^G0 X/.test(sent[2]) && sent[3] === 'G0 Z5', sent.slice(0, 5));
const moves = sent.map(xy).filter(Boolean);
const want = lines.shapes.reduce((n, l) => n + l.pts.length + 1, 0);
check('trace-lines', moves.length === want && sent.filter((l) => /^G0 X/.test(l)).length === 2 && sent.filter((l) => / Z/.test(l)).length === 1 && sent.filter((l) => /^G1/.test(l)).every((l) => / F2000$/.test(l)), [moves.length, want]);
// every point is on one of the two shapes
const onRect = (q) => (near(q[0], corners[0][0]) || near(q[0], corners[1][0])) || (near(q[1], corners[0][1]) || near(q[1], corners[2][1]));
check('trace-on-shapes', moves.every((q) => onRect(q) || Math.abs(Math.hypot(q[0] - mid[0], q[1] - mid[1]) - 20) < 0.15), moves.slice(0, 6));
check('trace-ended', !panel.tracing && dev.status.state === 'Idle' && near(dev.status.wpos[2], 5) && !/[SC]/.test(dev.status.acc), [dev.status.state, dev.status.wpos, dev.status.acc]);
out.traceLines = sent.length;
// lower than the safe height: raised before it sets off
await dev.jogTo([null, null, 1], 1000); await settle();
r = await run();
check('trace-raised', !!r && /raised from Z 1 to Z 5 mm/.test(r.said) && sent[2] === 'G0 Z5' && /^G0 X/.test(sent[3]) && sent.filter((l) => / Z/.test(l)).length === 1, [r && r.said, sent.slice(0, 5)]);
// a box, at the height the bit is at: no Z move at all, four corners and back to the first
await dev.jogTo([null, null, 12], 1000); await settle();
r = await run([[0, 'box'], [1, 'stay']]);
check('trace-box-stay', !!r && /stays at the height it is at now/.test(r.after) && /half the width of the bit/.test(r.after) && sent.every((l) => !/ Z/.test(l)) && sent.map(xy).filter(Boolean).length === 5 && near(dev.status.wpos[2], 12), [r && r.after, sent]);
// the choices are remembered for the next time
check('trace-remembered', ws.cfg.trace && ws.cfg.trace.what === 'box' && ws.cfg.trace.height === 'stay' && app.settings.cnc.trace.what === 'box', ws.cfg.trace);
ws.traceOnMachine(); await wait(120);
check('trace-reopens', !!dialog() && dialog().querySelectorAll('select')[0].value === 'box' && dialog().querySelectorAll('select')[1].value === 'stay');
await shot('cnc-trace-dialog');
press('Cancel'); await wait(60);
check('trace-cancelled', !dialog());
ws.saveQuiet({ trace: null });

// ---------------------------------------------------------------- 6. Esc: the tool is put away
key('Escape'); await wait(60);
check('esc', ws.tool === 'select' && !ws.propBar.classList.contains('cnc-mb'));

// ---------------------------------------------------------------- 7. the Machine tab: the job from the Design tab, and a file that was opened
ws.sendToMachine(); await wait(400);
check('program-trace', ws.mode === 'machine' && panel.program.trace && panel.program.trace.shapes.length === 2 && panel.program.safe === 5);
sent.length = 0;
panel.traceProgram(); await wait(120);
check('machine-dialog', !!dialog() && [...dialog().querySelectorAll('select')[0].options].length === 2, dialog() && dialog().textContent);
press('Start tracing');
for (let i = 0; i < 200 && (panel.tracing || !sent.length); i++) await wait(30);
await settle();
check('machine-traced', sent.map(xy).filter(Boolean).length === want && near(dev.status.wpos[2], 5), [sent.length, dev.status.wpos]);
// a job that is paused (for a bit change, say) is not traced over
dev.job = { lines: [], next: 0, acked: 0, errors: [], state: 'paused', waiting: null, idleSeen: 0, started: Date.now(), resolve() {} };
sent.length = 0;
const pausedDialog = panel.traceProgram(); await wait(120);
const pausedRun = await panel.trace(panel.program.trace.box, 5);
dev.job = null;
check('paused-job', !pausedDialog && !dialog() && pausedRun === null && !sent.length && /A job is paused/.test(toasts()), [!!dialog(), pausedRun, sent.length, toasts()]);
// a file: only the box, at the height the file itself travels at
panel.loadProgram({ name: 'file.nc', text: 'G21 G90\nG0 Z8\nG0 X10 Y10\nG1 Z-1 F200\nG1 X60 F900\nG1 Y40\nG1 X10\nG1 Y10\nG0 Z8\nG0 X30 Y20\nG1 Z-1 F200\nG1 X40 F900\nG0 Z30\nM5\nM30\n' });
sent.length = 0;
panel.traceProgram(); await wait(120);
check('file-dialog', !!dialog() && [...dialog().querySelectorAll('select')[0].options].map((o) => o.value).join() === 'box' && /Z 8 mm/.test(dialog().querySelectorAll('select')[1].options[0].textContent), dialog() && dialog().textContent);
press('Start tracing');
for (let i = 0; i < 200 && (panel.tracing || !sent.length); i++) await wait(30);
await settle();
const fm = sent.map(xy).filter(Boolean);
check('file-traced', fm.length === 5 && near(fm[0][0], 10) && near(fm[2][0], 60) && near(fm[2][1], 40) && near(dev.status.wpos[2], 8), [sent, dev.status.wpos]);

// ---------------------------------------------------------------- 8. a locked machine is not sent anywhere
dev.sendAll = sendAll;
ws.setMode('design'); await wait(200);
ws.setTool('position'); await wait(30);
await dev.disconnect(); await wait(300);
check('bar-disconnected', /Not connected/.test(barText()) && ws.mbPos.textContent === '', barText());
click(40, 30); await wait(100);
check('click-not-connected', /Connect to the machine first/.test(toasts()));
ws.setTool('select');
ws.load(null);

return { out, fails };
