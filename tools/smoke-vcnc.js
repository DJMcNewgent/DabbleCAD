// Visual CNC check: node tools/run.js --smoke=tools/smoke-vcnc.js --shots=<folder>
const app = window.dabble, ws = app.vcnc;
const L = window.dabbleLib.laser, C = window.dabbleLib.cnc;
const dir = window.__shotDir;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { if (!dir) return; await wait(700); await window.dabbleNative.smokeShot(dir + '/' + name + '.png'); };
const out = {}; const fails = [];
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps;
// wait for the live 3D view to finish carving the current job
const settle = async () => { await wait(250); for (let i = 0; i < 200; i++) { const pv = app.vcnc.preview; if (pv && pv.sim && pv.events && pv.sim.done >= pv.events.length) break; await wait(50); } await wait(60); };
const closeDialogs = () => document.querySelectorAll('.modal-head .btn').forEach((b) => b.click());
closeDialogs();

// ---- the tab
document.querySelector('.btn[data-mode="vcnc"]').click();
await wait(500);
check('tab', document.getElementById('app').classList.contains('vcnc-mode') && ws.active && !app.cnc.active && !app.laser.active);
check('tab-layout', getComputedStyle(app.vcncRoot).display !== 'none' && getComputedStyle(app.cncRoot).display === 'none' && getComputedStyle(document.querySelector('#app > .main')).display === 'none');
check('preview-live', !!ws.preview && ws.preview.open && !!ws.previewEl.querySelector('canvas') && ws.previewEl.getBoundingClientRect().width > 200, ws.previewEl.getBoundingClientRect().width);
check('side-by-side', Math.abs(ws.wrap.getBoundingClientRect().width - ws.previewEl.getBoundingClientRect().width) < 80);
check('empty-hint', /Draw a shape/.test(ws.cutPanel.textContent) && /Nothing to cut/.test(ws.estimate.textContent));

// ---- shapes carry their own cut
const plate = L.model.makeRect(0, 40, 40, 160, 100), pocket = L.model.makeRect(0, 60, 60, 60, 40), hole = L.model.makeEllipse(0, 150, 60, 30, 30);
ws.add([plate, pocket, hole]);
await wait(50);
check('default-cut', ws.cutOf(pocket).mode === 'fill' && near(ws.cutOf(pocket).depth, 3), ws.cutOf(pocket));
ws.select([plate.id]); ws.setCut({ mode: 'outside', depth: ws.job.t });
ws.select([hole.id]); ws.setCut({ mode: 'inside', depth: ws.job.t });
ws.select([pocket.id]); ws.setCut({ depth: 6 });
ws._compute();
const types = ws.doc.toolpaths.map((t) => [t.type, t.side || '', t.depth, !!t.through, t.tabs ? t.tabs.count : 0]);
out.toolpaths = types;
// pockets first, holes next, the part is cut free last
check('derived', JSON.stringify(types) === JSON.stringify([['pocket', '', 6, false, 0], ['profile', 'inside', 18, true, 4], ['profile', 'outside', 18, true, 4]]), types);
check('derived-bit', ws.doc.toolpaths.every((t) => C.gcode.toolKey(t.tool) === C.gcode.toolKey(ws.bit())) && near(ws.bit().dia, 3.175));
check('computed', ws.doc.toolpaths.every((t) => ws.computed.get(t.id) && ws.computed.get(t.id).sections.length), ws.doc.toolpaths.map((t) => (ws.computed.get(t.id) || {}).warnings));
check('estimate', /About \d/.test(ws.estimate.textContent), ws.estimate.textContent);
// two shapes cut the same way share one toolpath
const second = L.model.makeRect(0, 60, 110, 30, 20);
ws.add([second]); ws.select([second.id]); ws.setCut({ depth: 6 }); ws._compute();
check('shared-toolpath', ws.doc.toolpaths.length === 3 && ws.doc.toolpaths[0].shapes.length === 2, ws.doc.toolpaths.map((t) => t.shapes.length));

// ---- the live 3D view really is carved: the pocket floor is 6 mm down, the hole goes right through
await settle();
const stock = ws.stock();
const heightAt = (x, y) => { const sim = ws.preview.sim; return sim.H[Math.round((y - stock.y0) / sim.cell) * sim.nx + Math.round((x - stock.x0) / sim.cell)]; };
const job = (p) => ws.toJob(p);
const hb = L.model.boundsOf([hole]);
// just inside the hole's edge, away from where the tabs are left
out.heights = { pocket: heightAt(...job([90, 80])), hole: Math.min(...[0.3, 1.1, 2.0, 2.9, 4.2, 5.3].map((a) => heightAt(...job([hb.cx + (hb.w / 2 - 1.6) * Math.cos(a), hb.cy + (hb.h / 2 - 1.6) * Math.sin(a)])))), plate: heightAt(...job([120, 120])), outside: heightAt(...job([20, 20])) };
check('carved-pocket', near(out.heights.pocket, -6, 0.05), out.heights);
check('carved-untouched', out.heights.plate === 0 && out.heights.outside === 0, out.heights);
check('carved-through', out.heights.hole < -17.9, out.heights);

