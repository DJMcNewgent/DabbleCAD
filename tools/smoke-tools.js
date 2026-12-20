// Space evenly, Align to face, Snap to point, Local axes, Silhouette, Favourite shapes and the
// plane cut that is placed in the view.
//   node tools/run.js --smoke=tools/smoke-tools.js [--shots=<folder>]
const app = window.dabble, ed = app.editor, vp = app.viewport, cv = vp.canvas;
const lib = window.dabbleLib;
const { THREE } = lib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const r3 = (v) => +v.toFixed(3);
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const reset = () => { for (const n of ed.doc.nodes) { n.locked = false; n.hidden = false; } ed.selectAll(); ed.deleteSelection(); };
const shot = async (name) => { if (window.__shotDir) { for (const el of document.querySelectorAll('.toast')) el.remove(); vp.renderNow(); await wait(500); await window.dabbleNative.smokeShot(window.__shotDir + '/' + name + '.png'); } };
const wb = (n) => ed.bounds([ed.node(n.id)], true);
const span = (b) => [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map(r3);
const mid = (b) => [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2].map(r3);
const vec = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const scr = (v) => { const p = vp.project(Array.isArray(v) ? vec(v) : v, {}); const r = cv.getBoundingClientRect(); return { clientX: r.left + p.x, clientY: r.top + p.y }; };
const press = (el, type, at, extra = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, ...at, ...extra }));
const click = (at) => { press(cv, 'pointerdown', at); press(cv, 'pointerup', at); };
const centreOf = (el) => { const r = el.getBoundingClientRect(); return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; };
const shown = (el) => !!el && el.style.display !== 'none' && getComputedStyle(el).display !== 'none';
const tool = (label) => app.moreToolItems().find((it) => it && it.label === label);
const solidInfo = (n) => lib.solid.inspectSolid(lib.geometry.getGeometry(ed.node(n.id)).toNonIndexed());
const volume = (n) => ed.measureNodes([ed.node(n.id)]).volume;
const step = () => (ed.snap > 0 ? ed.snap : 1);
// the middle of a shape's top face (its own top, wherever it has been turned to), in the world
const topOf = (n) => {
  const g = lib.geometry.getGeometry(ed.node(n.id)); g.computeBoundingBox();
  const b = g.boundingBox;
  return new THREE.Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z).applyMatrix4(lib.doc.mat4(ed.node(n.id).matrix));
};
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);
if (lib.i18n.language() !== 'en') { await lib.i18n.setLanguage('en'); await wait(300); } // the checks read the English wording
reset();
if (ed.localAxes) app.setLocalAxes(false);
try { localStorage.removeItem('dabble.favourites'); } catch { /* no storage */ }
app.shapes.favourites = []; app.shapes.render();
vp.home(); await wait(700);

