// Visual CNC, second part: smooth walls in the 3D view, Play, the font list, 3D models carved as a
// relief, and jobs with two bits.
//   node tools/run.js --smoke=tools/smoke-vcnc2.js [--shots=<folder>]
const app = window.dabble, ws = app.vcnc;
const L = window.dabbleLib.laser, C = window.dabbleLib.cnc;
const dir = window.__shotDir;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { if (!dir) return; await wait(700); await window.dabbleNative.smokeShot(dir + '/' + name + '.png'); };
const out = {}; const fails = [];
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps;
const settle = async () => { await wait(250); for (let i = 0; i < 2400; i++) { const pv = ws.preview; if (pv && !pv.playing && pv.sim && pv.events && pv.sim.done >= pv.events.length) break; await wait(50); } await wait(60); };
const closeDialogs = () => document.querySelectorAll('.modal-head .btn').forEach((b) => b.click());
const key = (t) => C.gcode.toolKey(t);

app.dashboard.hide();
await wait(300);
closeDialogs();
document.querySelector('.btn[data-mode="vcnc"]').click();
await wait(500);
ws.doc.shapes = []; ws.commit();

// ---------------------------------------------------------------- 1. walls in the 3D view are smooth, not stepped
const text = L.model.makeText(0, 30, 60, 'hello', 'Sans Bold', 40);
ws.add([text]); ws.select([text.id]); ws.setCut({ mode: 'fill', depth: 3 });
await settle();
{
  const sim = ws.preview.sim, o = { x: 0, y: 0 };
  let moved = 0, far = 0, walls = 0;
  for (let j = 1; j < sim.ny - 1; j++) for (let i = 1; i < sim.nx - 1; i++) {
    const k = j * sim.nx + i, z = sim.H[k];
    const wall = [1, -1, sim.nx, -sim.nx].some((d) => Math.abs(sim.H[k + d] - z) > 1);
    if (!wall) continue;
    walls++;
    sim.offsetAt(i, j, o);
    const d = Math.hypot(o.x, o.y);
    if (d > 1e-6) moved++;
    if (d > sim.cell * 2 + 1e-6) far++;
  }
  // (how many wall points there are depends on the font the machine has for the text)
  out.walls = [walls, moved];
  check('walls-smoothed', walls > 100 && moved > walls * 0.85 && far === 0, [walls, moved, far]);
  // the drawn surface uses those places
  const pos = ws.preview.view.surface.geometry.getAttribute('position').array;
  let off = 0;
  for (let k = 0; k < sim.H.length; k++) { const i = k % sim.nx; if (Math.abs(pos[k * 3] - (sim.stock.x0 + i * sim.cell)) > 1e-4) off++; }
  check('surface-uses-them', off > 100, off);
  await shot('vcnc-smooth-walls');
}

// ---------------------------------------------------------------- 2. Play really plays
{
  const pv = ws.preview, n = pv.events.length;
  ws._play();
  await wait(120);
  const mid = pv.sim.done, slider = +pv.slider.value, toolShown = pv.view.toolGroup.visible, tipWas = pv.view.toolGroup.position.toArray().join();
  check('play-under-way', pv.playing && mid < n && slider < 1000, [mid, n, slider]);
  check('play-shows-bit', toolShown);
  for (let i = 0; i < 60 && pv.playing && pv.sim.done === mid && pv.view.toolGroup.position.toArray().join() === tipWas; i++) await wait(50);
  check('play-moves-on', pv.sim.done > mid || !pv.playing || pv.view.toolGroup.position.toArray().join() !== tipWas, [mid, pv.sim.done, n]);
  await settle();
  check('play-finishes', !pv.playing && pv.sim.done === n && +pv.slider.value === 1000 && !pv.view.toolGroup.visible, [pv.sim.done, n, pv.slider.value]);
  // a job of only a few moves is played too, not finished in one frame
  ws.doc.shapes = []; const sq = L.model.makeRect(0, 40, 40, 30, 30); ws.add([sq]); ws.select([sq.id]); ws.setCut({ mode: 'on', depth: 1 });
  await settle();
  ws._play(); await wait(100);
  check('play-small-job', ws.preview.playing && ws.preview.sim.done < ws.preview.events.length, [ws.preview.sim.done, ws.preview.events.length]);
  await settle();
}