// ---- the cut card: dragging the depth slider recarves without filling the undo history
ws.select([pocket.id]); ws._renderVisual();
const slider = ws.cutPanel.querySelector('input[type=range]'), box = ws.cutPanel.querySelector('.vc-depth-row .input');
check('card', !!slider && near(+slider.value, 6) && +slider.max === 18 && ws.cutPanel.querySelector('.vc-mode.on').dataset.mode === 'fill', slider && [slider.value, slider.max]);
const undoDepth = ws.history.length;
slider.value = 10; slider.dispatchEvent(new Event('input', { bubbles: true }));
check('slider-live', near(ws.cutOf(pocket).depth, 10) && ws.history.length === undoDepth && box.value === '10' && /7 passes/.test(ws.cutPanel.textContent), [ws.cutOf(pocket).depth, box.value, ws.cutPanel.textContent]);
slider.dispatchEvent(new Event('change', { bubbles: true }));
await settle();
check('slider-commit', ws.history.length === undoDepth + 1 && near(heightAt(...job([90, 80])), -10, 0.05), heightAt(...job([90, 80])));
ws._renderVisual();
const box2 = ws.cutPanel.querySelector('.vc-depth-row .input');
box2.value = '2+2'; box2.dispatchEvent(new Event('change', { bubbles: true }));
check('depth-sum', near(ws.cutOf(pocket).depth, 4), ws.cutOf(pocket).depth);
ws.undo();
check('undo', near(ws.cutOf(ws.doc.shapes.find((s) => s.id === pocket.id)).depth, 10));
ws.select([pocket.id]); ws._renderVisual();
ws.cutPanel.querySelector('.vc-mode[data-mode="none"]').click();
ws._compute();
check('mode-none', ws.cutOf(ws.selected()[0]).mode === 'none' && ws.doc.toolpaths.length === 3 && ws.doc.toolpaths[0].shapes.length === 1, ws.doc.toolpaths.map((t) => t.shapes.length));
ws.setCut({ mode: 'fill', depth: 6 });
// an open line can only be followed
const line = L.model.makePath ? null : null; void line;

// ---- material: changes the speeds and the look, and you can add your own
const feedIn = (key) => { ws.job.material = key; return ws.feeds().feed; };
const soft = feedIn('softwood'), alu = feedIn('aluminium');
check('material-effect', alu < soft / 2 && Object.keys(C.tooldb.MATERIALS).length >= 25, [soft, alu, Object.keys(C.tooldb.MATERIALS).length]);
ws.job.material = 'softwood'; ws.commit();
ws.matBtn.click(); await wait(200);
check('material-dialog', document.querySelectorAll('.vc-card').length >= 25 && document.querySelector('.vc-card.on').dataset.material === 'softwood', document.querySelectorAll('.vc-card').length);
await shot('vc-material');
document.querySelector('.vc-card[data-material="walnut"]').click(); await wait(100);
check('material-pick', ws.job.material === 'walnut' && /Walnut/.test(ws.matBtn.textContent), ws.matBtn.textContent);
closeDialogs();
ws.saveCfg({ materials: { mine1: { name: 'Test resin', color: '#3366cc', feed: 900, doc: 0.2, rpm: 15000, plunge: 0.25 } } });
check('custom-material', C.tooldb.MATERIALS.mine1 && C.tooldb.MATERIALS.mine1.custom === true && app.settings.cnc.materials.mine1.name === 'Test resin');
ws.job.material = 'mine1'; ws.commit();
const mineFeed = ws.feeds();
check('custom-material-used', mineFeed.feed < soft && near(mineFeed.passDepth, 3.175 * 0.2, 0.02), mineFeed);
// the regular CNC tab sees the same materials and bits
app.setViewMode('cnc'); await wait(300);
check('shared-with-cnc', !!app.cnc.cfg.materials && app.cnc.cfg.materials.mine1.name === 'Test resin');
app.setViewMode('vcnc'); await wait(300);
ws.saveCfg({ materials: {} });
check('custom-material-removed', !C.tooldb.MATERIALS.mine1);
ws.job.material = 'softwood'; ws.commit();

// ---- bit: every cut uses it; a bigger bit is faster, a V-bit carves
ws.bitBtn.click(); await wait(200);
// (a drag knife is not offered here: it does not carve a model)
  check('bit-dialog', document.querySelectorAll('.vc-card').length === ws.bits().filter((b) => b.type !== 'knife').length && ws.bits().length >= 30 && ![...document.querySelectorAll('.vc-card')].some((c) => /knife/i.test(c.textContent)), [document.querySelectorAll('.vc-card').length, ws.bits().length]);
