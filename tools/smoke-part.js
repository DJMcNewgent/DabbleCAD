// Visual CNC: a 3D model carved as a whole part from both sides. The choice on import, the two height
// maps, the channel and the tabs, the flip pins and their twins, side A and side B, and the 3D view.
//   node tools/run.js --smoke=tools/smoke-part.js [--shots=<folder>]
const app = window.dabble, ws = app.vcnc;
const L = window.dabbleLib.laser, C = window.dabbleLib.cnc, T = C.twoside, THREE = window.dabbleLib.THREE;
const dir = window.__shotDir;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { if (!dir) return; await wait(700); await window.dabbleNative.smokeShot(dir + '/' + name + '.png'); };
const out = {}; const fails = [];
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps;
// The preview is carved a slice a frame, and a test window gets about one frame a second: carve the
// rest at once, so only the frame that shows it is waited for.
const settle = async () => {
  await wait(250);
  { const pv = ws.preview; if (pv && pv.sim && pv.events && !pv.playing) { pv.sim.run(pv.events, pv.sections); ws._previewShown(pv); } }
  for (let i = 0; i < 2400; i++) { const pv = ws.preview; if (pv && !pv.playing && pv.sim && pv.events && pv.sim.done >= pv.events.length && (!ws.hasPart() || ws.face !== 'B' || (ws._under && ws._under.ready))) break; await wait(50); }
  await wait(60);
};
const closeDialogs = () => document.querySelectorAll('.modal-head .btn').forEach((b) => b.click());
const r2 = (v) => +v.toFixed(2);

app.dashboard.hide();
await wait(300);
closeDialogs();
document.querySelector('.btn[data-mode="vcnc"]').click();
await wait(500);
ws.doc.shapes = []; ws.commit();

// an egg lying flat, 60 x 40 x 16, with a knob on top towards +x: the two sides differ, and so do left and right
const egg = new THREE.SphereGeometry(1, 48, 24).toNonIndexed(); egg.scale(30, 20, 8);
const knob = new THREE.SphereGeometry(1, 24, 12).toNonIndexed(); knob.scale(5, 5, 4); knob.translate(15, 0, 6);
const positions = new Float32Array(egg.attributes.position.array.length + knob.attributes.position.array.length);
positions.set(egg.attributes.position.array, 0); positions.set(knob.attributes.position.array, egg.attributes.position.array.length);
const stlOf = (pos) => { let s = 'solid p\n'; for (let i = 0; i < pos.length; i += 9) { s += 'facet normal 0 0 0\nouter loop\n'; for (let k = 0; k < 9; k += 3) s += `vertex ${pos[i + k]} ${pos[i + k + 1]} ${pos[i + k + 2]}\n`; s += 'endloop\nendfacet\n'; } return s + 'endsolid p\n'; };

// ---------------------------------------------------------------- 1. the model as two height maps
{
  const part = T.partFromTriangles(positions, 'top', 300);
  out.mm = part.mm.map(r2);
  check('part-size', near(part.mm[0], 60, 0.3) && near(part.mm[1], 40, 0.3) && near(part.mm[2], 18, 0.3), part.mm);
  const at = (x, y) => Math.round((y / 40) * (part.h - 1)) * part.w + Math.round((x / 60) * (part.w - 1));
  // thickness runs from z = -8 to z = 10: the middle of the egg is 8..16 of 18
  check('part-top-bottom', near(part.top[at(30, 20)] * 18, 16, 0.3) && near(part.bot[at(30, 20)] * 18, 0, 0.3), [part.top[at(30, 20)], part.bot[at(30, 20)]]);
  check('part-knob', near(part.top[at(45, 20)] * 18, 18, 0.3) && part.top[at(15, 20)] * 18 < 15.5, [part.top[at(45, 20)] * 18, part.top[at(15, 20)] * 18]);
  check('part-mask', part.mask[at(30, 20)] === 1 && part.mask[at(1, 1)] === 0 && part.mask[at(59, 39)] === 0);
  const back = T.unpackPart({ w: part.w, h: part.h, mm: part.mm, src: T.packPart(part) });
  let worst = 0; for (let i = 0; i < part.top.length; i += 7) worst = Math.max(worst, Math.abs(back.top[i] - part.top[i]), Math.abs(back.bot[i] - part.bot[i]));
  check('part-packs', worst < 1e-3 && back.mask[at(30, 20)] === 1 && back.mask[at(1, 1)] === 0, worst);
  // seen from the front it stands up: thinner across, taller
  const front = T.partFromTriangles(positions, 'front', 200);
  check('part-view-front', near(front.mm[0], 60, 0.3) && near(front.mm[1], 18, 0.3) && near(front.mm[2], 40, 0.3), front.mm);
}