// ---------------------------------------------------------------- 3. the font list shows each name in its own font
{
  ws.setTool('text');
  L.tools.textDialog(ws, null, [50, 50]);
  await wait(400);
  const pick = document.querySelector('.modal .font-pick');
  check('font-picker', !!pick && pick.value === (ws.lastFont || 'Sans Bold'), pick && pick.value);
  check('font-picker-drawn', !!pick && !!pick.querySelector('svg.font-face path') && pick.querySelector('svg').getAttribute('aria-label') === pick.value);
  pick.click();
  await wait(700);
  const rows = [...document.querySelectorAll('.font-menu .font-row')];
  check('font-rows', rows.length >= 2 && rows[0].dataset.font === 'Sans' && rows[1].dataset.font === 'Sans Bold', rows.length);
  check('font-rows-drawn', rows.slice(0, 2).every((r) => r.querySelector('svg.font-face path') && r.querySelector('.font-row-name').textContent === r.dataset.font));
  const d = (r) => r.querySelector('svg path').getAttribute('d');
  check('font-rows-differ', d(rows[0]) !== d(rows[1]));
  out.fonts = rows.length;
  await shot('vcnc-font-list');
  let changed = 0;
  pick.addEventListener('change', () => { changed++; });
  rows[0].click();
  await wait(200);
  check('font-picked', pick.value === 'Sans' && changed === 1 && !document.querySelector('.font-menu') && pick.querySelector('svg').getAttribute('aria-label') === 'Sans', [pick.value, changed]);
  document.querySelector('.modal textarea').value = 'Hi';
  [...document.querySelectorAll('.modal .btn')].find((b) => b.textContent.trim() === 'Add text').click();
  await wait(300);
  const added = ws.doc.shapes.find((s) => s.type === 'text');
  check('font-used', !!added && added.font === 'Sans' && added.text === 'Hi', added && added.font);
  closeDialogs();
  ws.setTool('select');
}