// ---------------------------------------------------------------- 1. space evenly
{
  const a = add('box', -40, 0), b = add('box', 13, 0), c = add('box', 50, 0);
  ed.select([a.id, b.id, c.id]);
  const h0 = ed.history.index;
  check('gaps-before', near(ed.gaps('x')[0], 33) && near(ed.gaps('x')[1], 17), ed.gaps('x'));
  check('spread-ok', !!ed.distribute('x'));
  check('spread-even', near(ed.gaps('x')[0], 25) && near(ed.gaps('x')[1], 25), ed.gaps('x'));
  check('spread-ends-stay', near(mid(wb(a))[0], -40) && near(mid(wb(c))[0], 50) && near(mid(wb(b))[0], 5), [mid(wb(a)), mid(wb(b)), mid(wb(c))]);
  check('spread-one-step', ed.history.index === h0 + 1);
  ed.undo();
  check('spread-undo', near(mid(wb(b))[0], 13), mid(wb(b)));
  // shapes of different sizes: the gaps are equal, not the middles
  ed.select([b.id]); ed.setSize('x', 40); ed.select([a.id, b.id, c.id]);
  ed.distribute('x');
  const g = ed.gaps('x');
  check('spread-sizes', near(g[0], g[1]) && near(span(wb(b))[0], 40), g);
  // trying it out leaves nothing behind
  ed.select([b.id]); ed.setPosition('x', -20); ed.select([a.id, b.id, c.id]);
  const before = mid(wb(b)), h1 = ed.history.index;
  const back = ed.distribute('x', true);
  check('spread-preview-moves', !near(mid(wb(b))[0], before[0]));
  back();
  check('spread-preview-back', near(mid(wb(b))[0], before[0]) && ed.history.index === h1);
  // along Y and Z
  ed.select([a.id]); ed.setPosition('y', -60); ed.setPosition('z', 0);
  ed.select([b.id]); ed.setPosition('y', -30); ed.setPosition('z', 21);
  ed.select([c.id]); ed.setPosition('y', 40); ed.setPosition('z', 70);
  ed.select([a.id, b.id, c.id]);
  ed.distribute('y'); ed.distribute('z');
  check('spread-y', near(ed.gaps('y')[0], ed.gaps('y')[1]), ed.gaps('y'));
  check('spread-z', near(ed.gaps('z')[0], ed.gaps('z')[1]) && near(ed.gaps('z')[0], 15), ed.gaps('z'));
  // two shapes cannot be spaced; a locked one in the middle stays where it is
  ed.select([a.id, c.id]);
  check('spread-needs-three', ed.distribute('x') === null);
  ed.select([b.id]); ed.setPosition('x', 0); const held = mid(wb(b)); ed.toggleLock();
  ed.select([a.id, b.id, c.id]);
  ed.distribute('x');
  check('spread-locked-stays', near(mid(wb(b))[0], held[0]), [mid(wb(b)), held]);
  ed.select([b.id]); ed.toggleLock();

  // the buttons in the Align tool: three of them with three shapes selected, none with two
  ed.select([b.id]); ed.setPosition('x', -25);
  ed.select([a.id, b.id, c.id]); ed.setTool('align'); vp.renderNow(); await wait(80);
  const btns = [...document.querySelectorAll('.gz-spread')];
  check('spread-buttons', btns.length === 3 && btns.every(shown), btns.map(shown));
  const bx = document.querySelector('.gz-spread-x'), was = mid(wb(b)), h2 = ed.history.index;
  bx.dispatchEvent(new PointerEvent('pointerenter', {}));
  check('spread-hover-shows', !near(mid(wb(b))[0], was[0]), mid(wb(b)));
  bx.dispatchEvent(new PointerEvent('pointerleave', {}));
  check('spread-hover-ends', near(mid(wb(b))[0], was[0]) && ed.history.index === h2, mid(wb(b)));
  await shot('spread-buttons');
  bx.dispatchEvent(new PointerEvent('pointerenter', {}));
  bx.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  check('spread-click-keeps', near(ed.gaps('x')[0], ed.gaps('x')[1]) && ed.history.index === h2 + 1, ed.gaps('x'));
  ed.select([a.id, c.id]); ed.setTool('align'); vp.renderNow(); await wait(80);
  check('spread-buttons-two', [...document.querySelectorAll('.gz-spread')].every((el) => !shown(el)));
  ed.setTool('select');
  app.spaceEvenly('x'); // (two selected: only a hint is shown)
  reset();
}

