// Regression checks for defects found in review: 3D group editing, laser G-code and SVG import, CNC design and machine control.
// Run: node tools/run.js --smoke=tools/smoke-regress.js --shots=<folder>
const app = window.dabble, ws = app.cnc, panel = ws.machinePanel, dev = ws.device;
const L = window.dabbleLib.laser, C = window.dabbleLib.cnc;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps;
const errors = [];
window.addEventListener('error', (e) => errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => errors.push('rejection: ' + String(e.reason && e.reason.message ? e.reason.message : e.reason)));

// ---------------- 3D editor: a group left open is put back together before the design is left
{
  const ed = app.editor, S = window.dabbleLib.doc;
  const a = S.makeShape('box', { w: 20, d: 20, h: 20 }), b = S.makeShape('box', { w: 20, d: 20, h: 20 });
  b.matrix[12] = 10;
  ed.addNode(a, { select: false, commit: false }); ed.addNode(b, { select: false, commit: false });
  ed.selection = new Set([a.id, b.id]); ed.sync(); ed.commit();
  await ed.group('union');
  const g = ed.selectedNodes()[0];
  check('3d-grouped', g && g.type === 'group');
  g.round = 2; g.roundEdges = 'top'; g.shader = 'glossy'; ed.sync(); ed.commit();
  ed.enterGroup(g);
  check('3d-editing', !!ed.editing && ed.doc.nodes.length === 2);
  await ed.exitGroup();
  const g2 = ed.doc.nodes.find((n) => n.type === 'group');
  check('3d-group-keeps-rounding', g2 && g2.round === 2 && g2.roundEdges === 'top' && g2.shader === 'glossy', g2 && [g2.round, g2.roundEdges, g2.shader]);
  ed.enterGroup(g2);
  app._markDirty();
  check('3d-leave-closes-group', (await app.confirmLeave()) === true && !ed.editing);
  const saved = JSON.parse(await window.dabbleNative.loadDesign(app.designId));
  check('3d-saved-as-group', saved.nodes.length === 1 && saved.nodes[0].type === 'group', saved.nodes.map((n) => n.type));
  // align to one shape: the anchor stays put, is outlined, and the banner says so
  {
    const p = S.makeShape('box', { w: 10, d: 10, h: 10 }), q = S.makeShape('box', { w: 10, d: 10, h: 10 });
    p.matrix[12] = -80; q.matrix[12] = -50; q.matrix[13] = 30;
    ed.addNode(p, { select: false, commit: false }); ed.addNode(q, { select: false });
    ed.select([p.id, q.id]); ed.setTool('align');
    const px = ed.bounds([p]).min.x;
    ed.alignAnchor = p.id; ed.refreshOutlines(); ed.emit('selection');
    check('align-anchor-outlined', ed.meshes.get(p.id).userData.line.material.color.getHex() === 0xff8f1f && /orange/.test(app.banner.textContent), app.banner.textContent);
    ed.align('x', 'min');
    check('align-to-anchor', near(ed.bounds([p]).min.x, px, 1e-6) && near(ed.bounds([q]).min.x, px, 1e-6), [ed.bounds([p]).min.x, ed.bounds([q]).min.x]);
    // a click on one of the shapes keeps the tool; a click on anything else ends it
    {
      const vp = ed.viewport, rect = vp.canvas.getBoundingClientRect();
      const click = (node, opts = {}) => {
        let x = rect.left + 6, y = rect.top + rect.height - 6;
        if (node) { const bb = ed.bounds([node]); const s = vp.project(bb.min.clone().add(bb.max).multiplyScalar(0.5).setZ(bb.max.z), {}); x = rect.left + s.x; y = rect.top + s.y; }
        const o = { bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', ...opts };
        vp.canvas.dispatchEvent(new PointerEvent('pointerdown', { ...o, buttons: 1 }));
        vp.canvas.dispatchEvent(new PointerEvent('pointerup', o));
      };
      const other = S.makeShape('box', { w: 10, d: 10, h: 10 });
      other.matrix[12] = -65; other.matrix[13] = -30;
      ed.addNode(other, { select: false });
      const view = { theta: vp.theta, phi: vp.phi, radius: vp.radius, target: vp.target.clone() };
      ed.fitView();
      await new Promise((r) => setTimeout(r, 900)); vp._anim = null; vp.renderNow();
      ed.select([p.id, q.id]); // the Align tool is still on
      click(q);
      check('align-click-shape-keeps-tool', ed.tool === 'align' && ed.alignAnchor === q.id, [ed.tool, ed.alignAnchor]);
      click(null);
      check('align-click-empty-ends-tool', ed.tool === 'select' && ed.alignAnchor === null, ed.tool);
      ed.select([p.id, q.id]); ed.setTool('align');
      click(other);
      check('align-click-other-shape-ends-tool', ed.tool === 'select' && ed.selection.has(other.id) && ed.selection.size === 1, [ed.tool, [...ed.selection]]);
      ed.select([p.id, q.id]); ed.setTool('mirror');
      click(q);
      check('mirror-click-shape-keeps-tool', ed.tool === 'mirror', ed.tool);
      click(null);
      check('mirror-click-empty-ends-tool', ed.tool === 'select', ed.tool);
      ed.replaceNodes([other.id], [], { select: false });
      vp._anim = null; vp.theta = view.theta; vp.phi = view.phi; vp.radius = view.radius; vp.target.copy(view.target); vp.renderNow();
      ed.select([p.id, q.id]); ed.setTool('align'); ed.alignAnchor = p.id; ed.refreshOutlines();
    }
    ed.setTool('select');
    check('align-anchor-cleared', ed.alignAnchor === null && ed.meshes.get(p.id).userData.line.material.color.getHex() !== 0xff8f1f);
    ed.replaceNodes([p.id, q.id], [], { select: false });
  }
  // a new shape dropped on another lands on the face under the pointer; the height bar is drawn
  {
    ed.setFrame(null); ed.clearSelection();
    const base = S.makeShape('box', { w: 30, d: 30, h: 20 });
    ed.addNode(base, { select: false });
    const vp = ed.viewport, rect = vp.canvas.getBoundingClientRect();
    const bb = ed.bounds([base]);
    const at = (x, y, z) => vp.project(bb.max.clone().set(x, y, z), {});
    let lit = 0;
    const drop = (pt) => {
      const n = S.makeShape('box', { w: 10, d: 10, h: 10 });
      ed.beginPlace(n);
      const opt = { clientX: rect.left + pt.x, clientY: rect.top + pt.y, bubbles: true, button: 0, pointerId: 1 };
      window.dispatchEvent(new PointerEvent('pointermove', opt));
      const hl = ed._faceHL;
      lit = !!hl && hl.group.visible && hl.region.tris.size;
      vp.canvas.dispatchEvent(new PointerEvent('pointerdown', opt));
      return ed.doc.nodes.includes(n) ? n : null;
    };
    const top = drop(at((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, bb.max.z));
    check('drop-face-highlighted', lit >= 1 && !ed._faceHL.group.visible, lit);
    check('drop-on-top-face', top && near(ed.bounds([top]).min.z, bb.max.z, 0.05), top && ed.bounds([top]).min.z);
    ed.select([base.id]); app.gizmo.layout();
    check('height-bar-shown', app.gizmo.hbar.style.display !== 'none' && parseFloat(app.gizmo.hbar.style.width) > 14, [app.gizmo.hbar.style.display, app.gizmo.hbar.style.width]);
    // seen from below, the height handle sits on the underside and drags it down past the plate
    {
      const gz = app.gizmo, vp = app.viewport;
      ed.select([base.id]); gz.refresh();
      const cam = vp.camera, saved = cam.position.clone();
      cam.position.z = -Math.abs(saved.z) - 50; cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true); gz.layout();
      const below = gz.below && gz.liftItem.el.classList.contains('gz-lift-down');
      const b0 = ed.bounds([base]), m0 = base.matrix.slice();
      const handle = document.querySelector('.gz-top'), r = handle.getBoundingClientRect();
      const o = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, button: 0, pointerId: 1 };
      handle.dispatchEvent(new PointerEvent('pointerdown', o));
      handle.dispatchEvent(new PointerEvent('pointermove', { ...o, clientY: o.clientY + 60 }));
      handle.dispatchEvent(new PointerEvent('pointerup', { ...o, clientY: o.clientY + 60 }));
      const b1 = ed.bounds([base]);
      check('height-from-below', below && near(b1.max.z, b0.max.z, 1e-3) && b1.min.z < b0.min.z - 1, [below, b0.min.z, b0.max.z, b1.min.z, b1.max.z]);
      base.matrix = m0; ed.sync();
      cam.position.copy(saved); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true); gz.layout();
      check('height-from-above', !gz.below, gz.below);
    }
    // clicking a rotate handle leaves an angle box; a typed angle (hundredths) applies after a pause
    {
      const gz = app.gizmo, h = document.querySelector('.gz-rot-z');
      const r0 = h.getBoundingClientRect(), o = { clientX: r0.left + 5, clientY: r0.top + 5, bubbles: true, button: 0, pointerId: 1 };
      h.dispatchEvent(new PointerEvent('pointerdown', o)); h.dispatchEvent(new PointerEvent('pointerup', o));
      const box = document.querySelector('.gz-rotbox');
      check('rotate-box-open', !!box && !!gz.rotEdit);
      const angle = () => Math.atan2(base.matrix[1], base.matrix[0]) * 180 / Math.PI;
      if (box) {
        const inp = box.querySelector('input');
        inp.value = '12.34'; inp.dispatchEvent(new Event('input'));
        check('rotate-waits', Math.abs(angle()) < 1e-6, angle());
        await wait(1300);
        check('rotate-live', near(angle(), 12.34, 1e-6) && !!document.querySelector('.gz-rotbox'), angle());
        inp.value = '-5.5'; inp.dispatchEvent(new Event('input')); await wait(1300);
        check('rotate-replaces', near(angle(), -5.5, 1e-6), angle());
        vp.canvas.dispatchEvent(new PointerEvent('pointerdown', { ...o, bubbles: true }));
        window.dispatchEvent(new PointerEvent('pointerup', o));
        check('rotate-box-closes', !document.querySelector('.gz-rotbox') && !gz.rotEdit);
        ed.select([base.id]); ed.rotateSelection('z', 5.5);
      }
      // typed sizes apply after a pause, while the box is still open
      ed.select([base.id]); gz.layout();
      gz.labels.x.el.click();
      const li = gz.labels.x.el.querySelector('input');
      if (li) {
        li.value = '25'; li.dispatchEvent(new Event('input')); await wait(1300);
        const bx = ed.bounds([base]);
        check('size-live', near(bx.max.x - bx.min.x, 25, 0.01) && !!gz.labels.x.el.querySelector('input'), bx.max.x - bx.min.x);
        li.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      } else check('size-live', false, 'no input');
      ed.select([base.id]); ed.setSize('x', 20);
    }
    // Diamond Prism: points on the X and Y axes, 20 mm point to point
    {
      const Geo = window.dabbleLib.geometry;
      const Sh = window.dabbleLib.shapes; const g = Geo.getGeometry(Sh.nodeFromCatalog(Sh.CATALOG.find((c) => c.id === 'rhombus'))); g.computeBoundingBox();
      const bb2 = g.boundingBox, pos = g.attributes.position;
      let tip = false;
      for (let i = 0; i < pos.count; i++) if (near(pos.getX(i), 10, 1e-4) && near(pos.getY(i), 0, 1e-4)) tip = true;
      check('diamond-prism', tip && near(bb2.max.x - bb2.min.x, 20, 1e-4) && near(bb2.max.y - bb2.min.y, 20, 1e-4), [bb2.min.toArray(), bb2.max.toArray()]);
    }
    // edge segments: more steps give a smoother, still closed round; shape bevel segments go to 120
    {
      const Geo = window.dabbleLib.geometry;
      const tri = (segs) => { const g = Geo.getGeometry({ ...base, round: 2, roundSegs: segs }); return [g.attributes.position.count / 3, window.dabbleLib.solid.inspectSolid(g).closed]; };
      const [t2, c2] = tri(2), [t24, c24] = tri(24);
      check('edge-segments', c2 && c24 && t24 > t2 * 4, [t2, t24]);
      const cyl = window.dabbleLib.shapes.KINDS.cylinder.params.find((q) => q.key === 'segments');
      check('bevel-segments-120', cyl.max === 120 && !!cyl.auto && Geo.MAX_ROUND_SEGS === 120, cyl.max);
      // Auto: within 0.01 mm of a true curve, and it follows the size on the plate
      check('auto-segments', Geo.autoSegments(2) === 8 && Geo.autoSegments(5) === 13 && Geo.autoSegments(0.5) >= 2, [Geo.autoSegments(2), Geo.autoSegments(5)]);
      const autoTris = (scale) => { const m = base.matrix.slice(); m[0] *= scale; m[5] *= scale; m[10] *= scale;
        return Geo.getGeometry({ ...base, matrix: m, round: 2, roundSegs: 'auto' }).attributes.position.count / 3; };
      check('auto-edge-segments', autoTris(1) === Geo.getGeometry({ ...base, round: 2, roundSegs: Geo.autoSegments(2) }).attributes.position.count / 3, [autoTris(1), autoTris(3)]);
      // a stretched box keeps a true 10 mm radius: 100 x 100 x 20 leaves an 80 mm flat top
      const Sh = window.dabbleLib.shapes;
      const topSpan = (node) => { const g = Geo.bakedWorldGeometry(node, false), p = g.attributes.position; let zt = -Infinity, x = 0;
        for (let i = 0; i < p.count; i++) zt = Math.max(zt, p.getZ(i));
        for (let i = 0; i < p.count; i++) if (p.getZ(i) > zt - 1e-3) x = Math.max(x, Math.abs(p.getX(i)));
        g.computeBoundingBox(); return [2 * x, g.boundingBox.max.x - g.boundingBox.min.x, zt - g.boundingBox.min.z]; };
      const rb = Sh.nodeFromCatalog(Sh.CATALOG.find((c) => c.id === 'box')); rb.params.radius = 10; rb.matrix = [5, 0, 0, 0, 0, 5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      const [flat, wide, tall] = topSpan(rb);
      check('box-true-radius', near(flat, 80.02, 0.05) && near(wide, 100, 1e-3) && near(tall, 20, 1e-3), [flat, wide, tall]);
      // rounded cylinder and Edges rounds keep their size too
      const pc = Sh.nodeFromCatalog(Sh.CATALOG.find((c) => c.id === 'pill')); pc.matrix = [4, 0, 0, 0, 0, 4, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      check('cylinder-true-bevel', near(topSpan(pc)[0], 80 - 6, 0.1), topSpan(pc));
      const eb = Sh.nodeFromCatalog(Sh.CATALOG.find((c) => c.id === 'box')); eb.round = 3; eb.roundEdges = 'top'; eb.matrix = [3, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      check('edges-true-radius', near(topSpan(eb)[0], 60 - 6, 0.5), topSpan(eb));
      // the Shape panel's Length / Width / Height
      ed.select([base.id]); const before = ed.shapeSize(base); ed.setShapeSize(0, 37.5);
      const after = ed.shapeSize(ed.node(base.id));
      check('shape-size', near(after[0], 37.5, 1e-3) && near(after[1], before[1], 1e-3) && near(after[2], before[2], 1e-3), [before, after]);
      ed.setShapeSize(0, before[0]);
      const cn = window.dabbleLib.shapes.nodeFromCatalog(window.dabbleLib.shapes.CATALOG.find((c) => c.id === 'pill'));
      const autoCyl = Geo.getGeometry({ ...cn, params: { ...cn.params, segments: 'auto' } }), fixed = Geo.getGeometry({ ...cn, params: { ...cn.params, segments: Geo.autoSegments(cn.params.bevel) } });
      check('auto-bevel-segments', autoCyl.attributes.position.count === fixed.attributes.position.count, [autoCyl.attributes.position.count, fixed.attributes.position.count]);
      // tube: short by default, wall and bevel in millimetres, Diameter and Height, and edges that round without closing the hole
      {
        const Sol = window.dabbleLib.solid, tubeOf = () => Sh.nodeFromCatalog(Sh.CATALOG.find((c) => c.id === 'tube'));
        const K = 24 * Math.sin(Math.PI / 24); // area of a 48-sided polygon over its radius squared
        const tb = tubeOf(), plain = Sol.inspectSolid(Geo.getGeometry(tb)), real = (i) => i.volume * tb.matrix[10]; // geometry is in the node's own units
        check('tube-default-size', ed.shapeSize(tb).every((v, i) => near(v, [20, 20, 6][i], 1e-3)), ed.shapeSize(tb));
        check('tube-solid', plain.closed && plain.genus === 1 && near(real(plain), K * (100 - 56.25) * 6, 0.5), [plain, real(plain)]);
        const wide = tubeOf(); wide.matrix = [3, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
        const wi = Sol.inspectSolid(Geo.getGeometry(wide)), wv = wi.volume * 9;
        check('tube-true-wall', wi.closed && near(wv, K * (900 - 27.5 * 27.5) * 20, 3), wv);
        for (const edges of ['all', 'upper', 'top', 'bottom']) {
          Geo.stats.roundSkipped = null;
          const t0 = performance.now();
          const rg = Geo.getGeometry({ ...tb, round: 1, roundEdges: edges }), ri = Sol.inspectSolid(rg);
          rg.computeBoundingBox();
          const sz = [rg.boundingBox.max.x - rg.boundingBox.min.x, (rg.boundingBox.max.z - rg.boundingBox.min.z) * tb.matrix[10]];
          check('tube-edges-' + edges, !Geo.stats.roundSkipped && ri.closed && ri.genus === 1 && real(ri) < real(plain) - 1 && real(ri) > real(plain) * 0.9
            && near(sz[0], 20, 1e-3) && near(sz[1], 6, 1e-3) && performance.now() - t0 < 500, [Geo.stats.roundSkipped, ri, sz, plain.volume]);
        }
        const bv = Sol.inspectSolid(Geo.getGeometry({ ...tb, params: { ...tb.params, bevel: 1, segments: 6 } }));
        check('tube-bevel', bv.closed && bv.genus === 1 && real(bv) < real(plain) - 1, bv);
        // the Shape panel: Diameter and Height first, then the wall, sides, bevel and its segments
        ed.addNode(tb); ed.select([tb.id]);
        const labels = () => [...document.querySelectorAll('.insp-section .param label')].map((l) => l.textContent.trim());
        check('tube-panel-order', labels().slice(0, 6).join('|') === 'Diameter (mm)|Height (mm)|Wall Thickness|Sides|Bevel|SegmentsAuto', labels().slice(0, 7));
        const dia = document.querySelector('.insp-section .param input[type=number][aria-label="Diameter (mm)"]');
        dia.value = 32; dia.dispatchEvent(new Event('change'));
        const sz = ed.shapeSize(ed.node(tb.id));
        check('tube-diameter', near(sz[0], 32, 1e-3) && near(sz[1], 32, 1e-3) && near(sz[2], 6, 1e-3), sz);
        // a six-sided tube still has one diameter, across its corners
        ed.setParam('sides', 6, true); ed.emit('selection');
        const hex = ed.shapeSize(ed.node(tb.id));
        check('tube-hex-diameter', labels()[0] === 'Diameter (mm)' && +document.querySelector('.insp-section .param input[type=number][aria-label="Diameter (mm)"]').value === 32 && near(hex[0], 32, 1e-3) && near(hex[1], 32 * Math.sqrt(3) / 2, 1e-2), [labels()[0], hex]);
        ed.setShapeDiameter(24);
        const hex2 = ed.shapeSize(ed.node(tb.id));
        check('tube-hex-resize', near(hex2[0], 24, 1e-3) && near(hex2[1], 24 * Math.sqrt(3) / 2, 1e-2) && near(hex2[2], 6, 1e-3), hex2);
        ed.setShapeSize(0, 40);
        ed.emit('selection');
        check('tube-oval-shows-length-width', labels().slice(0, 3).join('|') === 'Length (mm)|Width (mm)|Height (mm)', labels().slice(0, 3));
        ed.replaceNodes([tb.id], [], { select: false });
      }
    }
    // Ctrl keeps a drop on the workplane even over a shape
    const n2 = S.makeShape('box', { w: 10, d: 10, h: 10 });
    ed.clearSelection(); app.gizmo.layout();
    ed.beginPlace(n2);
    const c2 = at((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, bb.max.z);
    const o2 = { clientX: rect.left + c2.x, clientY: rect.top + c2.y, bubbles: true, button: 0, pointerId: 1, ctrlKey: true };
    window.dispatchEvent(new PointerEvent('pointermove', o2));
    vp.canvas.dispatchEvent(new PointerEvent('pointerdown', o2));
    const onPlate = ed.doc.nodes.includes(n2);
    check('drop-ctrl-on-workplane', onPlate && near(ed.bounds([n2]).min.z, 0, 0.05), onPlate && ed.bounds([n2]).min.z);
    ed.replaceNodes([base.id, ...(top ? [top.id] : []), ...(onPlate ? [n2.id] : [])], [], { select: false });
  }
  // generators at awkward sizes: a small thick-walled lid stays a lid, a short clip's hook stays on its arm
  {
    const Geo = window.dabbleLib.geometry;
    const size = (kind, params) => { const n = S.makeShape(kind, params); const g = Geo.getGeometry(n); g.computeBoundingBox(); return [g.boundingBox.max.x - g.boundingBox.min.x, g.boundingBox.max.y - g.boundingBox.min.y, g.boundingBox.max.z - g.boundingBox.min.z]; };
    const lid = size('lidbox', { width: 20, depth: 20, height: 20, wall: 5, radius: 0, lip: 4, clearance: 0.2, part: 'lid' });
    check('lidbox-thick-wall', near(lid[0], 20, 0.1) && near(lid[1], 20, 0.1), lid);
    const clip = size('snapclip', { length: 5, width: 6, thickness: 1.6, hook: 6, base: 0 });
    check('snapclip-short-arm', near(clip[0], 5, 0.1), clip);
  }
  // undo right after opening a group brings the whole group back: it is drawn solid, not as a ghost
  const g3 = ed.doc.nodes.find((n) => n.type === 'group');
  ed.enterGroup(g3); ed.undo();
  check('3d-undone-group-not-ghost', !!ed.node(g3.id) && ed.meshes.get(g3.id).userData.solidMaterial.opacity === 1, ed.node(g3.id) && ed.meshes.get(g3.id).userData.solidMaterial.opacity);
  await ed.exitGroup();
  // mesh mode: a separated piece comes and goes with its step, and Cancel leaves no copy behind
  const bx = S.makeShape('box', { w: 20, d: 20, h: 20 });
  bx.matrix[12] = 60;
  ed.addNode(bx);
  const mode = app.meshMode;
  const pickFace = () => { mode.refine(); mode.refine(); mode.generateGroups(30); mode.sel[0] = 1; mode._refreshOverlays(); mode.selectGroups(); return mode.selCount; };
  ed.select([bx.id]); app.meshPanel.enter('select'); await wait(80);
  check('mesh-mode-entered', mode.active);
  if (mode.active) {
    const n0 = ed.doc.nodes.length, face = pickFace();
    check('mesh-separate', face > 0 && !!mode.extract(0, true) && ed.doc.nodes.length === n0 + 1, [face, ed.doc.nodes.length - n0]);
    mode.undo(); check('mesh-separate-undo', ed.doc.nodes.length === n0, ed.doc.nodes.length - n0);
    mode.redo(); check('mesh-separate-redo', ed.doc.nodes.length === n0 + 1, ed.doc.nodes.length - n0);
    mode.selectAll(); check('mesh-separate-everything-refused', mode.extract(0, true) === null && ed.doc.nodes.length === n0 + 1);
    mode.exit(false); check('mesh-separate-cancel', ed.doc.nodes.length === n0 && !!ed.node(bx.id), ed.doc.nodes.length - n0);
    // reducing part of a mesh keeps its face groups, and leaves the reduced faces selected
    ed.select([bx.id]); app.meshPanel.enter('select'); await wait(80);
    const sc = pickFace(), nt = mode.M.t.length / 3;
    check('mesh-reduce-part', mode.reduce(50) === true && mode.M.t.length / 3 < nt && !!mode.M.g && mode.M.g.length === mode.M.t.length / 3 && mode.selCount > 0 && mode.selCount < sc, [sc, mode.selCount, nt, mode.M.t.length / 3, !!mode.M.g]);
    mode.exit(false);
  }
}

// ---------------- laser
{
  const G = L.gcode, M = L.model;
  const doc = M.newLaserDoc();
  doc.shapes.push(M.makeRect(1, 10, 10, 20, 20), M.makeRect(2, 50, 10, 20, 20));
  Object.assign(M.layerOf(doc, 1), { zOffset: -3 }); M.layerOf(doc, 2);
  const machine = G.machineOf({ zEnabled: true });
  const text = G.toGcode(G.planJob(doc, machine, () => null, {}), doc, machine);
  const zs = text.split('\n').filter((l) => /\bZ-?\d/.test(l));
  check('laser-z-restored', zs.length >= 2 && /Z-3/.test(zs[0]) && /Z0(\.0+)?\b/.test(zs[1]), zs);
  const plasma = G.machineOf({ flavor: 'plasma', framePower: 5 });
  const frame = G.frameGcode(G.planJob(doc, plasma, () => null, {}), doc, plasma, false);
  check('plasma-frame-no-torch', !/M3/.test(frame), frame);
  const laserFrame = G.frameGcode(G.planJob(doc, G.machineOf({ framePower: 5 }), () => null, {}), doc, G.machineOf({ framePower: 5 }), false);
  check('laser-frame-still-lit', /M3 S/.test(laserFrame));
  const IO = L.io;
  const s1 = IO.importSVG('<svg xmlns="http://www.w3.org/2000/svg" stroke-width="2" width="100mm" height="50mm" viewBox="0 0 1000 500"><rect x="0" y="0" width="1000" height="500" fill="none" stroke="black"/></svg>');
  const b1 = M.boundsOf(s1);
  check('svg-width-not-stroke-width', s1.length === 1 && near(b1.w, 100, 0.01) && near(b1.h, 50, 0.01), b1);
  const s2 = IO.importSVG('<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100"><rect x="1" y="1" width="10" height="10" stroke="black" fill="none"/><rect display="none" x="20" y="1" width="10" height="10" stroke="black" fill="none"/><g style="display:none"><rect x="40" y="1" width="10" height="10" stroke="black" fill="none"/></g></svg>');
  check('svg-hidden-skipped', s2.length === 1, s2.length);
  const s3 = IO.importSVG('<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100"><polyline points="0,0 10,0 10,10" stroke="red"/><polyline points="20,0 30,0 30,10" stroke="red" fill="blue"/><path d="M40 0h10v10z"/></svg>');
  // DXF: our own layer names come back onto the same layers
  const d2 = M.newLaserDoc();
  d2.shapes.push(M.makeRect(3, 10, 10, 20, 20), M.makeRect(7, 50, 10, 20, 20));
  const back = IO.importDXF(IO.exportDXF(d2, machine));
  check('dxf-keeps-layers', back.map((s) => s.layer).sort((a, b) => a - b).join() === '3,7', back.map((s) => s.layer));
  // a <symbol> nobody uses is not part of the drawing
  const s4 = IO.importSVG('<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100"><symbol id="s"><rect x="1" y="1" width="10" height="10" stroke="black" fill="none"/></symbol><rect x="30" y="1" width="10" height="10" stroke="black" fill="none"/></svg>');
  check('svg-symbol-template-skipped', s4.length === 1, s4.length);
  // engraving at the edge: the overscan run-up leaves the work area, and that is said
  const edge = (x) => { const d = M.newLaserDoc(); d.shapes.push(M.makeRect(1, x, 10, 20, 20)); Object.assign(M.layerOf(d, 1), { mode: 'fill', overscan: 5 }); return G.planJob(d, G.machineOf({}), () => null, {}).warnings; };
  check('overscan-off-bed-warned', edge(0).some((w) => /overscan/i.test(w)), edge(0));
  check('overscan-inside-quiet', !edge(60).some((w) => /overscan|outside/i.test(w)), edge(60));
  check('svg-open-line-stays-open', s3.length === 3 && s3[0].subs[0].closed === false && s3[1].subs[0].closed === true && s3[2].subs[0].closed === true, s3.map((s) => s.subs[0].closed));
}

// ---------------- CNC design
document.querySelector('.btn[data-mode="cnc"]').click();
await wait(400);
const r1 = L.model.makeRect(0, 30, 30, 40, 30), r2 = L.model.makeRect(0, 100, 30, 40, 30);
ws.add([r1, r2]); ws.select([r1.id, r2.id]);
let tp = ws.addToolpath('profile');
ws._compute();
const count = () => ((ws.computed.get(tp.id) || {}).sections || []).reduce((n, s) => n + s.paths.length, 0);
check('cnc-two-paths', tp.shapes.length === 2 && count() === 2);
ws.group(); ws._compute();
check('cnc-group-keeps-toolpath', tp.shapes.length === 2 && count() === 2, [tp.shapes.length, count()]);
const gid = ws.sel[0];
ws.select([gid]); const tg = ws.addToolpath('pocket'); ws._compute();
ws.transform(L.model.translate(20, 10)); ws.commit(); ws._compute();
{
  const sec = ws.computed.get(tp.id).sections[0]; let x0 = 1e9; for (const p of sec.paths) for (const q of p.pts) x0 = Math.min(x0, q[0]);
  check('cnc-grouped-shapes-follow-group', near(x0, 50 - 3.175), x0);
}
ws.ungroup(); ws._compute();
check('cnc-ungroup-keeps-toolpaths', tp.shapes.length === 2 && count() === 2 && tg.shapes.length === 2 && ws.computed.get(tg.id).sections.length === 1, [tp.shapes, tg.shapes]);
ws.select([r1.id, r2.id]);
ws.transform(L.model.translate(0, 0)); // no-op, keeps selection
ws.doc.shapes.find((s) => s.id === r2.id).m = L.model.translate(60, 40); ws.commit(); // overlap the two
L.tools.boolean(ws, 'union'); ws._compute();
check('cnc-weld-keeps-toolpath', tp.shapes.length === 1 && tp.shapes[0] === ws.sel[0] && count() === 1, [tp.shapes, ws.sel, count()]);
ws.select(tp.shapes); ws.remove(); ws._compute();
check('cnc-delete-empties-toolpath', tp.shapes.length === 0 && count() === 0);
ws.undo(); ws._compute();
tp = ws.doc.toolpaths.find((t) => t.id === tp.id);
check('cnc-undo-restores', tp.shapes.length === 1 && count() === 1);
// property bar follows the units
ws.select(tp.shapes); ws.job.units = 'in'; ws.commit(); ws.anchor = 6; ws._renderProps();
{
  const b = L.model.boundsOf(ws.selected());
  const inputs = [...ws.propBar.querySelectorAll('input')];
  check('cnc-props-in-inches', near(parseFloat(inputs[2].value), b.w / 25.4, 0.001), [inputs[2].value, b.w]);
  inputs[2].value = '2'; inputs[2].dispatchEvent(new Event('change'));
  check('cnc-props-typed-inches', near(L.model.boundsOf(ws.selected()).w, 50.8, 0.01), L.model.boundsOf(ws.selected()).w);
}
ws.job.units = 'mm'; ws.commit();
// align to the shape picked last: it stays put and the other moves to it
{
  const keep = [...ws.sel];
  const k1 = L.model.makeRect(0, 10, 200, 20, 20), k2 = L.model.makeRect(0, 150, 240, 30, 30);
  ws.add([k1, k2]); ws.select([k1.id, k2.id]); ws.alignKey = k2.id;
  ws.align('x', 0);
  const b1 = L.model.boundsOf([ws.doc.shapes.find((s) => s.id === k1.id)]), b2 = L.model.boundsOf([ws.doc.shapes.find((s) => s.id === k2.id)]);
  check('2d-align-to-last-picked', near(b2.x0, 150) && near(b1.x0, 150), [b1.x0, b2.x0]);
  ws.select([k1.id, k2.id]); ws.align('x', 1);
  check('2d-box-selection-meets-at-edges', near(L.model.boundsOf([ws.doc.shapes.find((s) => s.id === k1.id)]).x0, 160), L.model.boundsOf([ws.doc.shapes.find((s) => s.id === k1.id)]).x0);
  ws.select([k1.id, k2.id]); ws.remove(); ws.select(keep);
}
// X and Y count from the job's XY zero, the rulers' units follow the job, and undo covers variable text
{
  const was = ws.job.xyZero, unitsWere = ws.job.units;
  ws.job.units = 'in'; ws.job.xyZero = 'c'; ws.commit(); ws.anchor = 6; ws._renderProps();
  const b = L.model.boundsOf(ws.selected()), [jx, jy] = ws.toJob([b.x0, b.y1]);
  const inputs = [...ws.propBar.querySelectorAll('input')];
  check('cnc-props-from-xy-zero', near(parseFloat(inputs[0].value), jx / 25.4, 0.001) && near(parseFloat(inputs[1].value), jy / 25.4, 0.001), [inputs[0].value, inputs[1].value, jx / 25.4, jy / 25.4]);
  inputs[0].value = '0'; inputs[0].dispatchEvent(new Event('change'));
  check('cnc-props-typed-from-xy-zero', near(L.model.boundsOf(ws.selected()).x0, ws.job.w / 2, 0.01), L.model.boundsOf(ws.selected()).x0);
  ws.machine.gridSnap = 2.54; ws.refresh();
  check('cnc-snap-in-job-units', /snap 0\.1 in/.test(ws.statusBar.textContent), ws.statusBar.textContent);
  ws.machine.gridSnap = 0;
  ws.job.xyZero = was; ws.job.units = unitsWere; ws.commit();
  ws.doc.variables = { serial: 5, step: 1, autoAdvance: true, csv: null, row: 0 }; ws.commit();
  ws.doc.variables.serial = 6; ws.commit();
  ws.undo();
  check('undo-covers-variable-text', ws.doc.variables && ws.doc.variables.serial === 5, ws.doc.variables);
  ws.undo();
  check('undo-removes-variable-text', !ws.doc.variables, ws.doc.variables);
}
// typed-but-not-entered text survives a redraw, and a pressed button is not pulled out from under the mouse
await wait(50);
{
  const f = ws.jobPanel.querySelector('[data-key="job-t"]');
  f.focus(); f.value = '45'; f.dispatchEvent(new Event('input', { bubbles: true }));
  ws._renderLayers(); await wait(40);
  const f2 = ws.jobPanel.querySelector('[data-key="job-t"]');
  check('cnc-typed-text-survives', f2.value === '45' && document.activeElement === f2, f2.value);
  f2.dispatchEvent(new FocusEvent('blur')); await wait(40);
  check('cnc-typed-text-commits', ws.job.t === 45, ws.job.t);
  ws.job.t = 18; ws.commit(); await wait(40);
  const btn = ws.outPanel.querySelector('.btn-primary');
  ws.side.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  ws._renderLayers(); await wait(40);
  check('cnc-button-survives-press', btn.isConnected);
  window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); await wait(160);
  check('cnc-redraw-after-release', !btn.isConnected);
}
// "More options" stays open
ws.tpSel = tp.id; ws.refresh(); await wait(40);
{
  const det = ws.tpPanel.querySelector('.cnc-more'); det.open = true; det.dispatchEvent(new Event('toggle'));
  ws._renderLayers(); await wait(40);
  check('cnc-more-stays-open', ws.tpPanel.querySelector('.cnc-more').open === true);
}
// Escape closes the preview even with the slider focused
ws.openPreview(); await wait(300);
ws.preview.slider.focus();
ws.preview.slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
check('cnc-escape-from-slider', !ws.previewEl.classList.contains('open'));
// a design loaded while the tab is closed is fitted when the tab opens
document.querySelector('.btn[data-mode="workspace-3d"]').click(); await wait(200);
{
  const d = JSON.parse(JSON.stringify(ws.getDoc())); d.job.w = 1200; d.job.h = 1200;
  ws.load(d);
  document.querySelector('.btn[data-mode="cnc"]').click(); await wait(300);
  const c = ws.toScreen([1200, 1200]);
  check('cnc-refit-on-open', c[0] < ws.w && c[1] < ws.h && c[0] > 0, [c, ws.w, ws.h]);
  d.job.w = 300; d.job.h = 300; ws.load(d); ws._compute();
}

// ---------------- CNC machine
ws.job.zZero = 'bed'; ws.job.units = 'in'; ws.commit(); ws._compute();
ws.sendToMachine(); await wait(400);
check('machine-stock-follows-z-zero', panel.program.stock.zTop === 18 && near(panel.program.parsed.stats.min[2], -0.3, 0.01), [panel.program.stock, panel.program.parsed.stats.min]);
const machine = new C.GrblSim({ speed: 1e9 });
await panel.connect(machine); await wait(1000);
check('queried-once', panel.consoleLog.textContent.split('[VER:').length === 2, panel.consoleLog.textContent.split('[VER:').length - 1);
// an inch job leaves the controller in inches; probing must still work in millimetres and then hand inches back
await dev.send('G20');
machine.probeAt = { x: null, y: null, z: -20 };
check('probe-in-inch-mode', !!(await C.wizards.probeZ(panel)));
await wait(500);
check('probe-mm-distances', near(dev.status.wco[2], -35) && near(dev.status.wpos[2], 20), [dev.status.wco, dev.status.wpos]);
await dev.send('$G', { echo: false });
check('inches-handed-back', /G20/.test(dev.modal) && /G90/.test(dev.modal), dev.modal);
await C.wizards.runMacro(panel, 'G91 G0 Z10\nG90'); await dev.idle(5000);
check('macro-in-mm', near(dev.status.wpos[2], 30), dev.status.wpos);
await dev.send('G21');
// a failed probe, then Home: absolute mode is restored there too
await dev.send('$22=1');
machine.probeAt.z = -999;
check('probe-fails', (await C.wizards.probeZ(panel)) === null); await wait(400);
await panel.home(); await wait(600);
await dev.send('$G', { echo: false });
check('home-restores-absolute', dev.status.state === 'Idle' && /G90/.test(dev.modal), [dev.status.state, dev.modal]);
// the same failed probe, cleared by typing $X in the console
machine.probeAt.z = -999;
check('probe-fails-again', (await C.wizards.probeZ(panel)) === null); await wait(400);
panel.consoleInput.value = '$X';
panel.consoleInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(700);
await dev.send('$G', { echo: false });
check('console-unlock-restores-absolute', dev.status.state === 'Idle' && /G90/.test(dev.modal), [dev.status.state, dev.modal]);
machine.probeAt.z = -20;
// check mode: a job finishes
await dev.send('$C'); await wait(400);
panel.loadProgram({ name: 'check.gcode', text: 'G21 G90\nG1 X5 F100\nG1 X0\n' });
const checked = await Promise.race([panel.start({ confirm: false }), wait(4000).then(() => 'timeout')]);
check('check-mode-job-finishes', checked && checked.done === true, checked);
await dev.send('$C'); await wait(400);
// jogging: nothing may start by itself later, and a held key does not pile up moves
machine.speed = 1;
const homing = dev.send('$H');
await wait(150);
panel.step = 0; panel.jogStart([1, 0, 0]); panel.jogEnd();
check('no-jog-queued-behind-homing', !dev.manual.some((m) => m.line.startsWith('$J=')), dev.manual.map((m) => m.line));
await homing; await wait(600);
check('still-after-homing', dev.status.state === 'Idle' && near(dev.status.mpos[0], -1), [dev.status.state, dev.status.mpos]);
panel.step = 10; panel._renderSteps();
for (let i = 0; i < 40; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', repeat: i > 0, bubbles: true, cancelable: true }));
check('key-repeat-does-not-pile-up', dev.manual.length + dev.inflight.length <= 2, [dev.manual.length, dev.inflight.length]);
dev.jogCancel(); await wait(500);
check('jog-cancel-leaves-sender-working', (await Promise.race([dev.send('G90'), wait(1500).then(() => 'timeout')])) === 'ok');
// soft limits on: a held jog asks only for the room there is
await dev.send('$20=1'); await dev.send('$$', { echo: false }); await wait(300);
panel.step = 0;
panel.jogStart([-1, 0, 0]); await wait(700);
check('hold-jog-with-soft-limits', dev.status.state === 'Jog', dev.status.state);
panel.jogEnd(); await wait(500);
check('hold-jog-stops', dev.status.state === 'Idle', dev.status.state);
await dev.send('$20=0');
// Stop waits until the machine has really stopped before resetting it (a reset while slowing down loses position: ALARM:3)
panel.loadProgram({ name: 'stop.gcode', text: 'G21 G90\nG1 X-300 F600\nG1 X-1\n' });
const halted = panel.start({ confirm: false });
await wait(800);
check('running-before-stop', dev.status.state === 'Run', dev.status.state);
dev.alarm = null;
await dev.stop(); await halted; await wait(500);
check('stop-waits-for-standstill', !(dev.alarm && dev.alarm.code === 3), dev.alarm);
if (dev.status.state === 'Alarm') await dev.send('$X');
await wait(300);
// disconnecting in the middle of a job stops the machine first
panel.loadProgram({ name: 'long.gcode', text: 'G21 G90\nG1 X-300 F600\nG1 X-1\n' });
const running = panel.start({ confirm: false });
await wait(800);
check('running', dev.status.state === 'Run', dev.status.state);
await panel.disconnect();
const ended = await running;
check('disconnect-stops-machine', ended && !ended.done && !machine.moving && machine.modal.spindle === 5, [ended, machine.moving]);
if (errors.length) fails.push('errors: ' + JSON.stringify(errors.slice(0, 6)));
return { fails };