// ---------------------------------------------------------------- 4. a 3D model is carved as a relief
{
  ws.doc.shapes = []; ws.commit();
  check('model-button', [...ws.toolbar.querySelectorAll('.btn')].some((b) => b.textContent.trim() === '3D model'));
  // a small pyramid as an STL file, through the same door as Import and drag-and-drop
  const tri = (a, b, c) => `facet normal 0 0 0\nouter loop\nvertex ${a.join(' ')}\nvertex ${b.join(' ')}\nvertex ${c.join(' ')}\nendloop\nendfacet\n`;
  const A = [0, 0, 0], B = [40, 0, 0], Cc = [40, 40, 0], D = [0, 40, 0], T = [20, 20, 15];
  const stl = 'solid p\n' + tri(A, B, T) + tri(B, Cc, T) + tri(Cc, D, T) + tri(D, A, T) + tri(A, Cc, B) + tri(A, D, Cc) + 'endsolid p\n';
  ws.importData([{ name: 'pyramid.stl', data: new TextEncoder().encode(stl).buffer }]);
  await wait(500);
  // a model can be a relief or a whole part: it asks, and this one is a relief
  check('model-asks', document.querySelectorAll('.modal .vc-choice').length === 2);
  document.querySelector('.vc-choice[data-key="model-relief"]').click();
  await wait(900);
  const studio = ws.modelStudio;
  const title = [...document.querySelectorAll('.modal .modal-title')].map((t) => t.textContent);
  check('model-opens-studio', title.includes('Depth Map Studio') && !!studio && !!studio.getSource(), title);
  const addBtn = [...document.querySelectorAll('.modal .btn')].find((b) => b.textContent.trim() === 'Add to the material');
  check('model-add-button', !!addBtn && ![...document.querySelectorAll('.modal .btn')].some((b) => /laser workspace|slice passes/.test(b.textContent)));
  if (addBtn) addBtn.click();
  await wait(900);
  const pic = ws.doc.shapes.find((s) => s.type === 'image');
  check('model-added', !!pic && ws.cutOf(pic).mode === 'relief' && ws.cutOf(pic).depth > 0, pic && pic.cut);
  if (pic) {
    const b = L.model.boundsOf([pic]);
    check('model-centred', near((b.x0 + b.x1) / 2, ws.job.w / 2, 0.5) && near((b.y0 + b.y1) / 2, ws.job.h / 2, 0.5), [b.x0, b.x1, b.y0, b.y1]);
    ws.select([pic.id]);
    ws.setCut({ depth: 6 });
    await wait(200);
    check('picture-panel', /Carve as 3D relief/.test(ws.cutPanel.textContent) && /Dark is high/.test(ws.cutPanel.textContent) && !/Clear out/.test(ws.cutPanel.textContent), ws.cutPanel.textContent.slice(0, 80));
    ws._compute();
    const tps = ws.doc.toolpaths.map((t) => [t.type, t.mode]);
    check('relief-toolpaths', JSON.stringify(tps) === JSON.stringify([['relief', 'rough'], ['relief', 'finish']]), tps);
    check('relief-computed', ws.doc.toolpaths.every((t) => (ws.computed.get(t.id) || { sections: [] }).sections.length > 0), ws.doc.toolpaths.map((t) => (ws.computed.get(t.id) || {}).warnings));
    await settle();
    // the top of the pyramid stays high, its foot is cut deep
    const stock = ws.stock(), sim = ws.preview.sim;
    const heightAt = (p) => { const q = ws.toJob(p); return sim.H[Math.round((q[1] - stock.y0) / sim.cell) * sim.nx + Math.round((q[0] - stock.x0) / sim.cell)]; };
    const top = heightAt([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]), foot = heightAt([b.x0 + (b.x1 - b.x0) * 0.08, (b.y0 + b.y1) / 2]);
    out.relief = [top, foot];
    check('relief-carved', top > -1.5 && foot < -3.5 && foot >= -6.05, [top, foot]);
    await shot('vcnc-relief');

    // how smooth: the finishing passes follow the choice, and the shape of the bit's end
    check('surface-choice', !!ws.cutPanel.querySelector('[data-key="vc-finish"]') && ws.cutOf(pic).finish === 'normal');
    const stepOf = () => { ws._compute(); return ws.doc.toolpaths.find((t) => t.mode === 'finish').stepover; };
    const normal = stepOf();
    ws.setCut({ finish: 'fine' }); const fine = stepOf();
    ws.setCut({ finish: 'draft' }); const draft = stepOf();
    ws.setCut({ finish: 'nonsense' });
    check('surface-steps', fine < normal && normal < draft && ws.cutOf(pic).finish === 'draft', [fine, normal, draft]);
    ws.setCut({ finish: 'normal' });
    {
      // a pointed bit has to pass close together: a wide step would leave tall ridges
      const vb = ws.bits().filter((b) => b.type === 'vbit').sort((a, b) => (a.angle || 60) - (b.angle || 60))[0];
      const ball = ws.bits().find((b) => b.type === 'ball');
      const was = ws.job.detailBit;
      ws.job.detailBit = JSON.parse(JSON.stringify(vb)); ws.commit();
      const sv = stepOf(), ridge = Math.max(0, sv - (vb.tip || 0)) / 2 / Math.tan((((vb.angle || 60) / 2) * Math.PI) / 180);
      check('pointed-bit-close-passes', sv <= 0.2 && ridge < 0.2, [sv, ridge]);
      await wait(200);
      check('pointed-bit-advice', /ball-nose/.test(ws.cutPanel.textContent) && /apart/.test(ws.cutPanel.textContent), ws.cutPanel.textContent.slice(-200));
      ws._compute(); await wait(400); await settle();
      {
        // carved with it, the slope of the pyramid is even: no ridges between the passes
        const stock = ws.stock(), sim = ws.preview.sim;
        const at = (p) => { const q = ws.toJob(p); return sim.H[Math.round((q[1] - stock.y0) / sim.cell) * sim.nx + Math.round((q[0] - stock.x0) / sim.cell)]; };
        const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, w = b.x1 - b.x0;
        let rough = 0, n = 0;
        // up the face of the pyramid, across the passes: every step should be about the same
        const hs = []; for (let k = 0; w * 0.1 + k * sim.cell < w * 0.42; k++) hs.push(at([cx, cy - w * 0.1 - k * sim.cell]));
        for (let k = 1; k < hs.length - 1; k++) { rough = Math.max(rough, Math.abs(hs[k + 1] - 2 * hs[k] + hs[k - 1])); n++; }
        out.reliefRough = +rough.toFixed(3);
        check('relief-no-ridges', n >= 4 && rough < 0.3 && hs[0] > hs[hs.length - 1] + 1, [rough, hs.map((v) => +v.toFixed(2))]);
      }
      if (ball) { ws.job.detailBit = JSON.parse(JSON.stringify(ball)); ws.commit(); check('round-bit-wider-passes', stepOf() > sv, [stepOf(), sv]); }
      ws.job.detailBit = was; ws.commit();
    }

    // the settings of the model can be opened again and changed
    check('model-kept', !!pic.model && !!pic.model.data && pic.model.o && pic.model.o.view === 'top' && pic.model.w > 0, pic.model && Object.keys(pic.model));
    await wait(200);
    const editBtn = ws.cutPanel.querySelector('[data-key="vc-edit-model"]');
    check('edit-model-button', !!editBtn);
    {
      const before = { src: pic.src, w: pic.w, id: pic.id, n: ws.doc.shapes.length, c: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] };
      if (editBtn) editBtn.click(); else ws.editModel(pic);
      await wait(900);
      const st = ws.modelStudio;
      const btns = [...document.querySelectorAll('.modal .btn')].map((x) => x.textContent.trim());
      check('edit-opens-studio', !!st && st.edit && !!st.getSource() && btns.includes('Update the relief') && !btns.includes('Add to the material'), btns);
      check('edit-keeps-view-choice', !!st && st.options.view === 'top' && near(st.options.widthMM, before.w, 0.01), st && [st.options.view, st.options.widthMM]);
      st.options.invert = true; st.options.smooth = 2; st.update();
      await st.apply();
      await wait(600);
      const now = ws.doc.shapes.find((x) => x.id === before.id), nb = now ? L.model.boundsOf([now]) : null;
      check('edit-replaces-in-place', !!now && ws.doc.shapes.length === before.n && now.src !== before.src && now.rev === 1 && now.model.o.invert === true && now.model.o.smooth === 2
        && near((nb.x0 + nb.x1) / 2, before.c[0], 0.05) && near((nb.y0 + nb.y1) / 2, before.c[1], 0.05) && ws.cutOf(now).mode === 'relief' && near(ws.cutOf(now).depth, 6), now && [now.rev, now.model.o, ws.cutOf(now)]);
      check('edit-image-current', !!now && ws.images.get(now.id) && ws.images.get(now.id)._rev === 1);
      ws._compute(); await settle();
      {
        // swapped over: the middle of the pyramid is now the deepest part
        const stock = ws.stock(), sim = ws.preview.sim, q = ws.toJob(before.c);
        const mid = sim.H[Math.round((q[1] - stock.y0) / sim.cell) * sim.nx + Math.round((q[0] - stock.x0) / sim.cell)];
        check('edit-recarved', mid < -3.5, mid);
      }
      // without the model itself (the design was closed and opened again) the kept heights still open
      ws._modelRaw.clear();
      const st2 = ws.editModel(now);
      await wait(700);
      check('edit-from-kept-heights', !!st2 && st2.edit && !!st2.getSource() && st2.getSource().w === now.model.w && st2.options.invert === true, st2 && st2.getSource() && st2.getSource().w);
      if (st2) st2.close();
      // Undo brings the first picture back, on the material and in the carving
      ws.undo(); await wait(900);
      const back = ws.doc.shapes.find((x) => x.id === before.id);
      check('edit-undo', !!back && back.src === before.src && !back.rev && (ws.images.get(back.id)._rev || 0) === 0, back && back.rev);
      ws.select([before.id]);
    }
    ws.setCut({ mode: 'none' }); ws._compute();
    check('picture-not-cut', ws.doc.toolpaths.length === 0);
    ws.setCut({ mode: 'fill' });
    check('picture-never-a-pocket', ws.cutOf(ws.doc.shapes.find((x) => x.id === pic.id)).mode === 'none');
  }
}