// ---------------------------------------------------------------- 2. align to face
{
  const a = add('box', -40, 0), b = add('cylinder', 30, 10);
  ed.select([b.id]); ed.setSize('z', 30); ed.rotateSelection('x', 25); ed.dropToWorkplane();
  ed.clearSelection();
  vp.fit(ed.worldBounds()); await wait(700);
  // the faces that are clicked: the top of the box and the (tilted) top of the cylinder
  const topA = topOf(a), topB = topOf(b);
  const hitA = ed.pickNode(scr(topA)), hitB = ed.pickNode(scr(topB));
  check('faces-seen', hitA && hitB && hitA.node.id === a.id && hitB.node.id === b.id && hitA.normal.z > 0.99 && hitB.normal.z > 0.8, [hitA && hitA.normal.toArray(), hitB && hitB.normal.toArray()]);
  const nB = hitB.normal.clone();
  const h0 = ed.history.index;
  const run = tool('Align to face…').onClick();
  await wait(50);
  check('face-tool-asks', ed.tool === 'pick' && /Align to face/.test(app.banner.textContent), app.banner.textContent);
  // the face under the pointer lights up
  press(cv, 'pointermove', scr(topA), { buttons: 0 });
  check('face-lights-up', !!ed._faceHL && ed._faceHL.group.visible);
  click(scr(topA)); await wait(30);
  check('face-first', ed.tool === 'pick' && /1 of 2/.test(app.banner.textContent), app.banner.textContent);
  click(scr(topB));
  const ok = await run;
  check('face-done', ok === true && ed.tool === 'select' && !ed._faceHL.group.visible, ok);
  // the top of the box now lies on the top of the cylinder: its own Z points against that face
  const zA = new THREE.Vector3().setFromMatrixColumn(lib.doc.mat4(ed.node(a.id).matrix), 2).normalize();
  check('face-normals-meet', zA.distanceTo(nB.clone().negate()) < 1e-6, [zA.toArray(), nB.toArray()]);
  check('face-middles-meet', topOf(a).distanceTo(topB) < 0.02, [topOf(a).toArray().map(r3), topB.toArray().map(r3)]);
  check('face-size-kept', near(volume(a), 8000, 1) && ed.selection.has(a.id) && ed.selection.size === 1, [volume(a), [...ed.selection]]);
  check('face-one-step', ed.history.index === h0 + 1);
  await shot('align-to-face');
  ed.undo();
  check('face-undo', near(mid(wb(a))[0], -40) && near(wb(a).min.z, 0), mid(wb(a)));

  // a second shape selected with the first goes along, as one piece
  const c = add('box', -40, 40);
  ed.select([a.id, c.id]);
  const apart = () => vec(mid(wb(a))).distanceTo(vec(mid(wb(c))));
  const d0 = apart();
  check('face-pair', ed.mateFaces(ed.pickNode(scr(topA)), ed.pickNode(scr(topB))) === true);
  check('face-pair-together', near(apart(), d0, 1e-3) && ed.selection.size === 2, [apart(), d0]);
  ed.undo();
  // a locked shape is not moved, and a click on nothing first ends the tool
  ed.select([a.id]); ed.toggleLock(); ed.clearSelection();
  const at0 = mid(wb(a));
  const run2 = lib.printui.alignFaceTool(app);
  await wait(30); click(scr(topA));
  check('face-locked', (await run2) === false && near(mid(wb(a))[0], at0[0]) && ed.tool === 'select');
  ed.select([a.id]); ed.toggleLock(); ed.clearSelection();
  const run3 = lib.printui.alignFaceTool(app);
  await wait(30); click(scr([0, -30, 0]));
  check('face-empty-first', (await run3) === false && ed.tool === 'select');
  // Esc gives up
  const run4 = lib.printui.alignFaceTool(app);
  await wait(30); ed.setTool('select');
  check('face-esc', (await run4) === false);
  reset();
}