// ---------------------------------------------------------------- 2. importing a model asks what it is for
ws.importData([{ name: 'egg.stl', data: new TextEncoder().encode(stlOf(positions)).buffer }]);
await wait(600);
{
  const cards = [...document.querySelectorAll('.modal .vc-choice')].map((b) => b.dataset.key);
  check('import-asks', JSON.stringify(cards) === JSON.stringify(['model-relief', 'model-part']), cards);
  await shot('part-choice');
  document.querySelector('.vc-choice[data-key="model-part"]').click();
  await wait(900);
  const st = ws.partStudio;
  check('part-dialog', !!st && !!st.getPart() && document.querySelectorAll('.vc-part-pic').length === 2 && !document.querySelector('.modal .vc-choice'));
  // 18 mm thick in 18 mm material: it fits as it is
  out.width = st && st.options.width;
  check('part-dialog-width', st && near(st.options.width, 60, 0.5), st && st.options.width);
  await shot('part-dialog');
  // too wide for the thickness is said, before it is added
  st.options.width = 90; st.render();
  check('part-dialog-too-thick', !!document.querySelector('.modal .cnc-warn-text'));
  st.options.width = 50; st.render();
  check('part-dialog-fits', !document.querySelector('.modal .cnc-warn-text'));
  document.querySelector('.btn[data-key="part-add"]').click();
  await wait(1200);
}
closeDialogs();
const part = ws.doc.shapes.find((s) => T.isPart(s));
check('part-added', !!part && ws.cutOf(part).mode === 'part' && ws.hasPart(), part && part.cut);
const tabsOf = () => ws.doc.shapes.filter((s) => s.role === 'tab'), pinsOf = () => ws.doc.shapes.filter((s) => s.role === 'pin');
check('part-markers', tabsOf().length === 4 && pinsOf().length === 2, [tabsOf().length, pinsOf().length]);
const info = T.partInfo(ws, part), B = L.model.boundsOf([part]);
out.info = [r2(info.w), r2(info.h), r2(info.Hm), r2(info.zoff)];
check('part-info', near(info.w, 50, 0.1) && near(info.Hm, 15, 0.1) && near(info.zoff, 1.5, 0.1) && info.fits, out.info);
check('part-centred', near((B.x0 + B.x1) / 2, 150, 0.5) && near((B.y0 + B.y1) / 2, 150, 0.5), [B.x0, B.x1, B.y0, B.y1]);
check('part-no-warnings', T.partWarnings(ws).length === 0, T.partWarnings(ws));

// ---------------------------------------------------------------- 3. the cuts of the two sides
await settle();
{
  const ids = ws.doc.toolpaths.map((t) => t.id.replace(part.id, '#'));
  out.ids = ids;
  check('toolpaths', JSON.stringify(ids) === JSON.stringify(['v:pins', 'v:part|A|rough|#', 'v:part|A|finish|#', 'v:part|B|rough|#', 'v:part|B|finish|#']), ids);
  check('toolpaths-computed', ws.doc.toolpaths.every((t) => (ws.computed.get(t.id) || { sections: [] }).sections.some((s) => s.paths.length)), ws.doc.toolpaths.map((t) => [(ws.computed.get(t.id) || {}).warnings]));
  check('no-cut-warnings', ws.summary().warnings.length === 0, ws.summary().warnings);
  const A = ws.program('A'), Bp = ws.program('B');
  const names = (p) => [...new Set(p.sections.map((s) => s.name))];
  out.sections = [names(A), names(Bp)];
  check('program-a', names(A).some((n) => /flip pin/.test(n)) && names(A).some((n) => /side A, roughing/.test(n)) && !names(A).some((n) => /side B/.test(n)) && / - side A$/.test(A.name), [names(A), A.name]);
  check('program-b', names(Bp).length > 0 && names(Bp).every((n) => /side B/.test(n)) && / - side B$/.test(Bp.name) && Bp.notes.some((n) => /turned over left to right/.test(n)), [names(Bp), Bp.name, Bp.notes]);
  check('summary-one-side', ws.summary().cuts === 3, ws.summary().cuts);
  check('status-side', /^Side A · /.test(ws.statusBar.textContent), ws.statusBar.textContent);
  check('file-name-side', / - side A$/.test(ws._gcodeBase()), ws._gcodeBase());
}