// ---------------------------------------------------------------- 4b. the depth of a photo, worked out by a model
{
  const D = window.dabbleLib.depthai, hooks = D._test.hooks;
  let have = false, asked = 0, ran = 0;
  hooks.status = async () => ({ known: true, name: 'Depth Anything V2 Small', size: 99060839, present: have });
  hooks.download = async (onProgress) => { asked++; onProgress({ received: 50, total: 100 }); await wait(80); have = true; return { ok: true }; };
  // a stand-in for the model: near in the middle, far at the edges, whatever the picture shows
  hooks.estimate = async () => { ran++; const n = 28, data = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data[y * n + x] = Math.max(0, 1 - Math.hypot(x - 13.5, y - 13.5) / 14); return { w: n, h: n, data }; };
  check('depth-resample', (() => { const r = D.resample(new Float32Array([0, 1, 0, 1]), 2, 2, 4, 2); return near(r[0], 0, 1e-6) && near(r[3], 1, 1e-6) && r[1] > 0.1 && r[1] < r[2] && r[2] < 0.9; })());
  check('depth-normalise', (() => { const r = D.normalise(new Float32Array([2, 4, 6])); return near(r[0], 0, 1e-6) && near(r[1], 0.5, 1e-6) && near(r[2], 1, 1e-6); })());
  // a white picture with a black middle: by brightness the middle is the lowest part
  const cv = document.createElement('canvas'); cv.width = cv.height = 120; const cx = cv.getContext('2d');
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, 120, 120); cx.fillStyle = '#000'; cx.fillRect(40, 40, 40, 40);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  const st = ws.openModelStudio({ name: 'photo.png', data: await blob.arrayBuffer() });
  await wait(900);
  const mid = (s) => s.data[Math.round(s.h / 2) * s.w + Math.round(s.w / 2)];
  const s0 = st.getSource();
  check('photo-choice-shown', st.interpretRow.style.display !== 'none' && st.options.interpret === 'height' && mid(s0) < 0.1, [st.interpretRow.style.display, mid(s0)]);
  // nothing is fetched without asking; Cancel goes back to reading it as a height map
  st.setInterpret('ai'); await wait(400);
  let btn = document.querySelector('[data-key="dm-model-download"]');
  check('photo-asks-first', !!btn && asked === 0 && ran === 0 && /huggingface\.co/.test(btn.closest('.modal').textContent) && /never sent/.test(btn.closest('.modal').textContent));
  if (btn) [...btn.closest('.modal').querySelectorAll('.btn')].find((b) => b.textContent.trim() === 'Cancel').click();
  await wait(400);
  check('photo-cancel', asked === 0 && ran === 0 && st.options.interpret === 'height' && st.interpretRow.querySelector('select').value === 'height' && mid(st.getSource()) < 0.1);
  // agreed: it is downloaded, the depth is worked out, and the middle comes out high
  st.setInterpret('ai'); await wait(400);
  btn = document.querySelector('[data-key="dm-model-download"]');
  if (btn) btn.click();
  await wait(900);
  const s1 = st.getSource();
  check('photo-depth', asked === 1 && ran === 1 && s1 !== s0 && s1.w === s0.w && mid(s1) > 0.85 && s1.data[2 * s1.w + 2] < 0.2 && !document.querySelector('[data-key="dm-model-download"]'), [asked, ran, mid(s1)]);
  // the model is there now: no question, and the depth already worked out is used again
  st.setInterpret('height'); await wait(300); st.setInterpret('ai'); await wait(500);
  check('photo-depth-kept', asked === 1 && ran === 1 && mid(st.getSource()) > 0.85, [asked, ran]);
  ws.doc.shapes = []; ws.commit();
  await st.apply(); await wait(600);
  const pic = ws.doc.shapes.find((s) => s.type === 'image');
  check('photo-on-material', !!pic && pic.model && pic.model.o.interpret === 'ai' && ws.cutOf(pic).mode === 'relief', pic && pic.model && pic.model.o);
  // opened again, it is still read as a photo
  const st2 = pic ? ws.editModel(pic) : null; await wait(700);
  check('photo-edit', !!st2 && st2.options.interpret === 'ai' && st2.interpretRow.style.display !== 'none' && mid(st2.getSource()) > 0.85 && ran === 1, st2 && [st2.options.interpret, ran]);
  if (st2) st2.close();
  hooks.status = hooks.download = hooks.estimate = null;
  check('photo-desktop-only', D.available() === !!(window.dabbleNative && window.dabbleNative.modelStatus));
}