// ---------------------------------------------------------------- 3. snap to point
{
  const a = add('box', -40, 0), b = add('box', 30, 20);
  ed.select([b.id]); ed.setSize('z', 35); ed.clearSelection();
  vp.fit(ed.worldBounds()); await wait(700);
  // corners that face the viewer: the top corner of each box nearest the camera
  const cam = vp.camera.getWorldPosition(new THREE.Vector3());
  const nearest = (n) => { const bb = wb(n); let best = null; for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) { const v = new THREE.Vector3(x, y, bb.max.z); if (!best || v.distanceTo(cam) < best.distanceTo(cam)) best = v; } return best; };
  const ca = nearest(a), cb = nearest(b), start = vec(mid(wb(a)));
  // a click a little way in from the corner still takes the corner
  const inFrom = (corner, n) => { const m = vec(mid(wb(n))); m.z = corner.z; return corner.clone().lerp(m, 0.03); };
  const where = () => ca.clone().add(vec(mid(wb(a))).sub(start));
  const h0 = ed.history.index, rot0 = ed.node(a.id).matrix.slice(0, 12);
  const run = tool('Snap to point…').onClick();
  await wait(50);
  check('point-tool-asks', ed.tool === 'pick' && /Snap to point/.test(app.banner.textContent), app.banner.textContent);
  click(scr(inFrom(ca, a))); await wait(30);
  click(scr(inFrom(cb, b)));
  check('point-done', (await run) === true);
  check('point-corner-on-corner', where().distanceTo(cb) < 1e-3, [where().toArray().map(r3), cb.toArray().map(r3)]);
  check('point-not-turned', ed.node(a.id).matrix.slice(0, 12).every((v, i) => near(v, rot0[i], 1e-9)));
  check('point-one-step', ed.history.index === h0 + 1);
  ed.undo();
  // on to the workplane: the second click may be on the grid
  const run2 = lib.printui.snapPointTool(app);
  await wait(30); click(scr(inFrom(ca, a))); await wait(30); click(scr([0, -25, 0]));
  check('point-to-workplane', (await run2) === true);
  check('point-on-workplane', near(where().z, 0, 1e-3) && Math.hypot(where().x, where().y + 25) < 1.01, where().toArray().map(r3));
  reset();
}