// ---------------------------------------------------------------- 4. what is left of the material: the part, whole
const stock = ws.stock();
const simAt = (sim, q) => sim.H[Math.round((q[1] - stock.y0) / sim.cell) * sim.nx + Math.round((q[0] - stock.x0) / sim.cell)];
const t = ws.job.t;
{
  // side A shows the material with only side A carved: nothing can be cut underneath it yet
  const simA = ws.preview.sim;
  check('side-a-alone', !ws.preview.view.underMesh && !ws._under && simA.soft === true);
  await shot('part-side-a');
  // side B, the piece turned over, has side A done underneath: the finished part
  ws.setFace('B'); await settle();
  const simB = ws.preview.sim;
  check('other-side-ready', simB !== simA && !!ws._under && ws._under.ready && !!ws.preview.view.underMesh && !!ws.preview.view.edgeMesh);
  // what is left at a point of the drawing: the material, less what each side took
  const left = (p) => { const q = ws.toJob(p); return t + simAt(simA, q) + simAt(simB, T.mirrorJob(ws, q)); };
  const cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2, k = info.k;
  const mid = left([cx, cy]);
  out.left = { mid: r2(mid) };
  // the egg is 16 thick in the middle, drawn at 50/60
  check('left-middle', near(mid, 16 * k, 0.5), mid);
  // the top of the egg's middle is 2 below the knob, and the part sits 1.5 down in the material
  check('side-a-middle', near(simAt(simA, ws.toJob([cx, cy])), -(1.5 + 2 * k), 0.35), simAt(simA, ws.toJob([cx, cy])));
  // the knob is on the +x side of the drawing on side A, and not there underneath
  const kn = [cx + 15 * k, cy], op = [cx - 15 * k, cy];
  out.left.knob = [r2(simAt(simA, ws.toJob(kn))), r2(simAt(simA, ws.toJob(op)))];
  check('knob-on-side-a', simAt(simA, ws.toJob(kn)) > simAt(simA, ws.toJob(op)) + 2.5, out.left.knob);
  check('knob-not-on-side-b', near(simAt(simB, T.mirrorJob(ws, ws.toJob(kn))), simAt(simB, T.mirrorJob(ws, ws.toJob(op))), 0.4), [simAt(simB, T.mirrorJob(ws, ws.toJob(kn))), simAt(simB, T.mirrorJob(ws, ws.toJob(op)))]);
  // the whole egg: what the two sides are asked to leave agrees with the model, all over
  const hmA = T.partHeightmap(ws, part, 'A', { stepover: 0.5 }), hmB = T.partHeightmap(ws, part, 'B', { stepover: 0.5 });
  const depAt = (hm, q) => t * (1 - hm.data[Math.round((q[1] - hm.y0) / hm.cell) * hm.w + Math.round((q[0] - hm.x0) / hm.cell)]);
  const asked = (p) => { const q = ws.toJob(p); return t - depAt(hmA, q) - depAt(hmB, T.mirrorJob(ws, q)); };
  out.split = [r2(hmA.split), r2(hmB.split), r2(hmA.moat + hmB.moat)];
  check('sides-meet', near(hmA.split + hmB.split, t, 0.05) && hmA.moat + hmB.moat > t + 0.3 && hmA.tabsAt.length === 4 && hmB.tabsAt.length === 4, out.split);
  let n = 0, bad = 0, worst = 0, gouge = 0, simBad = 0;
  for (let a = -0.85; a <= 0.85; a += 0.1) for (let b = -0.85; b <= 0.85; b += 0.1) {
    if (a * a + b * b > 0.72) continue;
    const x = a * 30, y = b * 20;
    let want = 16 * Math.sqrt(1 - a * a - b * b);
    const dk = ((x - 15) / 5) ** 2 + (y / 5) ** 2;
    if (dk < 1.6) continue; // the knob and its foot are checked above
    const got = asked([cx + x * k, cy - y * k]) / k;
    n++; const e = got - want; worst = Math.max(worst, Math.abs(e)); gouge = Math.min(gouge, e);
    if (Math.abs(e) > 0.3) bad++;
    // and the 3D view, which is coarser, shows the same where the part is not steep
    if (a * a + b * b < 0.3 && Math.abs(left([cx + x * k, cy - y * k]) / k - want) > 1) simBad++;
  }
  out.left.fit = [n, bad, r2(worst), r2(gouge), simBad];
  check('left-is-the-part', n > 150 && bad === 0 && simBad === 0, out.left.fit);
  // the channel round it is cut right through, from the two sides together
  const ch = [cx + 30 * k * Math.SQRT1_2 + 2.2 * 0.5547, cy - 20 * k * Math.SQRT1_2 - 2.2 * 0.832];
  out.left.channel = r2(left(ch));
  check('channel-through', left(ch) <= 0.05 && simAt(simA, ws.toJob(ch)) < -t / 2 && simAt(simA, ws.toJob(ch)) > -t / 2 - 1.2, [left(ch), simAt(simA, ws.toJob(ch))]);
  // but a tab is left where each orange dot is
  const tab = T.tabOf(ws), tp = [B.x1 + 1.6, cy];
  out.left.tab = r2(left(tp));
  check('tab-left', near(left(tp), tab.t, 0.6), left(tp));
  // far from the part nothing is touched
  check('rest-untouched', simAt(simA, ws.toJob([30, 30])) === 0 && simAt(simB, ws.toJob([30, 30])) === 0);
  // the flip pin holes go right through, at the pin and nowhere on the other side's job
  const hole = T.pinHoles(ws)[0];
  check('pin-hole-through', simAt(simA, ws.toJob(hole.at)) <= -t + 0.01, simAt(simA, ws.toJob(hole.at)));
  ws.setFace('A'); await settle();
}