// ---------------------------------------------------------------- 5. two bits in one job
{
  ws.doc.shapes = []; ws.commit();
  const bits = ws.bits().filter((b) => b.type === 'end').sort((a, b) => b.dia - a.dia);
  const big = bits[0], small = bits[bits.length - 1];
  check('have-two-end-mills', bits.length >= 2 && big.dia > small.dia * 1.5, bits.map((b) => b.dia));
  ws.job.bit = JSON.parse(JSON.stringify(big)); ws.job.detailBit = null; ws.commit();
  const star = L.model.makeRect(0, 30, 30, 50, 34), slot = L.model.makeRect(0, 100, 30, big.dia * 0.7, 40), part = L.model.makeRect(0, 20, 20, 110, 60);
  ws.add([part, star, slot]);
  ws.select([part.id]); ws.setCut({ mode: 'outside', depth: ws.job.t });
  ws.select([star.id]); ws.setCut({ mode: 'fill', depth: 4 });
  ws.select([slot.id]); ws.setCut({ mode: 'fill', depth: 3 });
  ws._compute();
  check('one-bit-too-wide', ws.summary().warnings.some((w) => /too wide/.test(w)), ws.summary().warnings);
  check('one-bit-job', ws.jobBits().length === 1 && !ws.detailBit());
  // the Bit dialog has a place for a detail bit
  ws.bitBtn.click();
  await wait(200);
  const slots = [...document.querySelectorAll('.modal .vc-bit-slot')];
  check('bit-slots', slots.length === 2 && /Main bit/.test(slots[0].textContent) && /Detail bit/.test(slots[1].textContent) && /None/.test(slots[1].textContent), slots.map((s) => s.textContent));
  slots[1].click();
  await wait(100);
  const card = [...document.querySelectorAll('.modal .vc-card')].find((c) => c.dataset.bit === (small.name || ''));
  check('detail-card', !!card);
  if (card) card.click(); else ws.job.detailBit = JSON.parse(JSON.stringify(small));
  await wait(150);
  check('detail-set', !!ws.detailBit() && key(ws.detailBit()) === key(small) && key(ws.bit()) === key(big));
  await shot('vcnc-two-bits-dialog');
  closeDialogs();
  ws.commit();
  await wait(100);
  check('bits-chip', /^Bits/.test(ws.bitBtn.textContent) && ws.bitBtn.textContent.includes('+'), ws.bitBtn.textContent);
  ws._compute();
  const tps = ws.doc.toolpaths.map((t) => [t.type, key(t.tool) === key(big) ? 'main' : 'detail', !!t.restOf]);
  out.twoBits = tps;
  // everything the main bit cuts comes first, then the detail bit: one change
  check('two-bit-order', JSON.stringify(tps) === JSON.stringify([['pocket', 'main', false], ['pocket', 'main', false], ['profile', 'main', false], ['pocket', 'detail', true], ['pocket', 'detail', true]]), tps);
  check('two-bit-no-warning', !ws.summary().warnings.some((w) => /too wide/.test(w)), ws.summary().warnings);
  check('two-bit-job', ws.jobBits().length === 2 && key(ws.jobBits()[0]) === key(big));
  await settle();
  {
    // the narrow slot, too thin for the main bit, is cut by the detail bit; the pocket's corners are squared up by it
    const stock = ws.stock(), sim = ws.preview.sim;
    const heightAt = (p) => { const q = ws.toJob(p); return sim.H[Math.round((q[1] - stock.y0) / sim.cell) * sim.nx + Math.round((q[0] - stock.x0) / sim.cell)]; };
    const inSlot = heightAt([100 + big.dia * 0.35, 50]), corner = heightAt([30 + small.dia * 0.8, 30 + small.dia * 0.8]), middle = heightAt([55, 47]);
    out.twoBitHeights = [inSlot, corner, middle];
    check('detail-cuts-narrow-slot', near(inSlot, -3, 0.05), inSlot);
    check('detail-cuts-corner', near(corner, -4, 0.05) && near(middle, -4, 0.05), [corner, middle]);
  }
  // the detail pocket only works where the main bit could not go
  {
    const rest = C.cam.restGroups([[{ closed: true, pts: [[0, 0], [50, 0], [50, 34], [0, 34]] }]], big.dia / 2, small.dia / 2);
    const area = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
    const total = rest.flat().reduce((s, p) => s + area(p.pts), 0);
    check('rest-is-corners', rest.length === 1 && rest[0].length === 4 && total < 50 * 34 * 0.2 && total > 0, [rest.length && rest[0].length, total]);
    check('rest-none-when-it-fits', C.cam.restGroups([[{ closed: true, pts: Array.from({ length: 64 }, (_, i) => [30 * Math.cos(i / 64 * 2 * Math.PI), 30 * Math.sin(i / 64 * 2 * Math.PI)]) }]], big.dia / 2, small.dia / 2).length === 0);
  }
  // one shape can be given to one bit
  ws.select([star.id]);
  await wait(150);
  const bitRow = ws.cutPanel.querySelector('select[data-key="vc-bit"]');
  check('bit-choice-in-panel', !!bitRow && bitRow.value === 'auto' && bitRow.options.length === 3);
  ws.setCut({ bit: 'detail' }); ws._compute();
  check('shape-on-detail-bit', ws.doc.toolpaths.some((t) => t.type === 'pocket' && key(t.tool) === key(small) && !t.restOf && t.shapes.includes(star.id)) && !ws.doc.toolpaths.some((t) => key(t.tool) === key(big) && t.shapes.includes(star.id)));
  ws.setCut({ bit: 'main' }); ws._compute();
  check('shape-on-main-bit', !ws.doc.toolpaths.some((t) => key(t.tool) === key(small) && t.shapes.includes(star.id)));
  ws.setCut({ bit: 'auto' }); ws._compute();
  // the G-code is saved as one file for each bit, in order
  {
    const P = window.dabbleLib.platform, was = P.saveDialog, saved = [];
    P.saveDialog = async (o) => { saved.push(o); return 'C:/x/' + o.defaultName; };
    await ws.saveGcode();
    P.saveDialog = was;
    out.files = saved.map((s) => s.defaultName);
    check('one-file-per-bit', saved.length === 2 && / 1 - /.test(saved[0].defaultName) && / 2 - /.test(saved[1].defaultName) && saved[0].data.length > 200 && saved[1].data.length > 200, out.files);
    const whole = ws.gcode(true);
    check('whole-job-has-both', whole.tools.length === 2);
  }
  // the last look before carving says so
  const m = [...ws.toolbar.querySelectorAll('.btn')].find((b) => /Carve/.test(b.textContent));
  m.click();
  await wait(200);
  const body = document.querySelector('.modal') ? document.querySelector('.modal').textContent : '';
  check('carve-mentions-bits', /uses 2 bits/.test(body) && /one file for each bit/.test(body), body.slice(0, 200));
  await shot('vcnc-two-bits');
  closeDialogs();
  // without the detail bit the job is one bit again
  ws.job.detailBit = null; ws.commit(); ws._compute();
  await wait(200);
  check('back-to-one-bit', ws.jobBits().length === 1 && !ws.cutPanel.querySelector('select[data-key="vc-bit"]'));
}

