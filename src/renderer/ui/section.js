// Section view: cut the whole design open along X, Y or Z to look inside it. Nothing in the
// design changes; the cut is only in the picture.
import * as THREE from 'three';
import { h, clear, button } from './dom.js';
import { calcInput } from '../core/expr.js';

const AXES = ['x', 'y', 'z'];

export class SectionView {
  constructor(app) {
    this.app = app;
    this.on = false;
    this.axis = 'z';
    this.flip = false;
    this.pos = null; // millimetres along the axis; null = the middle of the design
    this.el = h('div', { class: 'section-bar', role: 'group', 'aria-label': 'Section view' });
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    app.viewEl.append(this.el);
    // shapes are rebuilt as the design changes: the new ones need their insides shown too
    app.editor.on('doc', () => { if (this.on) { this._insides(true); this._render(); } });
  }

  /** Where the design starts and ends along the current axis. */
  range() {
    const b = this.app.editor.worldBounds();
    if (b.isEmpty()) return [0, 20];
    return [Math.floor(b.min[this.axis] * 10) / 10, Math.ceil(b.max[this.axis] * 10) / 10];
  }

  toggle() { this.set(!this.on); }

  set(on, patch = {}) {
    Object.assign(this, patch);
    this.on = !!on;
    if (this.on) {
      // only one cut at a time: the slicing view in Mesh tools uses the same mechanism
      if (this.app.meshPanel.sliceOn) this.app.meshPanel.setSlice(false);
      const [lo, hi] = this.range();
      if (this.pos == null || 'axis' in patch) this.pos = 'pos' in patch ? patch.pos : (lo + hi) / 2;
      this.pos = Math.min(hi, Math.max(lo, this.pos));
    }
    this._apply();
    this._insides(this.on);
    this._render();
    if (this.app.btn.section) this.app.btn.section.classList.toggle('active', this.on);
  }

  /** The plane the shapes are cut with, or null. By default what lies beyond `pos` is hidden. */
  plane() {
    if (!this.on) return null;
    const sign = this.flip ? 1 : -1;
    // one plane object, updated in place: every shape's material points at it
    if (!this._plane) this._plane = new THREE.Plane();
    this._plane.normal.set(0, 0, 0);
    this._plane.normal[this.axis] = sign;
    this._plane.constant = -sign * this.pos;
    return this._plane;
  }

  _apply() {
    const vp = this.app.viewport;
    this.plane();
    // the cut is applied to the shapes only, so the workplane and the handles stay whole
    vp.renderer.localClippingEnabled = true;
    vp.requestRender();
  }

  /** Show the inside faces of shapes while they are cut open, so a cut does not look see-through. */
  _insides(on) {
    for (const mesh of this.app.editor.meshes.values()) {
      const mat = mesh.material;
      if (!mat || Array.isArray(mat)) continue;
      if (on) { if (mesh.userData.sectionSide == null) mesh.userData.sectionSide = mat.side; mat.side = THREE.DoubleSide; mat.clippingPlanes = [this.plane()]; }
      else if (mesh.userData.sectionSide != null) { mat.side = mesh.userData.sectionSide; mat.clippingPlanes = null; delete mesh.userData.sectionSide; }
      mat.needsUpdate = true;
    }
    this.app.viewport.requestRender();
  }

  _render() {
    const el = clear(this.el);
    el.classList.toggle('open', this.on);
    if (!this.on) return;
    const [lo, hi] = this.range();
    const seg = h('div', { class: 'segmented', title: 'Which way the design is cut' });
    for (const a of AXES) {
      const b = button({ label: a.toUpperCase(), cls: a === this.axis ? 'active' : '', title: `Cut across the ${a.toUpperCase()} axis`, onClick: () => this.set(true, { axis: a }) });
      b.dataset.axis = a;
      seg.append(b);
    }
    const range = h('input', { type: 'range', min: lo, max: hi, step: 0.1, value: this.pos, 'aria-label': 'Where the cut is' });
    const num = calcInput(h('input', { class: 'input', type: 'number', value: +this.pos.toFixed(2), 'aria-label': 'Where the cut is, in millimetres' }));
    range.addEventListener('input', () => { this.pos = +range.value; num.value = +this.pos.toFixed(2); this._apply(); });
    num.addEventListener('change', () => { const v = parseFloat(num.value); if (isFinite(v)) { this.pos = Math.min(hi, Math.max(lo, v)); range.value = this.pos; this._apply(); } num.value = +this.pos.toFixed(2); });
    num.addEventListener('keydown', (e) => e.stopPropagation());
    el.append(h('b', {}, 'Section'), seg, range, num, h('span', { class: 'section-unit' }, 'mm'),
      button({ icon: 'flip', title: 'Show the other side of the cut', cls: this.flip ? 'active' : '', onClick: () => this.set(true, { flip: !this.flip }) }),
      button({ icon: 'close', title: 'Close the section view (X)', cls: 'btn-ghost', onClick: () => this.set(false) }));
  }
}