// ---------------------------------------------------------------- 5. side B
{
  const btns = [...ws.faceSeg.children];
  check('side-buttons', ws.faceSeg.style.display !== 'none' && btns.length === 2 && btns[0].classList.contains('active'), ws.faceSeg.style.display);
  btns[1].click();
  await settle();
  check('side-b-showing', ws.face === 'B' && btns[1].classList.contains('active') && !btns[0].classList.contains('active') && /^Side B · /.test(ws.statusBar.textContent), [ws.face, ws.statusBar.textContent]);
  check('side-b-file-name', / - side B$/.test(ws._gcodeBase()), ws._gcodeBase());
  check('side-b-summary', ws.summary().cuts === 2 && ws.summary().time > 0, [ws.summary().cuts, ws.summary().time]);
  const simB = ws.preview.sim, cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2;
  // underneath the egg is 1.5 down in the middle, and the knob side is on the left now
  check('side-b-middle', near(simAt(simB, T.mirrorJob(ws, ws.toJob([cx, cy]))), -1.5, 0.35), simAt(simB, T.mirrorJob(ws, ws.toJob([cx, cy]))));
  check('side-b-has-other-side', !!ws._under && ws._under.ready && !!ws.preview.view.underMesh);
  // no pin holes are drilled again
  check('side-b-no-pins', !ws.program('B').sections.some((s) => /flip pin/.test(s.name)));
  await shot('part-side-b');
  const g = ws.gcode(true);
  check('side-b-gcode', /Side B: the material is turned over/.test(g.text) && g.text.length > 2000, g.text.slice(0, 300));
  btns[0].click();
  await settle();
  check('side-a-again', ws.face === 'A');
}