// ---------------------------------------------------------------- 4. local axes
{
  vp.home(); await wait(600);
  const a = add('box', 0, 0);
  ed.select([a.id]); ed.setSize('x', 40); ed.setSize('z', 10); ed.rotateSelection('z', 30);
  const c30 = Math.cos(Math.PI / 6), s30 = Math.sin(Math.PI / 6);
  const own = () => span(ed.bounds([ed.node(a.id)]));
  check('world-box', !ed.own && near(own()[0], 40 * c30 + 20 * s30, 0.01), own());
  const btn = document.querySelector('.gridbar .btn-axes');
  check('axes-button', !!btn && !btn.classList.contains('active'));
  btn.click();
  check('axes-on', ed.localAxes && ed.own && !ed.ownTilted && btn.classList.contains('active') && app.settings.localAxes === true);
  check('own-box', near(own()[0], 40) && near(own()[1], 20) && near(own()[2], 10), own());
  vp.renderNow(); await wait(80);
  check('own-labels', app.gizmo.labels.x.el.textContent === '40' && app.gizmo.labels.y.el.textContent === '20', [app.gizmo.labels.x.el.textContent, app.gizmo.labels.y.el.textContent]);
  check('own-status', /40 × 20 × 10/.test(app.status.textContent), app.status.textContent);
  await shot('local-axes');
  // the arrow keys move it along its own length
  const p0 = mid(wb(a));
  ed.nudge(1, 0, 0);
  const p1 = mid(wb(a));
  check('own-nudge', near(p1[0] - p0[0], c30 * step(), 0.002) && near(p1[1] - p0[1], s30 * step(), 0.002), [p1[0] - p0[0], p1[1] - p0[1]]);
  // a typed size makes it longer along itself: it is not skewed, as it would be along the workplane's X
  ed.setSize('x', 60);
  const m = ed.node(a.id).matrix;
  const dot = m[0] * m[4] + m[1] * m[5] + m[2] * m[6];
  check('own-resize', near(own()[0], 60) && near(own()[1], 20) && Math.abs(dot) < 1e-9, [own(), dot]);
  // the position is still a place on the workplane
  ed.setPosition('x', 5);
  check('own-position', near(ed.planeBounds([ed.node(a.id)]).min.x, 5) && near(wb(a).min.x, 5), wb(a).min.x);
  await wait(60);
  const rows = [...document.querySelectorAll('.xyz')];
  const posX = rows[1] && rows[1].querySelector('input.ax-x'), sizeX = rows[2] && rows[2].querySelector('input.ax-x');
  check('own-fields', posX && sizeX && posX.value === '5' && sizeX.value === '60', [posX && posX.value, sizeX && sizeX.value]);
  check('own-note', !!document.querySelector('.insp-own'));
  // a new shape still lands square on the workplane
  const fresh = add('box', 60, 60);
  check('own-new-shape', near(mid(wb(fresh))[0], 60) && near(mid(wb(fresh))[1], 60) && near(wb(fresh).min.z, 0) && !ed.own && !document.querySelector('.insp-own'), mid(wb(fresh)));
  // two shapes turned the same way share their axes; turned differently, the workplane's are used
  ed.rotateSelection('z', 30);
  ed.select([a.id, fresh.id]);
  check('own-pair', ed.own === true);
  ed.select([fresh.id]); ed.rotateSelection('z', 20); ed.select([a.id, fresh.id]);
  check('own-pair-differs', ed.own === false);
  // a quarter turn is no angle at all
  ed.select([fresh.id]); ed.rotateSelection('z', 40);
  check('own-quarter-turn', ed.own === false && near(span(ed.bounds([ed.node(fresh.id)]))[0], 20), span(ed.bounds([ed.node(fresh.id)])));
  ed.deleteSelection();
  // the ruler measures along the workplane: its numbers are put away while the box stands along the shape
  ed.select([a.id]); ed.ruler = { x: -50, y: -50 }; app.gizmo.refresh(); vp.renderNow(); await wait(60);
  check('own-ruler-hidden', ed.own && !shown(app.gizmo.labels.rx.el));
  app.setLocalAxes(false); vp.renderNow(); await wait(60);
  check('world-ruler-shown', shown(app.gizmo.labels.rx.el) && !ed.own && ed.frame.equals(ed.plane));
  ed.ruler = null; app.setLocalAxes(true);
  // a typed angle after a turn: the second value replaces the first, it is not added to it
  const nodes = ed.movableNodes(), start = ed.startMatrices(nodes), cen = ed.bounds(nodes).getCenter(new THREE.Vector3());
  const ang = () => { const e = ed.node(a.id).matrix; return Math.atan2(e[1], e[0]) * 180 / Math.PI; };
  const a0 = ang();
  app.gizmo._openRotateBox('z', nodes, start, cen, 0);
  const st = app.gizmo.rotEdit;
  st.input.value = '10'; st.apply();
  st.input.value = '25'; st.apply();
  check('own-typed-angle', near(ang() - a0, 25, 1e-6), ang() - a0);
  app.gizmo._closeRotateBox(false);
  // tilted off the workplane: the height above it is not shown along the shape's axes, and Drop still works
  ed.rotateSelection('x', 25);
  check('own-tilted', ed.own && ed.ownTilted);
  vp.renderNow(); await wait(60);
  check('own-no-elevation', !shown(app.gizmo.labels.e.el));
  ed.setPosition('z', 12);
  check('own-height', near(wb(a).min.z, 12), wb(a).min.z);
  ed.dropToWorkplane();
  check('own-drop', near(wb(a).min.z, 0, 1e-6), wb(a).min.z);
  // the lift arrow of a tilted shape raises it along its own Z
  const z0 = mid(wb(a)); ed.nudge(0, 0, 4); const z1 = mid(wb(a));
  const up = new THREE.Vector3(0, 0, 1).transformDirection(ed.frame);
  check('own-lift', near(z1[0] - z0[0], 4 * step() * up.x, 0.003) && near(z1[1] - z0[1], 4 * step() * up.y, 0.003) && near(z1[2] - z0[2], 4 * step() * up.z, 0.003) && up.z < 0.95, [z0, z1, up.toArray()]);
  // undo follows the shape back, and turning it off gives the workplane's axes again
  ed.undo(); ed.undo(); ed.undo(); ed.undo();
  check('own-undo', ed.own && !ed.ownTilted);
  btn.click();
  check('axes-off', !ed.localAxes && !ed.own && ed.frame.equals(ed.plane) && app.settings.localAxes === false && !btn.classList.contains('active'));
  reset();
}