// ---- a G-code file through Import: its lines go into the drawing, or it opens on the Machine screen of the CNC tab
{
  const enc = (t) => new TextEncoder().encode(t).buffer;
  const dialog = () => { const all = document.querySelectorAll('.modal-backdrop'); return all[all.length - 1] || null; };
  const press = (label) => { const b = dialog() && [...dialog().querySelectorAll('button')].find((x) => x.textContent.trim() === label); if (b) b.click(); return !!b; };
  const router = 'G21 G90\nG0 Z5\nG0 X10 Y10\nG1 Z-1 F200\nG1 X50 F900\nG1 Y40\nG1 X10\nG1 Y10\nG0 Z5\nM30\n';
  const before = ws.doc.shapes.length;
  ws.importData([{ name: 'plate.ngc', data: enc(router) }]); await wait(250);
  check('gcode-dialog', !!dialog() && /plate\.ngc/.test(dialog().textContent) && !!dialog().querySelector('canvas.gcode-preview'));
  check('gcode-add-button', press('Add its lines to the drawing')); await wait(250);
  const added = ws.doc.shapes.slice(before), b = added.length ? L.model.boundsOf(added) : null;
  check('gcode-drawn', !dialog() && added.length === 1 && added[0].type === 'path' && b && Math.abs(b.w - 40) < 0.05 && Math.abs(b.h - 30) < 0.05, [added.length, b]);
  ws.doc.shapes = ws.doc.shapes.slice(0, before); ws.sel = []; ws.commit();
  ws.importData([{ name: 'plate.ngc', data: enc(router) }]); await wait(250);
  check('gcode-open-button', press('Open it in the CNC tab')); await wait(600);
  const panel = app.cnc.machinePanel;
  check('gcode-to-cnc', !dialog() && app.viewMode === 'cnc' && app.cnc.mode === 'machine' && panel.program && panel.program.name === 'plate.ngc', [app.viewMode, app.cnc.mode, panel.program && panel.program.name]);
}

return { out, fails };
