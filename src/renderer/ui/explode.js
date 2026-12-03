// Exploded view: the parts of the design are spread apart from its middle to show how it goes
// together. Nothing in the design changes; the parts are only drawn somewhere else.
import * as THREE from 'three';
import { h, clear, button } from './dom.js';
import { bakedWorldGeometry } from '../core/geometry.js';

export class ExplodeView {
  constructor(app) {
    this.app = app;
    this.on = false;
    this.amount = 60; // percent: 100 moves each part its own distance from the middle again
    this.group = new THREE.Group();
    this.parts = [];
    this.el = h('div', { class: 'section-bar explode-bar', role: 'group', 'aria-label': 'Exploded view' });
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    app.viewEl.append(this.el);
    // the picture is of the design as it was: any change to the design closes it
    app.editor.on('doc', () => { if (this.on) this.set(false); });
  }

  toggle() { this.set(!this.on); }

  /** The pieces to spread: every shape, and the parts inside a group (holes are left out). */
  pieces() {
    const out = [];
    for (const n of this.app.editor.doc.nodes) {
      if (n.hidden || n.hole) continue;
      const kids = n.type === 'group' ? n.children.filter((c) => !c.hole && !c.hidden) : [];
      if (kids.length > 1) {
        const pm = new THREE.Matrix4().fromArray(n.matrix);
        for (const c of kids) out.push({ ...c, matrix: pm.clone().multiply(new THREE.Matrix4().fromArray(c.matrix)).toArray(), color: n.multicolor || c.type === 'group' ? c.color : n.color });
      } else out.push(n);
    }
    return out;
  }

  set(on, amount = this.amount) {
    const ed = this.app.editor, vp = this.app.viewport;
    this.amount = Math.min(300, Math.max(0, amount));
    if (on && !this.on && this.app.viewMode !== 'design') on = false; // only the Design view has parts to spread
    if (on && !this.on) {
      if (this.app.section && this.app.section.on) this.app.section.set(false);
      ed.setTool('select');
      ed.clearSelection();
      ed.disabled = true; // a part drawn out of place must not be dragged from there
      this.parts = [];
      const all = new THREE.Box3();
      for (const node of this.pieces()) {
        const geo = bakedWorldGeometry(node, true);
        geo.computeVertexNormals();
        geo.computeBoundingBox();
        if (geo.boundingBox.isEmpty()) continue;
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.03, transparent: !!node.transparent, opacity: node.transparent ? 0.55 : 1 }));
        mesh.castShadow = true;
        const centre = geo.boundingBox.getCenter(new THREE.Vector3());
        all.union(geo.boundingBox);
        this.parts.push({ mesh, centre });
        this.group.add(mesh);
      }
      this.middle = all.isEmpty() ? new THREE.Vector3() : all.getCenter(new THREE.Vector3());
      for (const mesh of ed.meshes.values()) { mesh.userData.explodeVisible = mesh.visible; mesh.visible = false; }
      if (ed.previewMesh) { this._preview = ed.previewMesh; this._preview.visible = false; } // a group that is open for editing
      vp.objects.add(this.group);
    } else if (!on && this.on) {
      vp.objects.remove(this.group);
      for (const p of this.parts) { this.group.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.material.dispose(); }
      this.parts = [];
      ed.disabled = this.app._isVoxel() || this.app._isFlat(); // as the view the app is in now wants it
      if (this._preview) { this._preview.visible = true; this._preview = null; }
      for (const mesh of ed.meshes.values()) { if (mesh.userData.explodeVisible != null) { mesh.visible = mesh.userData.explodeVisible; delete mesh.userData.explodeVisible; } }
      ed.sync();
    }
    this.on = !!on;
    this._apply();
    this._render();
    if (this.app.btn.explode) this.app.btn.explode.classList.toggle('active', this.on);
  }

  _apply() {
    const k = this.amount / 100;
    for (const p of this.parts) p.mesh.position.copy(p.centre).sub(this.middle).multiplyScalar(k);
    this.app.viewport.requestRender();
  }

  _render() {
    const el = clear(this.el);
    el.classList.toggle('open', this.on);
    if (!this.on) return;
    const range = h('input', { type: 'range', min: 0, max: 200, step: 1, value: this.amount, 'aria-label': 'How far apart the parts are' });
    range.addEventListener('input', () => { this.amount = +range.value; this._apply(); });
    el.append(h('b', {}, 'Exploded view'), range,
      h('span', { class: 'section-unit' }, this.parts.length < 2 ? 'There is only one part to show' : `${this.parts.length} parts`),
      button({ icon: 'close', title: 'Close the exploded view', cls: 'btn-ghost', onClick: () => this.set(false) }));
  }
}