// ---------------------------------------------------------------- 5. silhouette
{
  const a = add('box', 0, 0), b = add('box', 12, 8);
  ed.select([a.id, b.id]);
  const m = tool('Silhouette…').onClick();
  check('sil-dialog', !!m && !!m.el.__tool);
  const h0 = ed.history.index;
  await m.el.__tool.run();
  const plate = ed.doc.nodes.find((n) => n.name === 'Silhouette');
  check('sil-made', !!plate && plate.kind === 'extrusion' && ed.history.index === h0 + 1 && !m.el.isConnected);
  // two overlapping 20 mm squares, 12 and 8 apart: 400 + 400 - 8 * 12 of area, 2 mm thick, under the lifted boxes
  check('sil-area', near(volume(plate), (800 - 96) * 2, 2), volume(plate));
  check('sil-place', near(wb(plate).min.x, -10, 0.01) && near(wb(plate).max.x, 22, 0.01) && near(wb(plate).min.y, -10, 0.01) && near(wb(plate).max.y, 18, 0.01) && near(wb(plate).min.z, 0) && near(wb(plate).max.z, 2), [wb(plate).min.toArray(), wb(plate).max.toArray()]);
  check('sil-lifted', near(wb(a).min.z, 2) && near(wb(b).min.z, 2) && ed.selection.size === 3, [wb(a).min.z, ed.selection.size]);
  check('sil-solid', solidInfo(plate).closed && solidInfo(plate).parts === 1, solidInfo(plate));
  await shot('silhouette');
  ed.undo();
  check('sil-undo', !ed.doc.nodes.some((n) => n.name === 'Silhouette') && near(wb(a).min.z, 0));
  reset();
  // a tube: with the openings filled it is a disc, without it a ring; wider all round it grows by that much
  const t = add('tube', 0, 0);
  const across = span(wb(t))[0], disk = Math.PI * across * across / 4;
  const disc = lib.printui.addSilhouette(ed, [ed.node(t.id)], { thickness: 3, where: 'inside' });
  check('sil-inside', near(wb(t).min.z, 0) && near(wb(disc).min.z, 0) && near(wb(disc).max.z, 3));
  check('sil-filled', Math.abs(volume(disc) - disk * 3) / (disk * 3) < 0.02, [volume(disc), disk * 3]);
  const ring = lib.printui.addSilhouette(ed, [ed.node(t.id)], { thickness: 3, where: 'inside', fill: false });
  check('sil-open', volume(ring) < volume(disc) * 0.95 && solidInfo(ring).closed && solidInfo(ring).genus === 1, [volume(ring), volume(disc), solidInfo(ring)]);
  const wide = lib.printui.addSilhouette(ed, [ed.node(t.id)], { thickness: 1, grow: 4, where: 'inside' });
  check('sil-wider', near(span(wb(wide))[0], across + 8, 0.05) && near(span(wb(wide))[1], across + 8, 0.05), span(wb(wide)));
  // a locked shape is not lifted: the plate goes beneath it
  ed.select([t.id]); ed.toggleLock();
  const low = lib.printui.addSilhouette(ed, [ed.node(t.id)], { thickness: 2, where: 'under' });
  check('sil-locked', near(wb(t).min.z, 0) && near(wb(low).max.z, 0) && near(wb(low).min.z, -2), [wb(t).min.z, wb(low).min.z]);
  reset();
  // a shape that stands at an angle: the outline is what is seen from above
  const c = add('box', 0, 0);
  ed.select([c.id]); ed.rotateSelection('z', 45);
  const turned = lib.printui.addSilhouette(ed, [ed.node(c.id)], { thickness: 2 });
  check('sil-turned', near(span(wb(turned))[0], 20 * Math.SQRT2, 0.01) && near(volume(turned), 800, 1), [span(wb(turned)), volume(turned)]);
  reset();
}