await shot('vc-bit');
[...document.querySelectorAll('.vc-card')].find((c) => c.dataset.bit === '1/4" end mill').click(); await wait(100);
closeDialogs();
ws._compute();
check('bit-pick', near(ws.bit().dia, 6.35) && ws.doc.toolpaths.every((t) => near(t.tool.dia, 6.35)) && /1\/4/.test(ws.bitBtn.textContent), ws.bitBtn.textContent);
check('bit-effect', ws.feeds().feed > mineFeed.feed);
ws.job.bit = ws.bits().find((b) => b.type === 'vbit'); ws.commit(); ws._compute();
check('vbit-carves', ws.doc.toolpaths[0].type === 'vcarve' && near(ws.doc.toolpaths[0].flatDepth, 6), ws.doc.toolpaths.map((t) => t.type));
ws.job.bit = ws.bits().find((b) => b.name === '1/8" end mill'); ws.commit();

// ---- your own speeds
ws.cutBtn.click(); await wait(150);
check('cut-dialog', /Automatic for/.test(document.querySelector('.modal').textContent));
closeDialogs();
ws.job.cutSettings = { auto: false, feed: 777, plunge: 222, rpm: 9000, passDepth: 1, stepover: 1 }; ws.commit(); ws._compute(); await wait(60);
const res = ws.resolve(ws.doc.toolpaths[0]);
check('own-speeds', res.feed === 777 && res.passDepth === 1 && /Your own speeds/.test(ws.cutBtn.textContent), [res.feed, res.passDepth]);
ws.job.cutSettings = { auto: true }; ws.commit(); ws._compute();

// ---- G-code and the hand-over to the Machine screen
const g = ws.gcode(true);
check('gcode', !!g && /G1 /.test(g.text) && near(-g.stats.deepest, 18.3, 0.01) && g.tools.length === 1, g && [g.stats.deepest, g.tools.length]);
await shot('vc-main');
document.querySelector('.vc-carve').click(); await wait(200);
const send = [...document.querySelectorAll('.modal .btn')].find((b) => /Send to the machine/.test(b.textContent));
check('carve-dialog', !!send && send.classList.contains('disabled') && document.querySelectorAll('.vc-check input').length === 4);
await shot('vc-carve');
document.querySelectorAll('.vc-check input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new Event('change')); });
check('carve-ready', !send.classList.contains('disabled'));
send.click(); await wait(500);
check('carve-sent', app.viewMode === 'cnc' && app.cnc.mode === 'machine' && !!app.cnc.machinePanel.program && /G1 /.test(app.cnc.machinePanel.program.text || ''), [app.viewMode, app.cnc.mode]);
app.cnc.setMode('design');
app.setViewMode('vcnc'); await wait(300);

// ---- saved with the design, and kept apart from the CNC tab's own drawing
const saved = window.dabbleLib.doc.deserializeDoc(window.dabbleLib.doc.serializeDoc({ ...app.editor.doc, vcnc: ws.getDoc() }));
check('saved', saved.vcnc.shapes.length === 4 && saved.vcnc.shapes.find((s) => s.id === plate.id).cut.mode === 'outside' && saved.vcnc.job.bit.name === '1/8" end mill');
check('cnc-untouched', app.cnc.doc.shapes.length === 0);
await ws.openInCnc(); await wait(400);
check('open-in-cnc', app.viewMode === 'cnc' && app.cnc.doc.shapes.length === 4 && app.cnc.doc.toolpaths.length === 3 && app.cnc.doc.toolpaths.every((t) => /^tp/.test(t.id)), [app.cnc.doc.shapes.length, app.cnc.doc.toolpaths.map((t) => t.id)]);
app.setViewMode('vcnc'); await wait(300);
ws.load(saved.vcnc); await settle();
check('reload', ws.doc.shapes.length === 4 && near(ws.cutOf(ws.doc.shapes.find((s) => s.id === pocket.id)).depth, 6) && near(ws.preview.sim.H[Math.round((ws.toJob([90, 80])[1] - ws.stock().y0) / ws.preview.sim.cell) * ws.preview.sim.nx + Math.round((ws.toJob([90, 80])[0] - ws.stock().x0) / ws.preview.sim.cell)], -6, 0.05));
// a new design starts with a clean piece of material
await app.newDesign(); await settle();
check('new-design', app.viewMode === 'vcnc' && ws.doc.shapes.length === 0 && ws.preview.sim.H.every((v) => v === 0));
// keys: the drawing shortcuts work, and Ctrl+K opens the search here too
ws.add([L.model.makeRect(0, 10, 10, 20, 20)]);
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
check('key-delete', ws.doc.shapes.length === 0, ws.doc.shapes.length);
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); await wait(50);
check('key-palette', !!document.querySelector('.palette'));
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
app.setViewMode('design');
check('back-to-3d', !ws.active && getComputedStyle(app.vcncRoot).display === 'none');

return { out, fails };