// ---------------------------------------------------------------- 6. the card, tabs and flip pins
{
  ws.select([part.id]); await wait(250);
  const text = ws.cutPanel.textContent;
  check('card', /Whole part/.test(text) && /Tabs \(4\)/.test(text) && /Flip pins \(2 holes\)/.test(text) && /Turn the material over/.test(text), text.slice(0, 200));
  await shot('part-card');
  ws.cutPanel.querySelector('[data-key="vc-add-tab"]').click(); await wait(200);
  check('add-tab', tabsOf().length === 5 && ws.selected().length === 1 && ws.selected()[0].role === 'tab', tabsOf().length);
  check('tab-card', /^Tab/.test(ws.cutPanel.textContent), ws.cutPanel.textContent.slice(0, 60));
  // a tab or a pin is picked by its middle, not only its thin outline, and before the part under it
  {
    const tb = tabsOf()[0], c = L.model.boundsOf([tb]), mid = [(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2];
    const pn = pinsOf()[0], pc = L.model.boundsOf([pn]);
    check('tab-picked-by-middle', ws.hit(mid) === tb && ws.hit([mid[0] + 1.5, mid[1] - 1]) === tb, (ws.hit(mid) || {}).type);
    check('pin-picked-by-middle', ws.hit([(pc.x0 + pc.x1) / 2, (pc.y0 + pc.y1) / 2]) === pn);
    check('part-still-picked', ws.hit([(B.x0 + B.x1) / 2 + 6, (B.y0 + B.y1) / 2 + 6]) === part);
    // and it drags with the mouse
    const cv = ws.canvas, r = cv.getBoundingClientRect(), s0 = ws.toScreen(mid), s1 = ws.toScreen([mid[0] + 12, mid[1] + 9]);
    const ev = (type, p, buttons) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: r.left + p[0], clientY: r.top + p[1], button: 0, buttons, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    ev('pointerdown', s0, 1); ev('pointermove', [(s0[0] + s1[0]) / 2, (s0[1] + s1[1]) / 2], 1); ev('pointermove', s1, 1); ev('pointerup', s1, 0);
    await wait(150);
    const c2 = L.model.boundsOf([tb]);
    out.dragged = [r2((c2.x0 + c2.x1) / 2 - mid[0]), r2((c2.y0 + c2.y1) / 2 - mid[1])];
    check('tab-drags', Math.hypot(out.dragged[0], out.dragged[1]) > 8 && ws.selected().length === 1 && ws.selected()[0] === tb, out.dragged);
    tb.m = L.model.translate(c.x0, c.y0); ws.select([part.id]); ws.commit(); await wait(100);
  }
  // a marker is not something to cut
  check('markers-not-cut', ws.doc.toolpaths.length === 5 && ws.cutOf(tabsOf()[0]).mode === 'none', ws.doc.toolpaths.map((x) => x.id));
  ws.select([part.id]); await wait(200);
  ws.cutPanel.querySelector('[data-key="vc-add-pin"]').click(); await wait(200);
  // a pin off the turning line has a twin across it
  const holes = T.pinHoles(ws), mine = holes.filter((x) => x.id === ws.selected()[0].id);
  check('add-pin-twin', pinsOf().length === 3 && holes.length === 4 && mine.length === 2 && near(mine[0].at[0] + mine[1].at[0], ws.job.w, 0.01) && near(mine[0].at[1], mine[1].at[1], 0.01), [pinsOf().length, holes.map((x) => x.at)]);
  check('pin-card', /^Flip pin/.test(ws.cutPanel.textContent), ws.cutPanel.textContent.slice(0, 60));
  await settle();
  const simA = ws.preview.sim;
  check('twin-is-drilled', mine.every((x) => simAt(simA, ws.toJob(x.at)) <= -t + 0.01), mine.map((x) => simAt(simA, ws.toJob(x.at))));
  // a pin dragged onto the part is said
  const p = ws.selected()[0], keep = p.m.slice();
  p.m = L.model.translate((B.x0 + B.x1) / 2 - 3, (B.y0 + B.y1) / 2 - 3); ws.commit(); await wait(100);
  check('pin-on-part-warns', T.partWarnings(ws).some((w) => /on the part/.test(w)) && ws.summary().warnings.some((w) => /on the part/.test(w)), T.partWarnings(ws));
  p.m = keep; ws.commit();
  check('pin-clear-again', T.partWarnings(ws).length === 0, T.partWarnings(ws));
  // turned front to back instead, the twins are across the other line
  ws.job.flip = 'y'; ws.commit(); await wait(100);
  const hy = T.pinHoles(ws).filter((x) => x.id === p.id);
  check('flip-front-to-back', hy.length === 2 && near(hy[0].at[1] + hy[1].at[1], ws.job.h, 0.01) && near(hy[0].at[0], hy[1].at[0], 0.01) && ws.program('B').notes.some((n) => /front to back/.test(n)), hy.map((x) => x.at));
  ws.job.flip = 'x'; ws.commit();
  // without tabs the part would fall out: said
  const saved = ws.doc.shapes.slice();
  ws.doc.shapes = ws.doc.shapes.filter((s) => s.role !== 'tab'); ws.commit(); await wait(100);
  check('no-tabs-warns', T.partWarnings(ws).some((w) => /no tabs/.test(w)), T.partWarnings(ws));
  ws.doc.shapes = saved; ws.commit();
  // a wider tab changes the marker and the cut
  const keyWas = (ws.computed.get(ws.doc.toolpaths[1].id) || {}).key;
  ws.job.tab = { w: 12, t: 4 }; T.resizeMarkers(ws); ws.commit(); await settle();
  check('tab-size-recuts', (ws.computed.get(ws.doc.toolpaths[1].id) || {}).key !== keyWas && near(tabsOf()[0].w, 12, 0.01));
  ws.job.tab = { w: 8, t: 3 }; T.resizeMarkers(ws); ws.commit();
}

// ---------------------------------------------------------------- 7. carving it, and what cannot be done with it
{
  await settle();
  document.querySelector('.btn.vc-carve').click();
  await wait(500);
  const title = [...document.querySelectorAll('.modal .modal-title')].map((x) => x.textContent), body = (document.querySelector('.modal') || { textContent: '' }).textContent;
  check('carve-side-a', title.includes('Carve side A') && /dowels of/.test(body) && /turn the piece over onto them/.test(body), [title, body.slice(0, 160)]);
  await shot('part-carve');
  closeDialogs(); await wait(200);
  const before = app.cnc.doc.shapes.length;
  ws.openInCnc(); await wait(200);
  check('not-to-cnc-tab', app.cnc.doc.shapes.length === before && !document.querySelector('.modal'));
}

// ---------------------------------------------------------------- 8. saved and opened again
{
  const saved = window.dabbleLib.doc.deserializeDoc(window.dabbleLib.doc.serializeDoc({ ...app.editor.doc, vcnc: ws.getDoc() }));
  ws.setFace('B');
  ws.load(saved.vcnc); await settle();
  const again = ws.doc.shapes.find((s) => T.isPart(s));
  check('reopened', !!again && ws.hasPart() && ws.face === 'A' && tabsOf().length === 5 && pinsOf().length === 3 && ws.doc.toolpaths.length === 5, [ws.face, tabsOf().length, pinsOf().length]);
  const simA = ws.preview.sim, cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2;
  check('reopened-carves', near(simAt(simA, ws.toJob([cx, cy])), -(1.5 + 2 * info.k), 0.35), simAt(simA, ws.toJob([cx, cy])));
  // not cutting it puts everything back to one side
  ws.select([again.id]); ws.setCut({ mode: 'none' }); await settle();
  check('part-off', !ws.hasPart() && ws.doc.toolpaths.length === 0 && ws.faceSeg.style.display === 'none' && !ws.preview.view.underMesh, [ws.doc.toolpaths.length, ws.faceSeg.style.display]);
  ws.setCut({ mode: 'part' }); await settle();
  check('part-on-again', ws.hasPart() && ws.doc.toolpaths.length === 5);
}

// ---------------------------------------------------------------- 9. the other choice is still the relief
{
  ws.doc.shapes = []; ws.commit(); await wait(200);
  [...ws.toolbar.querySelectorAll('.btn')].find((b) => b.textContent.trim() === '3D model').click();
  await wait(400);
  check('button-asks', document.querySelectorAll('.modal .vc-choice').length === 2);
  document.querySelector('.vc-choice[data-key="model-relief"]').click();
  await wait(700);
  const title = [...document.querySelectorAll('.modal .modal-title')].map((x) => x.textContent);
  check('relief-opens-studio', title.includes('Depth Map Studio') && !!ws.modelStudio, title);
  closeDialogs();
}

// ---------------------------------------------------------------- 10. the whole form in the 3D view, seen from above and from below
{
  ws.doc.shapes = []; ws.job.w = 90; ws.job.h = 70; ws.commit(); await wait(200);
  const s = await T.addPart(ws, { positions, label: 'egg' }, { width: 60 });
  await settle();
  check('status-counts', /^Side A · 1 shape · 3 cuts/.test(ws.statusBar.textContent), ws.statusBar.textContent);
  check('pins-beside-part', T.pinHoles(ws).length === 2 && T.partWarnings(ws).length === 0, [T.pinHoles(ws).map((x) => x.at), T.partWarnings(ws)]);
  const v = ws.preview.view, st = ws.stock(), cx = st.x0 + st.w / 2, cy = st.y0 + st.h / 2;
  const look = async (x, y, z, name) => { v.controls.target.set(cx, cy, -9); v.camera.position.set(cx + x, cy + y, z); v.controls.update(); v.render(); await shot(name); };
  await look(-50, -90, 80, 'part-3d-above');
  // carved to the end, the piece is drawn from the model itself; part-way, from the simulation
  const fin = () => [!!ws.preview.finOk, !!v.finished && v.finished.visible, !!v.surface && v.surface.visible];
  check('finished-shown-a', fin().join() === 'true,true,false', fin());
  const specA = T.finishedSpec(ws, 'A'), specB = T.finishedSpec(ws, 'B');
  check('finished-spec', !!specA && !!specB && specA.holes.length === 1 && specA.tabs.length === 4 && specA.pins.length === 2 && specA.parts[0].length === positions.length && !specA.final && specB.final && specA.floor > 5 && specA.floor < 13,
    specA && [specA.holes.length, specA.tabs.length, specA.pins.length, specA.parts[0].length, positions.length, specA.floor]);
  { // the channel's line keeps clear of the part by the width of the channel, all the way round
    const b = L.model.boundsOf([s]), c = ws.toJob([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]);
    const rr = specA.holes[0].map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]));
    check('finished-channel-line', specA.holes[0].length > 40 && Math.min(...rr) > 18 && Math.max(...rr) < 60, [specA.holes[0].length, r2(Math.min(...rr)), r2(Math.max(...rr))]);
    let zl = 0, zh = -99; const pp = specA.parts[0]; for (let i = 2; i < pp.length; i += 3) { zl = Math.min(zl, pp[i]); zh = Math.max(zh, pp[i]); }
    check('finished-part-placed', zh <= 0.001 && zl >= -18.001 && zh - zl > 5, [r2(zh), r2(zl)]);
  }
  { // the triangles kept in the design are the ones that were opened
    const back = T.unpackMesh(s.part.mesh, s.part), have = T.partMeshOf(ws, s);
    let worst = 0; for (let i = 0; i < have.length; i++) worst = Math.max(worst, Math.abs(back[i] - have[i]));
    check('mesh-kept', back.length === have.length && have.length === positions.length && worst < 0.02, [back.length, have.length, worst]);
  }
  ws._scrub(0.5); await wait(100);
  check('part-way-simulated', fin().join() === 'true,false,true', fin());
  await settle();
  check('finished-again', fin().join() === 'true,true,false', fin());
  ws.setFace('B'); await settle();
  check('finished-shown-b', fin().join() === 'true,true,false' && v.finished.matrix.elements[10] === -1, fin());
  await look(-50, -90, 80, 'part-3d-b-above');
  await look(-50, -90, -95, 'part-3d-below');
  await look(0, -150, -9, 'part-3d-edge');
  // the underside drawn is the other side's job, turned over: under the knob it is the plain egg
  const um = v.underMesh, zs = um.geometry.getAttribute('position').array;
  let lo = 0; for (let i = 2; i < zs.length; i += 3) lo = Math.min(lo, zs[i]);
  check('under-surface-placed', near(lo, -18, 0.01) && um.geometry.getAttribute('position').count === ws.preview.sim.H.length, lo);
  // millimetres or inches, on the drawing
  const ub = [...ws.unitSeg.children];
  check('units-switch', ub.length === 2 && ub[0].classList.contains('active'));
  ub[1].click(); await wait(200);
  check('units-inches', ws.job.units === 'in' && ub[1].classList.contains('active') && / in$/.test(ws.statusBar.textContent) && /in thick/.test((ws.select([s.id]), ws.cutPanel.textContent)), ws.statusBar.textContent);
  ub[0].click(); await wait(200);
  check('units-mm-again', ws.job.units === 'mm' && ub[0].classList.contains('active'));
  // the card of a part is long: it scrolls inside the drawing, it does not run off the window
  const cr = ws.cutPanel.getBoundingClientRect(), wr = ws.wrap.getBoundingClientRect();
  check('card-fits', cr.bottom <= wr.bottom + 0.5 && ws.cutPanel.scrollHeight > ws.cutPanel.clientHeight, [cr.bottom, wr.bottom, ws.cutPanel.scrollHeight, ws.cutPanel.clientHeight]);
  void s;
}

out.fails = fails;
return out;
