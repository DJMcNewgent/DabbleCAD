// Plane cut you can see: a plane through the selection that is slid and tilted with handles in the
// view, and typed numbers beside them, before anything is cut.
import * as THREE from 'three';
import { h, clear, button, icon, toast } from './dom.js';
import { calcInput } from '../core/expr.js';
import * as ops from '../core/meshops.js';

const DEG = Math.PI / 180;
const UNIT = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
// each way of cutting has two directions across it that the plane can lean towards (the first × the second = the cut direction)
const ACROSS = { x: ['y', 'z'], y: ['z', 'x'], z: ['x', 'y'] };
const round2 = (v) => Math.round(v * 100) / 100;

export class PlaneCutter {
  constructor(app) {
    this.app = app;
    this.ed = app.editor;
    this.vp = app.viewport;
    this.on = false;
    this.bar = h('div', { class: 'section-bar cut-bar', role: 'group', 'aria-label': 'Plane cut' });
    this.bar.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.bar.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    this.layer = h('div', { class: 'gizmo-layer cut-layer' });
    this.layer.style.display = 'none';
    const grip = (cls, title, child, onDown) => {
      const el = h('div', { class: 'gz-handle ' + cls, title }, child);
      el.addEventListener('pointerdown', onDown);
      this.layer.append(el);
      return el;
    };
    this.moveEl = grip('cut-move', 'Drag to slide the plane through the shape', icon('arrowUp', 20), (e) => this._slide(e));
    this.tiltEl = [0, 1].map((k) => grip('gz-rot cut-tilt', 'Drag to tilt the plane (Shift: 15° steps)', h('span', { class: 'gz-rot-face' }, icon('rotate', 22)), (e) => this._tilt(e, k)));
    app.viewEl.append(this.layer, this.bar);

    // the plane itself: a see-through sheet, its edge, and an arrow on the side that "the arrow's side" keeps
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x29c5ff, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }));
    const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector3(x, y, 0))), new THREE.LineBasicMaterial({ color: 0x29c5ff, depthTest: false, transparent: true }));
    const arrow = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([[0, 0, 0], [0, 0, 0.42], [0, 0, 0.42], [0.05, 0, 0.34], [0, 0, 0.42], [-0.05, 0, 0.34]].map((p) => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: 0xff8f1f, depthTest: false, transparent: true }));
    this.group = new THREE.Group();
    this.group.add(sheet, edge, arrow);
    this.group.matrixAutoUpdate = false;
    this.group.visible = false;
    for (const o of [sheet, edge, arrow]) { o.raycast = () => {}; o.renderOrder = 20; o.frustumCulled = false; }
    this.vp.helpers.add(this.group);
    this.clip = new THREE.Plane();

    this.vp.onRender(() => this.layout());
    // the cut belongs to what was selected when it was started: anything else that happens ends it
    this.ed.on('selection', () => { if (this.on && !this._busy && [...this.ed.selection].join(',') !== this.key) this.close(); });
    this.ed.on('doc', () => { if (this.on && !this._busy) this.close(); });
  }

  /** Start a cut through the selected shapes: the plane lies level through their middle. */
  open() {
    const ed = this.ed, app = this.app;
    if (this.on) this.close();
    const nodes = ed.movableNodes();
    if (!nodes.length) { toast('Select a shape first: it becomes a mesh when it is cut'); return false; }
    const box = ed.bounds(nodes, true);
    if (box.isEmpty()) { toast('There is nothing to cut in the selection'); return false; }
    if (app.section.on) app.section.set(false);
    if (app.explode.on) app.explode.set(false);
    ed.setTool('select');
    this.key = [...ed.selection].join(',');
    this.box = box;
    this.centre = box.getCenter(new THREE.Vector3());
    this.reach = Math.max(6, box.getSize(new THREE.Vector3()).length() * 0.62);
    this.axis = 'z';
    this.n = UNIT.z.clone();
    this.offset = 0;
    this.keep = 'both';
    this.cap = true;
    this.on = true;
    ed.disabled = true; // the shapes stay put while the plane is being placed
    document.getElementById('app').classList.add('cutting');
    this.layer.style.display = '';
    this.group.visible = true;
    this._render();
    this._changed();
    app._updateBanner();
    return true;
  }

  close() {
    if (!this.on) return;
    this.on = false;
    this._clip(false);
    this.layer.style.display = 'none';
    this.group.visible = false;
    this.bar.classList.remove('open');
    clear(this.bar);
    document.getElementById('app').classList.remove('cutting');
    this.ed.disabled = this.app._isVoxel() || this.app._isFlat();
    this.app._updateBanner();
    this.vp.requestRender();
  }

  /** The two directions that lie in the plane; the handles that tilt it stand out along them. */
  _across() {
    const [a, b] = ACROSS[this.axis];
    const ref = Math.abs(UNIT[a].dot(this.n)) > 0.9 ? UNIT[b] : UNIT[a];
    const u = ref.clone().addScaledVector(this.n, -ref.dot(this.n)).normalize();
    return [u, new THREE.Vector3().crossVectors(this.n, u)];
  }

  /** How far the plane leans from its cut direction, as the two angles that are typed (degrees). */
  tilts() {
    const [a, b] = ACROSS[this.axis];
    const nu = this.n.dot(UNIT[a]), nv = this.n.dot(UNIT[b]), nn = this.n.dot(UNIT[this.axis]);
    return [round2(Math.atan2(-nv, nn) / DEG), round2(Math.asin(Math.max(-1, Math.min(1, nu))) / DEG)];
  }

  /** Set any of: axis ('x', 'y', 'z'), offset (mm from the middle), tilt ([first, second] in degrees), keep, cap. */
  set(patch = {}) {
    if (!this.on) return;
    if (patch.axis && UNIT[patch.axis]) { this.axis = patch.axis; this.n.copy(UNIT[patch.axis]); if (!('offset' in patch)) this.offset = 0; }
    if (patch.tilt) {
      const [a, b] = ACROSS[this.axis];
      const t1 = (Number(patch.tilt[0]) || 0) * DEG, t2 = (Number(patch.tilt[1]) || 0) * DEG;
      this.n.copy(UNIT[a]).multiplyScalar(Math.sin(t2)).addScaledVector(UNIT[this.axis], Math.cos(t2) * Math.cos(t1)).addScaledVector(UNIT[b], -Math.cos(t2) * Math.sin(t1)).normalize();
    }
    if ('offset' in patch && isFinite(patch.offset)) this.offset = Math.max(-this.reach * 1.5, Math.min(this.reach * 1.5, patch.offset));
    if (patch.keep) this.keep = patch.keep;
    if ('cap' in patch) this.cap = !!patch.cap;
    this._render();
    this._changed();
  }

  /** The plane as it is cut with: the points p with normal · p = d, in world millimetres. */
  plane() { return { normal: [this.n.x, this.n.y, this.n.z], d: this.n.dot(this.centre) + this.offset }; }

  _changed() {
    const [u, v] = this._across();
    const o = this.centre.clone().addScaledVector(this.n, this.offset);
    this.group.matrix.makeBasis(u, v, this.n).setPosition(o).scale(new THREE.Vector3(this.reach, this.reach, this.reach));
    this.group.updateMatrixWorld(true);
    this._clip(this.keep !== 'both');
    this.vp.requestRender();
  }

  /** With one side kept, the other is not drawn, so the result is seen before the cut is made. */
  _clip(on) {
    const side = this.keep === 'below' ? -1 : 1;
    this.clip.normal.copy(this.n).multiplyScalar(side);
    this.clip.constant = -side * (this.n.dot(this.centre) + this.offset);
    for (const id of (this.key || '').split(',')) {
      const mesh = this.ed.meshes.get(id), mat = mesh && mesh.userData.solidMaterial;
      if (!mat || mesh.material !== mat) continue;
      const want = on ? [this.clip] : null;
      if ((mat.clippingPlanes || null) !== want) { mat.clippingPlanes = want; mat.needsUpdate = true; }
    }
    if (on) this.vp.renderer.localClippingEnabled = true;
  }

  layout() {
    if (!this.on) return;
    const [u, v] = this._across(), p = {};
    const o = this.centre.clone().addScaledVector(this.n, this.offset);
    const put = (el, at) => {
      this.vp.project(at, p);
      el.style.display = p.behind ? 'none' : '';
      el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
      return { x: p.x, y: p.y };
    };
    const base = put(this.moveEl, o);
    // the arrow on the slide handle points the way the plane's own arrow does on screen
    this.vp.project(o.clone().addScaledVector(this.n, this.reach * 0.3), p);
    this.moveEl.firstChild.style.transform = `rotate(${Math.atan2(p.x - base.x, -(p.y - base.y))}rad)`;
    put(this.tiltEl[0], o.clone().addScaledVector(u, this.reach));
    put(this.tiltEl[1], o.clone().addScaledVector(v, this.reach));
  }

  _drag(e, onMove) {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    const move = (ev) => { onMove(ev); this._numbers(); this._changed(); };
    const up = () => {
      try { el.releasePointerCapture(e.pointerId); } catch { /* released */ }
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  /** Slide the plane along its own direction: the place on that line nearest to the pointer. */
  _slide(e) {
    const n = this.n.clone(), c = this.centre, off0 = this.offset;
    const along = (ev) => {
      const ray = this.vp.rayFromClient(ev.clientX, ev.clientY);
      const w = c.clone().sub(ray.origin), b = n.dot(ray.direction), den = 1 - b * b;
      return den < 1e-5 ? null : (b * ray.direction.dot(w) - n.dot(w)) / den;
    };
    const t0 = along(e);
    this._drag(e, (ev) => {
      const t = along(ev);
      if (t == null || t0 == null) return;
      const snap = this.ed.snap > 0 ? this.ed.snap : 0;
      const raw = off0 + t - t0;
      this.offset = Math.max(-this.reach * 1.5, Math.min(this.reach * 1.5, snap ? Math.round(raw / snap) * snap : raw));
    });
  }

  /** Tilt the plane: the handle that is dragged swings round the line through the other one. */
  _tilt(e, k) {
    const across = this._across(), arm = across[k].clone(), hinge = across[1 - k].clone(), n0 = this.n.clone();
    const o = this.centre.clone().addScaledVector(this.n, this.offset);
    const swing = new THREE.Plane().setFromNormalAndCoplanarPoint(hinge, o);
    const angle = (ev) => {
      const ray = this.vp.rayFromClient(ev.clientX, ev.clientY);
      if (Math.abs(ray.direction.dot(hinge)) < 0.06) return null; // seen edge-on, the swing cannot be read
      const hit = ray.intersectPlane(swing, new THREE.Vector3());
      return hit ? Math.atan2(hit.sub(o).dot(n0), hit.dot(arm)) : null;
    };
    const a0 = angle(e);
    this._drag(e, (ev) => {
      const a = angle(ev);
      if (a == null || a0 == null) return;
      const step = (ev.shiftKey ? 15 : 1) * DEG;
      const turn = Math.round((a - a0) / step) * step;
      this.n.copy(n0).multiplyScalar(Math.cos(turn)).addScaledVector(arm, -Math.sin(turn)).normalize();
    });
  }

  _numbers() {
    if (!this.fields) return;
    const [t1, t2] = this.tilts();
    const set = (el, v) => { if (document.activeElement !== el) el.value = v; };
    set(this.fields.offset, round2(this.offset));
    set(this.fields.t1, t1);
    set(this.fields.t2, t2);
  }

  _render() {
    const el = clear(this.bar);
    el.classList.toggle('open', this.on);
    if (!this.on) return;
    const seg = h('div', { class: 'segmented', title: 'Which way the shape is cut' });
    for (const a of ['x', 'y', 'z']) {
      const b = button({ label: a.toUpperCase(), cls: a === this.axis ? 'active' : '', title: `Cut across the ${a.toUpperCase()} axis, with the plane straight`, onClick: () => this.set({ axis: a }) });
      b.dataset.axis = a;
      seg.append(b);
    }
    const num = (key, title, apply) => {
      const input = calcInput(h('input', { class: 'input', type: 'number', step: 'any', title, 'aria-label': title }));
      input.dataset.key = key;
      input.addEventListener('change', () => { const v = parseFloat(input.value); if (isFinite(v)) apply(v); this._numbers(); });
      input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') input.blur(); });
      return input;
    };
    this.fields = {
      offset: num('offset', 'Where the plane is: millimetres from the middle of the shape, along the arrow', (v) => this.set({ offset: v })),
      t1: num('t1', 'First tilt of the plane, in degrees', (v) => this.set({ tilt: [v, this.tilts()[1]] })),
      t2: num('t2', 'Second tilt of the plane, in degrees', (v) => this.set({ tilt: [this.tilts()[0], v] })),
    };
    const keep = h('select', { class: 'select', title: 'Which part is kept' },
      h('option', { value: 'both' }, 'Keep both halves'), h('option', { value: 'above' }, 'Keep the arrow\'s side'), h('option', { value: 'below' }, 'Keep the other side'));
    keep.value = this.keep;
    keep.dataset.key = 'keep';
    keep.addEventListener('change', () => { this.keep = keep.value; this._changed(); keep.blur(); });
    keep.addEventListener('keydown', (e) => e.stopPropagation());
    const cap = h('input', { type: 'checkbox', checked: this.cap });
    cap.dataset.key = 'cap';
    cap.addEventListener('change', () => { this.cap = cap.checked; });
    el.append(h('b', {}, 'Plane cut'), seg,
      h('label', { class: 'cut-field' }, h('span', {}, 'Position'), this.fields.offset, h('span', { class: 'section-unit' }, 'mm')),
      h('label', { class: 'cut-field' }, h('span', {}, 'Tilt'), this.fields.t1, this.fields.t2, h('span', { class: 'section-unit' }, '°')),
      keep,
      h('label', { class: 'check', title: 'Close the cut with a flat face, so each piece is a solid' }, cap, h('span', {}, 'Fill the cut face')),
      button({ label: 'Cut', cls: 'btn-primary', title: 'Cut the shape here (Enter)', onClick: () => this.apply() }),
      button({ icon: 'close', title: 'Cancel the cut (Esc)', cls: 'btn-ghost', onClick: () => this.close() }));
    this._numbers();
  }

  /** Make the cut. The plane stays if it misses the shape, so it can be moved and tried again. */
  async apply() {
    if (!this.on || this._busy) return false;
    const { normal, d } = this.plane(), keep = this.keep, cap = this.cap;
    this._busy = true;
    let ok = false;
    try {
      ok = await this.app.meshPanel.run((M) => {
        // a plane that does not pass through a shape leaves it as it is (it is not even turned into a mesh)
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < M.v.length; i += 3) { const s = normal[0] * M.v[i] + normal[1] * M.v[i + 1] + normal[2] * M.v[i + 2] - d; if (s < lo) lo = s; if (s > hi) hi = s; }
        if (!(lo < -1e-6 && hi > 1e-6)) return null;
        const parts = ops.planeCut(M, normal, d, { keep, cap });
        return parts.length ? parts : null;
      },
        { done: 'Cut', names: (node, i, count) => (count > 1 ? `${node.name || 'Mesh'} ${i ? 'B' : 'A'}` : undefined), missed: 'The plane misses the shape: move it into the shape and cut again' });
    } finally { this._busy = false; }
    if (ok) this.close(); else this._changed();
    return ok;
  }
}