// ---------------------------------------------------------------- 6. favourite shapes
{
  const panel = app.shapes;
  const pipe = CATALOG.find((c) => c.name === 'Bent Pipe');
  const pick = (value) => { panel.select.value = value; panel.select.dispatchEvent(new Event('change')); };
  const tileOf = (name) => [...panel.grid.querySelectorAll('.shape-tile')].find((el) => el.getAttribute('aria-label') === name);
  check('fav-category', panel.select.options[0].value === 'fav');
  pick('fav');
  check('fav-empty', !!panel.grid.querySelector('.side-empty') && !panel.grid.querySelector('.shape-tile'));
  pick('basic');
  const star = tileOf('Cylinder') && tileOf('Cylinder').querySelector('.shape-fav');
  check('fav-star', !!star && !star.classList.contains('on'));
  // the star does not pick the shape up
  star.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
  star.click();
  window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  check('fav-added', panel.isFavourite('cylinder') && !ed.placing && ed.tool !== 'place' && JSON.parse(localStorage.getItem('dabble.favourites')).includes('cylinder'), localStorage.getItem('dabble.favourites'));
  const lit = tileOf('Cylinder').querySelector('.shape-fav');
  check('fav-star-on', lit.classList.contains('on') && lit.getAttribute('aria-pressed') === 'true');
  panel.toggleFavourite(pipe.id);
  pick('fav');
  const names = [...panel.grid.querySelectorAll('.shape-tile')].map((el) => el.getAttribute('aria-label'));
  check('fav-listed', names.length === 2 && names[0] === 'Cylinder' && names[1] === 'Bent Pipe', names);
  await wait(400);
  await shot('favourites');
  // a new panel (the next start) opens on them
  const next = new panel.constructor(ed, document.createElement('div'), app);
  check('fav-kept', next.category === 'fav' && next.entries().length === 2, next.category);
  panel.grid.querySelector('.shape-fav').click();
  check('fav-removed', !panel.isFavourite('cylinder') && panel.grid.querySelectorAll('.shape-tile').length === 1);
  panel.toggleFavourite(pipe.id);
  check('fav-none', panel.favourites.length === 0 && localStorage.getItem('dabble.favourites') === '[]');
  pick('basic');
}

// ---------------------------------------------------------------- 7. plane cut placed in the view
{
  vp.home(); await wait(600);
  const cut = app.cutter, root = document.getElementById('app');
  ed.clearSelection();
  check('cut-needs-shape', cut.open() === false && !cut.on);
  const a = add('box', 0, 0);
  ed.select([a.id]);
  check('cut-open', app.meshPanel.planeCut() === true && cut.on && ed.disabled && root.classList.contains('cutting') && cut.bar.classList.contains('open'));
  vp.renderNow(); await wait(80);
  check('cut-handles', shown(cut.moveEl) && cut.tiltEl.every(shown) && !shown(document.querySelector('.gizmo-layer:not(.cut-layer)')));
  check('cut-plane-middle', near(cut.plane().d, 10) && near(cut.plane().normal[2], 1), cut.plane());
  check('cut-banner', /plane/i.test(app.banner.textContent) || !shown(app.banner), app.banner.textContent);
  await shot('plane-cut');
  // sliding it by its handle
  const p = centreOf(cut.moveEl), p2 = { clientX: p.clientX, clientY: p.clientY - 40 };
  press(cut.moveEl, 'pointerdown', p); press(cut.moveEl, 'pointermove', p2); press(cut.moveEl, 'pointerup', p2);
  check('cut-slides', cut.offset > 1 && near(cut.offset / step(), Math.round(cut.offset / step()), 1e-6) && near(+cut.fields.offset.value, cut.offset, 0.006), cut.offset);
  // tilting it by a handle: the direction stays a unit, and the numbers follow
  vp.renderNow(); await wait(80);
  const q = centreOf(cut.tiltEl[0]), q2 = { clientX: q.clientX, clientY: q.clientY - 50 };
  press(cut.tiltEl[0], 'pointerdown', q); press(cut.tiltEl[0], 'pointermove', q2); press(cut.tiltEl[0], 'pointerup', q2);
  const tilt = cut.tilts();
  check('cut-tilts', near(cut.n.length(), 1, 1e-9) && cut.n.z < 0.9999 && (Math.abs(tilt[0]) > 0.5 || Math.abs(tilt[1]) > 0.5) && +cut.fields.t1.value === tilt[0] && +cut.fields.t2.value === tilt[1], [cut.n.toArray(), tilt]);
  await shot('plane-cut-tilted');
  // typed numbers
  cut.set({ axis: 'z', tilt: [20, -15] });
  check('cut-typed-tilt', near(cut.tilts()[0], 20, 0.011) && near(cut.tilts()[1], -15, 0.011) && near(cut.offset, 0), cut.tilts());
  cut.fields.offset.value = '4'; cut.fields.offset.dispatchEvent(new Event('change'));
  check('cut-typed-offset', near(cut.offset, 4), cut.offset);
  // Esc gives up and changes nothing
  const h0 = ed.history.index;
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  check('cut-esc', !cut.on && !ed.disabled && ed.history.index === h0 && ed.node(a.id).kind === 'box' && !root.classList.contains('cutting'));
  vp.renderNow(); await wait(60);
  check('cut-handles-back', shown(document.querySelector('.gizmo-layer:not(.cut-layer)')) && !shown(cut.layer));

  // a level cut through the middle: two pieces of 20 x 20 x 10, each a closed solid
  cut.open();
  check('cut-both', (await cut.apply()) === true && !cut.on && ed.history.index === h0 + 1);
  const pieces = ed.doc.nodes.slice();
  check('cut-two-pieces', pieces.length === 2 && pieces.every((n) => near(volume(n), 4000, 1) && solidInfo(n).closed) && / A$/.test(pieces[0].name) && / B$/.test(pieces[1].name), pieces.map((n) => [n.name, n.kind, volume(n)]));
  ed.undo();
  check('cut-undo', ed.doc.nodes.length === 1 && ed.doc.nodes[0].kind === 'box');
  // across X, off the middle: 15 and 5 mm
  ed.select([ed.doc.nodes[0].id]); cut.open(); cut.set({ axis: 'x', offset: 5 });
  await cut.apply();
  const vols = ed.doc.nodes.map((n) => Math.round(volume(n))).sort((x, y) => x - y);
  check('cut-x-offset', vols.length === 2 && near(vols[0], 2000, 2) && near(vols[1], 6000, 2), vols);
  ed.undo();
  // tilted 45 degrees through the middle, one side kept: half the box, and the other side is not drawn meanwhile
  ed.select([ed.doc.nodes[0].id]); cut.open(); cut.set({ axis: 'z', tilt: [0, 45], keep: 'above' });
  const mesh = ed.meshes.get(ed.doc.nodes[0].id);
  check('cut-preview-clips', Array.isArray(mesh.material.clippingPlanes) && mesh.material.clippingPlanes.length === 1);
  await shot('plane-cut-keep-one');
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  for (let i = 0; i < 60 && cut.on; i++) await wait(50);
  check('cut-tilted-half', !cut.on && ed.doc.nodes.length === 1 && near(volume(ed.doc.nodes[0]), 4000, 2) && solidInfo(ed.doc.nodes[0]).closed, ed.doc.nodes.map((n) => volume(n)));
  check('cut-clip-gone', !ed.meshes.get(ed.doc.nodes[0].id).material.clippingPlanes);
  await shot('plane-cut-done');
  ed.undo();
  check('cut-clip-gone-after-undo', !ed.meshes.get(ed.doc.nodes[0].id).material.clippingPlanes);
  // a plane that misses leaves the shape alone, and stays so it can be moved
  ed.select([ed.doc.nodes[0].id]); cut.open(); cut.set({ axis: 'z', offset: 25 });
  const h1 = ed.history.index;
  check('cut-miss', (await cut.apply()) === false && cut.on && ed.history.index === h1 && ed.doc.nodes[0].kind === 'box');
  // adding or selecting something else ends it
  const other = add('box', 50, 50);
  check('cut-ends-on-change', !cut.on && !ed.disabled);
  ed.select([other.id]); cut.open(); ed.select([ed.doc.nodes[0].id]);
  check('cut-ends-on-select', !cut.on);
  reset();
}

return { out, fails };
