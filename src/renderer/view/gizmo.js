// On-canvas manipulators: resize / lift / rotate handles, dimension labels,
// align + mirror controls, the ruler and sticky notes. Drawn as DOM over the canvas.
import * as THREE from 'three';
import { evaluate, evalNumber } from '../core/expr.js';
import { h, icon } from '../ui/dom.js';
import { about } from '../editor.js';

const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const S = (x, y, z) => new THREE.Matrix4().makeScale(x, y, z);
const MIN_SIZE = 0.01;
const RING_PX = 118;
const LIVE_MS = 1000; // typed values take effect after this pause
const MOVE_SHOW_MS = 4000; // the distances of a move stay this long after the shape is let go
const MOVE_KEYS = ['mx', 'my'];
// A resize square has to be dragged this far (pixels) before the shape changes size: less is a click,
// which picks the square as the corner that typed sizes move.
const GRIP_SLOP = 4, GRIP_SLOP_TOUCH = 10;
const GRIP_TITLE = {
  corner: ['Drag to resize (Shift: uniform, Alt: from centre). Click to make typed sizes move this corner.', 'Typed sizes move this corner. The opposite corner stays where it is. Click again to let go.'],
  side: ['Drag to resize. Click to make a typed size move this side.', 'A typed size moves this side. The opposite side stays where it is. Click again to let go.'],
  top: ['Drag to change height. Click to make a typed height move this end.', 'A typed height moves this end. The other end stays where it is. Click again to let go.'],
};
const fmtDeg = (d) => String(Math.round(d * 100) / 100);
const rotMatrix = (axis, deg) => {
  const a = (deg * Math.PI) / 180;
  return axis === 'x' ? new THREE.Matrix4().makeRotationX(a) : axis === 'y' ? new THREE.Matrix4().makeRotationY(a) : new THREE.Matrix4().makeRotationZ(a);
};

// The two directions (workplane x, y, z) that span the plane a rotate handle turns the shape in:
// its disc is drawn lying in that plane. The second one points down the screen in the usual views.
const ROT_PLANE = { x: [[0, 1, 0], [0, 0, -1]], y: [[1, 0, 0], [0, 0, -1]], z: [[1, 0, 0], [0, -1, 0]] };
const ROT_Z_OFF = 1.4; // the Z rotate handle sits this many 30-pixel steps out from the front corner
// the X rotate handle keeps this far (pixels) from the height square and the raise / lower arrow
const LIFT_CLEAR = 36, LIFT_CLEAR_TOUCH = 50;
const ROT_THIN = 0.45; // seen edge-on, a disc is still this wide, so it can be seen and grabbed

/**
 * The CSS transform that draws a flat disc the way its plane looks on screen. (ux, uy) and (vx, vy)
 * are where the plane's two directions point on screen, in pixels. The long way across the disc
 * keeps its full size; the short way is squashed, but never thinner than ROT_THIN.
 */
export function tiltTransform(ux, uy, vx, vy) {
  const E = (ux + vy) / 2, F = (ux - vy) / 2, G = (uy + vx) / 2, H = (uy - vx) / 2;
  const Q = Math.hypot(E, H), R = Math.hypot(F, G);
  const s1 = Q + R, s2 = Q - R; // how much the plane is stretched each way (s2 < 0: seen from behind)
  if (!(s1 > 1e-9)) return '';
  const a1 = Math.atan2(G, F), a2 = Math.atan2(H, E);
  const th = (a2 - a1) / 2, ph = (a2 + a1) / 2;
  const s = (s2 < 0 ? -1 : 1) * Math.max(ROT_THIN, Math.abs(s2) / s1);
  const ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ph), sp = Math.sin(ph);
  const r = (x) => Math.round(x * 1000) / 1000;
  return `matrix(${r(cp * ct - sp * s * st)}, ${r(sp * ct + cp * s * st)}, ${r(-cp * st - sp * s * ct)}, ${r(-sp * st + cp * s * ct)}, 0, 0)`;
}

export function formatLength(mm, units) {
  if (units === 'in') return (mm / 25.4).toFixed(3).replace(/\.?0+$/, '');
  if (units === 'brick') return (mm / 8).toFixed(2).replace(/\.?0+$/, '');
  return mm.toFixed(2).replace(/\.?0+$/, '');
}
/** A typed length in millimetres. Sums work ("25.4*2"), and a written unit ("2in", "3 cm") wins over the design's. */
export function parseLength(text, units) {
  const r = evaluate(text);
  if (!r) return NaN;
  if (r.unit) return r.value;
  return units === 'in' ? r.value * 25.4 : units === 'brick' ? r.value * 8 : r.value;
}

function protractor() {
  const pts = [];
  const seg = (a, r0, r1) => pts.push(Math.cos(a) * r0, Math.sin(a) * r0, 0, Math.cos(a) * r1, Math.sin(a) * r1, 0);
  for (let i = 0; i < 360; i++) {
    const a = (i * Math.PI) / 180, b = ((i + 1) * Math.PI) / 180;
    pts.push(Math.cos(a), Math.sin(a), 0, Math.cos(b), Math.sin(b), 0);
    pts.push(Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0, Math.cos(b) * 0.6, Math.sin(b) * 0.6, 0);
    if (i % 5 === 0) seg(a, i % 45 === 0 ? 0.84 : i % 15 === 0 ? 0.9 : 0.94, 1);
  }
  for (let i = 0; i < 16; i++) seg((i * Math.PI) / 8, i % 2 === 0 ? 0.44 : 0.5, 0.6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x29c5ff, depthTest: false, transparent: true, opacity: 0.95 }));
  line.renderOrder = 10;
  line.matrixAutoUpdate = false;
  line.visible = false;
  line.raycast = () => {};
  return line;
}

export class Gizmo {
  constructor(editor, viewport) {
    this.editor = editor;
    this.viewport = viewport;
    this.box = null;
    this.dragging = false;
    this.hoverLift = false;
    this.showNotes = true;
    this.layer = h('div', { class: 'gizmo-layer' });
    viewport.container.appendChild(this.layer);

    this.protractor = protractor();
    viewport.helpers.add(this.protractor);
    this.rulerLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x29c5ff, depthTest: false, transparent: true }));
    this.rulerLines.renderOrder = 9;
    this.rulerLines.matrixAutoUpdate = false;
    this.rulerLines.visible = false;
    this.rulerLines.raycast = () => {};
    viewport.helpers.add(this.rulerLines);
    // faint dashed lines between the corner handles: the footprint of the selection
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3));
    this.footprint = new THREE.LineSegments(fg, new THREE.LineDashedMaterial({ color: 0x29c5ff, depthTest: false, transparent: true, opacity: 0.6, dashSize: 1, gapSize: 1 }));
    this.footprint.renderOrder = 8;
    this.footprint.matrixAutoUpdate = false;
    this.footprint.frustumCulled = false;
    this.footprint.visible = false;
    this.footprint.raycast = () => {};
    viewport.helpers.add(this.footprint);

    this._build();
    editor.on('selection', () => this.refresh());
    editor.on('transform', () => this.refresh());
    editor.on('doc', () => { this.refresh(); this._renderNotes(); });
    editor.on('moved', () => this._armTrail());
    editor.on('tool', () => { this._endAlignPreview(); this._closeRotateBox(true); this.refresh(); });
    viewport.onRender(() => this.layout());
  }

  // ---------------------------------------------------------------- construction
  _handle(cls, title, child) {
    const el = h('div', { class: 'gz-handle ' + cls, title });
    if (child) el.append(child);
    el.style.display = 'none';
    this.layer.append(el);
    return el;
  }

  _build() {
    this.items = [];
    this.coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const add = (el, pos, opts = {}) => { const it = { el, pos, group: 'edit', ...opts }; this.items.push(it); return it; };
    // corner + edge resize handles (bottom of the bounding box)
    // (each knows the ends of the box it stands at: clicked, it is the end that typed sizes move)
    this.gripItems = [];
    const grip = (it, kind, ends) => {
      it.grip = { kind, ends, picked: false, at: null };
      this.gripItems.push(it);
      it.el.addEventListener('pointerdown', (e) => this._scaleDrag(e, this._gripAt(e, it).grip.ends()));
      return it;
    };
    for (const i of [0, 1]) for (const j of [0, 1]) {
      const el = this._handle('gz-corner', GRIP_TITLE.corner[0]);
      grip(add(el, (b) => [i ? b.max.x : b.min.x, j ? b.max.y : b.min.y, b.min.z]), 'corner', () => ({ x: i, y: j }));
    }
    for (const i of [0, 1]) {
      const ex = this._handle('gz-edge', GRIP_TITLE.side[0]);
      (this.edgeItems || (this.edgeItems = [])).push(grip(add(ex, (b, c) => [i ? b.max.x : b.min.x, c.y, b.min.z]), 'side', () => ({ x: i })));
      const ey = this._handle('gz-edge', GRIP_TITLE.side[0]);
      this.edgeItems.push(grip(add(ey, (b, c) => [c.x, i ? b.max.y : b.min.y, b.min.z]), 'side', () => ({ y: i })));
    }
    // seen from below the shape, the height handle and lift arrow move to its bottom
    const zEnd = (b) => (this.below ? b.min.z : b.max.z);
    const top = this._handle('gz-corner gz-top', GRIP_TITLE.top[0]);
    this.topItem = grip(add(top, (b, c) => [c.x, c.y, zEnd(b)]), 'top', () => ({ z: this.below ? 0 : 1 }));
    const lift = this._handle('gz-lift', 'Drag to raise or lower');
    this.liftItem = add(lift, (b, c) => [c.x, c.y, zEnd(b)], { dy: -34 });
    lift.addEventListener('pointerdown', (e) => this._liftDrag(e));
    lift.addEventListener('pointerenter', () => { this.hoverLift = true; this.layout(); });
    lift.addEventListener('pointerleave', () => { this.hoverLift = false; this.layout(); });
    // rotation handles
    this.rotPos = {};
    const rot = (axis, pos, title) => {
      this.rotPos[axis] = pos;
      // the disc is a child, so tilting it leaves the handle's own (finger-sized) target alone
      const face = h('span', { class: 'gz-rot-face' }, icon('rotate', 24));
      const el = this._handle('gz-rot gz-rot-' + axis, title + '. Click to type an angle.', face);
      add(el, pos, { face, plane: ROT_PLANE[axis], rot: axis });
      el.addEventListener('pointerdown', (e) => this._rotateDrag(e, axis));
    };
    // a little way off the corner, clear of the corner square and the two size labels
    rot('z', (b, c, o) => [b.max.x + o * ROT_Z_OFF, b.min.y - o * ROT_Z_OFF, b.min.z], 'Rotate around Z (Shift: 45° steps)');
    rot('x', (b, c, o) => [c.x, b.max.y + o * 1.5, b.max.z], 'Rotate around X (Shift: 45° steps)');
    rot('y', (b, c, o) => [b.min.x - o * 1.5, c.y, b.max.z], 'Rotate around Y (Shift: 45° steps)');

    // height line: dashed, straight up through the middle of the shape
    this.hbar = h('div', { class: 'gz-hbar' });
    this.hbar.style.display = 'none';
    // and a second one from the workplane up to a shape that has been raised off it
    this.ebar = h('div', { class: 'gz-hbar gz-ebar' });
    this.ebar.style.display = 'none';
    this.layer.append(this.hbar, this.ebar);

    // dimension labels
    this.labels = {};
    const label = (key, pos, opts) => {
      const el = h('div', { class: 'gz-label gz-label-' + key });
      el.style.display = 'none';
      this.layer.append(el);
      const it = add(el, pos, { ...opts, label: key });
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('click', () => this._editLabel(key));
      this.labels[key] = it;
      return it;
    };
    // the two footprint sizes sit on the sides of the shape that face the viewer, a little way off the
    // square in the middle of that side (`clear`), so the number never lies over the square
    this.near = { x: 1, y: 0 }; // which end of each axis faces the viewer: 0 = min, 1 = max
    label('x', (b, c, o) => [c.x, this.near.y ? b.max.y + o * 0.75 : b.min.y - o * 0.75, b.min.z], { group: 'dims', clear: (b, c) => [c.x, this.near.y ? b.max.y : b.min.y, b.min.z] });
    label('y', (b, c, o) => [this.near.x ? b.max.x + o * 0.75 : b.min.x - o * 0.75, c.y, b.min.z], { group: 'dims', clear: (b, c) => [this.near.x ? b.max.x : b.min.x, c.y, b.min.z] });
    label('z', (b, c) => [b.min.x, b.min.y, c.z], { group: 'dims', dx: -30 });
    this.elevItem = label('e', (b, c) => [c.x, c.y, zEnd(b)], { group: 'elev', dx: 44, dy: -30 });
    label('rx', (b, c) => [b.min.x, b.min.y, b.min.z], { group: 'ruler', dx: -4, dy: 22 });
    label('ry', (b, c) => [b.min.x, b.min.y, b.min.z], { group: 'ruler', dx: -44, dy: 2 });
    // How far a drag has moved the selection: a bar along X from where it started and one along Y to
    // where it is now, each with its distance. The numbers can be typed over. Right and front are plus.
    this.trail = null;
    this.mbar = { x: h('div', { class: 'gz-mbar' }), y: h('div', { class: 'gz-mbar' }) };
    this.mdot = h('div', { class: 'gz-mdot' });
    for (const el of [this.mbar.x, this.mbar.y, this.mdot]) { el.style.display = 'none'; this.layer.append(el); }
    // each number sits beside the middle of its bar, on the side away from the other bar
    label('mx', (b, c, o) => { const t = this.trail; return [t.lx, t.s[1] - (t.c[1] < t.s[1] ? -1 : 1) * o * 0.7, t.z]; }, { group: 'move' });
    label('my', (b, c, o) => { const t = this.trail; return [t.c[0] + (t.c[0] < t.s[0] ? -1 : 1) * o * 1.5, t.ly, t.z]; }, { group: 'move' });
    for (const k of MOVE_KEYS) {
      const el = this.labels[k].el;
      el.title = k === 'mx' ? 'How far it has moved to the right (minus: to the left). Click to type a distance.' : 'How far it has moved to the front (minus: to the back). Click to type a distance.';
      // they stay while the pointer rests on one
      el.addEventListener('pointerenter', () => { this._trailHover = true; });
      el.addEventListener('pointerleave', () => { this._trailHover = false; });
    }
    this.angleLabel = h('div', { class: 'gz-label gz-angle' });
    this.angleLabel.style.display = 'none';
    this.layer.append(this.angleLabel);

    // align dots
    const modes = ['min', 'center', 'max'];
    const along = (b, c, axis, k) => (k === 0 ? b.min[axis] : k === 1 ? c[axis] : b.max[axis]);
    for (const axis of ['x', 'y', 'z']) modes.forEach((mode, k) => {
      const el = this._handle('gz-align', `Align ${mode === 'min' ? 'minimum' : mode === 'max' ? 'maximum' : 'centre'} (${axis.toUpperCase()})`);
      add(el, (b, c, o) => (axis === 'x' ? [along(b, c, 'x', k), b.min.y - o * 1.7, b.min.z]
        : axis === 'y' ? [b.min.x - o * 1.7, along(b, c, 'y', k), b.min.z]
          : [b.max.x + o * 0.9, b.max.y + o * 0.9, along(b, c, 'z', k)]), { group: 'align' });
      (this.alignItems || (this.alignItems = [])).push({ el, axis, mode });
      this._tryOnHover(el, (preview) => this.editor.align(axis, mode, preview));
    });
    // space evenly: one button at the far end of each row of dots, when three or more shapes are selected
    for (const axis of ['x', 'y', 'z']) {
      const el = this._handle('gz-mirror gz-spread gz-spread-' + axis, `Space evenly along ${axis.toUpperCase()}: the two shapes at the ends stay, the gaps between all of them become equal`, icon('distribute', 22));
      add(el, (b, c, o) => (axis === 'x' ? [b.max.x + o * 1.3, b.min.y - o * 1.7, b.min.z]
        : axis === 'y' ? [b.min.x - o * 1.7, b.max.y + o * 1.3, b.min.z] : [b.max.x + o * 0.9, b.max.y + o * 0.9, b.max.z + o * 1.3]), { group: 'spread' });
      this._tryOnHover(el, (preview) => this.editor.distribute(axis, preview) || (() => {}));
    }
    // mirror arrows
    for (const axis of ['x', 'y', 'z']) {
      const el = this._handle('gz-mirror gz-mirror-' + axis, `Mirror along ${axis.toUpperCase()}`, icon('flip', 22));
      add(el, (b, c, o) => (axis === 'x' ? [c.x, b.min.y - o * 1.5, b.min.z]
        : axis === 'y' ? [b.min.x - o * 1.5, c.y, b.min.z] : [b.max.x + o * 0.9, b.max.y + o * 0.9, c.z]), { group: 'mirror' });
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.editor.mirror(axis); });
    }
    // ruler dismiss + notes host
    this.rulerClose = h('button', { class: 'gz-ruler-close', title: 'Remove ruler', type: 'button' }, '×');
    this.rulerClose.style.display = 'none';
    this.rulerClose.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.editor.ruler = null; this.refresh(); });
    this.notesHost = h('div', { class: 'gz-notes' });
    this.layer.append(this.rulerClose, this.notesHost);
  }

  /**
   * Resting the pointer on an align dot or a spread button shows what it would do (`run(true)` makes
   * the change and returns the way back); a press keeps it. The handles stay where they are meanwhile:
   * if they followed the shapes, the handle would slide from under the pointer, the preview would end,
   * the handle would come back, and the shapes would jump to and fro.
   */
  _tryOnHover(el, run) {
    const end = () => { const r = this.alignPreview; if (!r || r.el !== el) return false; this.alignPreview = null; r.restore(); return true; };
    el.addEventListener('pointerenter', () => {
      this._endAlignPreview();
      this.alignPreview = { el, restore: () => {} }; // (set first: moving the shapes asks for the box)
      this.alignPreview.restore = run(true);
      this.viewport.requestRender();
    });
    el.addEventListener('pointerleave', () => { if (end()) this._boxOnly(); });
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      end();
      run(false);
    });
  }

  // ---------------------------------------------------------------- state
  _boxOnly() {
    if (this.alignPreview) { this.viewport.requestRender(); return; } // the dots keep still while one is tried
    const ed = this.editor, nodes = ed.selectedNodes();
    const b = nodes.length ? ed.bounds(nodes) : null;
    this.box = b && !b.isEmpty() ? b : null;
    // the align dots go round the shape the others are aligned to, when one was picked
    const anchor = ed.tool === 'align' && ed.alignAnchor && ed.node(ed.alignAnchor);
    const ab = anchor ? ed.bounds([anchor]) : null;
    this.alignBox = ab && !ab.isEmpty() ? ab : null;
    this._markAligned();
    this.viewport.requestRender();
  }

  /** Put the shapes back if a dot was being tried (the tool ended, or another dot took over). */
  _endAlignPreview() {
    const r = this.alignPreview;
    if (!r) return;
    this.alignPreview = null;
    r.restore();
  }

  /** A dot is light grey when there is nothing left for it to do: the shapes are already lined up there. */
  _markAligned() {
    const ed = this.editor;
    if (ed.tool !== 'align' || !this.box) return;
    const nodes = ed.movableNodes(), ref = this.alignBox || this.box;
    const boxes = nodes.filter((n) => n.id !== ed.alignAnchor || !this.alignBox).map((n) => ed.bounds([n])).filter((b) => !b.isEmpty());
    for (const { el, axis, mode } of this.alignItems) {
      const at = (b) => (mode === 'min' ? b.min[axis] : mode === 'max' ? b.max[axis] : (b.min[axis] + b.max[axis]) / 2);
      el.classList.toggle('gz-align-done', boxes.length > 0 && boxes.every((b) => Math.abs(at(b) - at(ref)) < 1e-6));
    }
  }

  /**
   * The move whose distances are shown: where the selection started (s) and where it is now (c), on
   * the workplane, with how far that is each way. Null when there is none, or it is no longer about
   * what is selected.
   */
  _trail(b) {
    const ed = this.editor, m = ed.moved;
    if (!m) return null;
    const fr = ed.frame.elements;
    if (!b || m.key !== [...ed.selection].join(',') || m.frame.some((v, i) => Math.abs(v - fr[i]) > 1e-9)) { ed.moved = null; return null; }
    const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2, sx = m.from[0], sy = m.from[1];
    // A bar that comes to the selection from outside stops at its edge, and its number sits half way
    // along the part that shows: under the shape it would be among the handles and the sizes.
    const edge = (v, lo, hi, mid) => (v < lo ? lo : v > hi ? hi : mid);
    const through = sy >= b.min.y && sy <= b.max.y; // the bar along X runs in under the selection
    const ex = through ? edge(sx, b.min.x, b.max.x, cx) : cx, ey = edge(sy, b.min.y, b.max.y, cy);
    return { s: m.from, c: [cx, cy], dx: cx - sx, dy: cy - sy, z: b.min.z, ex, ey, lx: (sx + edge(sx, b.min.x, b.max.x, cx)) / 2, ly: (sy + ey) / 2 };
  }

  /** Take the distances of the last move away after a while, unless one is being typed or pointed at. */
  _armTrail(ms = MOVE_SHOW_MS) {
    clearTimeout(this._trailTimer);
    this._trailTimer = setTimeout(() => {
      const m = this.editor.moved;
      if (!m || m.live) return;
      if (MOVE_KEYS.includes(this.editingLabel) || this._trailHover) return this._armTrail(1000);
      this.editor.moved = null;
      this.viewport.requestRender();
    }, ms);
  }

  /** The two bars of a move, and the dot where it started. */
  _layoutTrail(t, on) {
    const ed = this.editor, vp = this.viewport, v = new THREE.Vector3();
    const at = (x, y) => vp.project(v.set(x, y, t.z).applyMatrix4(ed.frame), {});
    const s = on && at(t.s[0], t.s[1]), k = on && at(t.c[0], t.s[1]);
    const bar = (el, a, b) => {
      const len = a && b && !a.behind && !b.behind ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
      if (len < 3) { el.style.display = 'none'; return; }
      el.style.display = '';
      el.style.width = Math.round(len) + 'px';
      el.classList.toggle('short', len < 16); // no room for the arrow head
      el.style.transform = `translate(${Math.round(a.x)}px, ${Math.round(a.y)}px) rotate(${Math.atan2(b.y - a.y, b.x - a.x)}rad)`;
    };
    bar(this.mbar.x, s, on && at(t.ex, t.s[1]));
    bar(this.mbar.y, k, on && at(t.c[0], t.ey));
    if (s && !s.behind) { this.mdot.style.display = ''; this.mdot.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px)`; } else this.mdot.style.display = 'none';
  }

  refresh() {
    const r = this.rotEdit;
    if (r && ([...this.editor.selection].join(',') !== r.selKey || r.nodes.some((n) => !this.editor.doc.nodes.includes(n)))) this._closeRotateBox(false);
    this._boxOnly();
    this._updateRuler();
    this.layout();
  }

  _updateRuler() {
    const r = this.editor.ruler;
    this.rulerLines.visible = !!r;
    if (!r) return;
    const pts = [];
    const wp = this.editor.doc.workplane;
    const lenX = Math.max(60, this.editor.hasFrame ? 120 : wp.width / 2 - r.x), lenY = Math.max(60, this.editor.hasFrame ? 120 : wp.length / 2 - r.y);
    pts.push(0, 0, 0, lenX, 0, 0, 0, 0, 0, 0, lenY, 0);
    for (let i = 1; i * 10 <= lenX; i++) pts.push(i * 10, 0, 0, i * 10, i % 5 === 0 ? -4 : -2, 0);
    for (let i = 1; i * 10 <= lenY; i++) pts.push(0, i * 10, 0, i % 5 === 0 ? -4 : -2, i * 10, 0);
    this.rulerLines.geometry.dispose();
    this.rulerLines.geometry = new THREE.BufferGeometry();
    this.rulerLines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.rulerLines.matrix.copy(this.editor.plane).multiply(T(r.x, r.y, 0.05));
    this.rulerLines.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- layout (every rendered frame)
  layout() {
    const ed = this.editor, vp = this.viewport;
    const b = this.box;
    const tool = ed.tool;
    const locked = ed.selection.size > 0 && ed.movableNodes().length === 0;
    const show = {
      edit: !!b && !locked && (tool === 'select' || tool === 'place') && !ed.placing,
      dims: !!b && ed.settings.showDims !== false && tool !== 'align' && tool !== 'mirror' && !ed.placing,
      // (a shape on its own, tilted axes: the height above the workplane is not along them)
      elev: !!b && !locked && !ed.ownTilted && tool === 'select' && (this.hoverLift || this.dragKind === 'lift' || Math.abs(b.min.z) > 1e-6),
      align: !!b && !locked && tool === 'align',
      mirror: !!b && !locked && tool === 'mirror',
      // (the ruler measures along the workplane, the box may stand along a shape's own axes)
      ruler: !!b && !!ed.ruler && !ed.own,
    };
    show.spread = show.align && ed.selectedNodes().length > 2;
    this.trail = this._trail(b);
    show.move = !!this.trail && !locked && tool === 'select' && !ed.placing && this.dragKind == null;
    if (this.dragKind === 'rotate') { show.dims = false; show.elev = false; }
    if (b && !this.dragging) {
      const cam = vp.camera.getWorldPosition(new THREE.Vector3()).applyMatrix4(ed.frameInv);
      this.below = cam.z < Math.min(0, b.min.z);
      // (a little past the middle before a number changes sides, so it does not flicker there)
      const mid = b.getCenter(new THREE.Vector3()), slack = 0.02;
      for (const a of ['x', 'y']) {
        const d = (cam[a] - mid[a]) / Math.max(1e-6, Math.hypot(cam.x - mid.x, cam.y - mid.y));
        if (this.near[a] ? d < -slack : d > slack) this.near[a] = this.near[a] ? 0 : 1;
      }
    }
    this._markGrip();
    if (this.liftItem) {
      this.liftItem.dy = this.below ? 34 : -34;
      this.elevItem.dy = this.below ? 30 : -30;
      this.liftItem.el.classList.toggle('gz-lift-down', !!this.below);
    }
    const p = {};
    if (b) {
      const c = b.getCenter(new THREE.Vector3());
      const o = vp.unitsPerPixel(c.clone().applyMatrix4(ed.frame)) * 30;
      const v = new THREE.Vector3();
      const ab = this.alignBox || b, ac = ab.getCenter(new THREE.Vector3());
      this.topAt = null;
      for (const it of this.items) {
        if (it.grip) it.grip.at = null;
        if (!show[it.group]) { it.el.style.display = 'none'; continue; }
        const arr = it.group === 'align' ? it.pos(ab, ac, o) : it.pos(b, c, o);
        v.set(arr[0], arr[1], arr[2]).applyMatrix4(ed.frame);
        vp.project(v, p);
        if (p.behind) { it.el.style.display = 'none'; continue; }
        it.el.style.display = '';
        if (it.grip) it.grip.at = [p.x, p.y];
        if (it.face) this._tilt(it, arr, o, p);
        if (it === this.topItem) this.topAt = { x: p.x, y: p.y };
        let x = p.x, y = it.rot === 'x' ? this._clearOfLift(p.x, p.y) : p.y;
        if (it.clear) {
          // Seen at a flat angle the number would slide onto the square beside it, or onto the square of
          // another side that lines up with it: keep it a set distance from all four, its own first.
          const need = this.coarse ? 40 : 30, own = it.clear(b, c, o), hp = {};
          const spots = [own, ...this.edgeItems.map((e) => e.pos(b, c, o))];
          for (let pass = 0; pass < 3; pass++) {
            let moved = false;
            for (const q of spots) {
              vp.project(v.set(q[0], q[1], q[2]).applyMatrix4(ed.frame), hp);
              if (hp.behind) continue;
              const dx = x - hp.x, dy = y - hp.y, d = Math.hypot(dx, dy);
              if (d >= need - 0.01) continue;
              if (d > 0.5) { x = hp.x + (dx / d) * need; y = hp.y + (dy / d) * need; } else y = hp.y + need;
              moved = true;
            }
            if (!moved) break;
          }
        }
        it.el.style.transform = `translate(${Math.round(x + (it.dx || 0))}px, ${Math.round(y + (it.dy || 0))}px) translate(-50%, -50%)`;
      }
      this._layoutHeightBar(b, show.dims);
      this._layoutElevBar(b, show.elev);
      this._layoutFootprint(b, (show.edit || show.dims) && this.dragKind !== 'rotate', o);
      this._layoutTrail(this.trail, show.move);
      if (this.rotEdit) {
        const arr = this.rotPos[this.rotEdit.axis](b, c, o);
        v.set(arr[0], arr[1], arr[2]).applyMatrix4(ed.frame);
        vp.project(v, p);
        this.rotEdit.el.style.display = p.behind ? 'none' : '';
        const ry = this.rotEdit.axis === 'x' ? this._clearOfLift(p.x, p.y) : p.y;
        this.rotEdit.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(ry + 34)}px) translate(-50%, -50%)`;
      }
      if (!this.editingLabel) {
        const u = ed.units;
        this.labels.x.el.textContent = formatLength(b.max.x - b.min.x, u);
        this.labels.y.el.textContent = formatLength(b.max.y - b.min.y, u);
        this.labels.z.el.textContent = formatLength(b.max.z - b.min.z, u);
        this.labels.e.el.textContent = '↕ ' + formatLength(b.min.z, u);
        if (this.trail) {
          // to the right and to the front are plus, to the left and to the back are minus
          const signed = (mm) => formatLength(Math.abs(mm) < 5e-7 ? 0 : mm, u);
          this.labels.mx.el.textContent = signed(this.trail.dx);
          this.labels.my.el.textContent = signed(-this.trail.dy);
        }
        if (ed.ruler) {
          this.labels.rx.el.textContent = 'X ' + formatLength(b.min.x - ed.ruler.x, u);
          this.labels.ry.el.textContent = 'Y ' + formatLength(b.min.y - ed.ruler.y, u);
        }
      }
    } else {
      for (const it of this.items) it.el.style.display = 'none';
      this.hbar.style.display = this.ebar.style.display = 'none';
      this._layoutTrail(null, false);
      if (this.footprint.visible) { this.footprint.visible = false; }
      if (this.rotEdit) this._closeRotateBox(false);
    }
    // ruler origin button
    if (ed.ruler) {
      vp.project(new THREE.Vector3(ed.ruler.x, ed.ruler.y, 0).applyMatrix4(ed.plane), p);
      this.rulerClose.style.display = p.behind ? 'none' : '';
      this.rulerClose.style.transform = `translate(${Math.round(p.x - 16)}px, ${Math.round(p.y + 16)}px) translate(-50%, -50%)`;
    } else {
      this.rulerClose.style.display = 'none';
    }
    // notes
    const v2 = new THREE.Vector3();
    for (const el of this.notesHost.children) {
      const n = el._note;
      vp.project(v2.set(n.pos[0], n.pos[1], n.pos[2]), p);
      el.style.display = p.behind || !this.showNotes ? 'none' : '';
      el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
    }
  }

  /**
   * The resize square a press is meant for. On a touch screen each square can be pressed some way
   * round it (see .gz-handle::after), and on a small shape those areas lie over each other: the press
   * then lands on whichever square is drawn on top. It goes to the square whose middle is nearest.
   */
  _gripAt(e, it) {
    const r = this.layer.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = it, least = Infinity;
    for (const g of this.gripItems) {
      if (!g.grip.at) continue;
      const d = Math.hypot(g.grip.at[0] - x, g.grip.at[1] - y);
      if (d < least - 1e-6) { least = d; best = g; }
    }
    return best;
  }

  /**
   * The resize square that was clicked is red. A picked height square is let go when the view goes
   * under the shape (or comes back up): the square then stands at the other end, and nothing would show
   * which end a typed height moves.
   */
  _markGrip() {
    const ed = this.editor;
    let g = ed.sizeGrip ? ed.sizeEnds() : null;
    if (g && g.z != null && !this.dragging && g.z !== (this.below ? 0 : 1)) { ed.sizeGrip = null; g = null; }
    for (const it of this.gripItems) {
      const ends = it.grip.ends();
      const picked = !!g && ['x', 'y', 'z'].every((a) => (g[a] ?? null) === (ends[a] ?? null));
      if (picked === it.grip.picked) continue;
      it.grip.picked = picked;
      it.el.classList.toggle('gz-picked', picked);
      it.el.title = GRIP_TITLE[it.grip.kind][picked ? 1 : 0];
    }
  }

  /**
   * Where the X rotate handle goes up the screen: its own place, unless that is on top of the height
   * square or the raise / lower arrow. Then it moves beyond the tip of the arrow (above it, or below
   * it when the shape is seen from underneath), so neither hides the other.
   */
  _clearOfLift(x, y) {
    const t = this.topAt;
    if (!t) return y;
    const R = this.coarse ? LIFT_CLEAR_TOUCH : LIFT_CLEAR, dx = x - t.x;
    if (Math.abs(dx) >= R) return y;
    const reach = Math.sqrt(R * R - dx * dx), tip = t.y + this.liftItem.dy;
    if (y <= Math.min(t.y, tip) - reach || y >= Math.max(t.y, tip) + reach) return y;
    return this.liftItem.dy < 0 ? tip - reach : tip + reach;
  }

  /**
   * Lay a rotate handle's disc in the plane it turns the shape in, as that plane looks from here:
   * the Z handle lies flat on the workplane, the X handle faces left and right, the Y handle faces
   * front and back. `at` is the handle's place, `o` 30 pixels there and `p0` the place on screen.
   */
  _tilt(it, at, o, p0) {
    const ed = this.editor, vp = this.viewport, v = new THREE.Vector3(), q = {};
    const to = (d) => {
      vp.project(v.set(at[0] + d[0] * o, at[1] + d[1] * o, at[2] + d[2] * o).applyMatrix4(ed.frame), q);
      return q.behind ? null : [q.x - p0.x, q.y - p0.y];
    };
    const a = to(it.plane[0]), b = a && to(it.plane[1]);
    it.face.style.transform = b ? tiltTransform(a[0], a[1], b[0], b[1]) : '';
  }

  /** Draw a dashed height line up through the middle of the shape, with the height beside it. */
  _layoutHeightBar(b, on) {
    const bar = this.hbar;
    const hide = () => { bar.style.display = 'none'; };
    if (!on || b.max.z - b.min.z < 1e-6) return hide();
    const ed = this.editor, vp = this.viewport;
    const c = b.getCenter(new THREE.Vector3()), v = new THREE.Vector3(), lo = {}, hi = {};
    vp.project(v.set(c.x, c.y, b.min.z).applyMatrix4(ed.frame), lo);
    vp.project(v.set(c.x, c.y, b.max.z).applyMatrix4(ed.frame), hi);
    if (lo.behind || hi.behind) return hide();
    const len = Math.hypot(hi.x - lo.x, hi.y - lo.y);
    // looking straight down the line there is nothing to draw; the label keeps its default spot
    if (len < 14) return hide();
    bar.style.display = '';
    bar.style.width = Math.round(len) + 'px';
    bar.style.transform = `translate(${Math.round(lo.x)}px, ${Math.round(lo.y)}px) rotate(${Math.atan2(hi.y - lo.y, hi.x - lo.x)}rad)`;
    const z = this.labels.z.el;
    z.style.transform = `translate(${Math.round((lo.x + hi.x) / 2 + 10)}px, ${Math.round((lo.y + hi.y) / 2)}px) translate(0, -50%)`;
  }

  /** Dashed line from the workplane to the underside of a raised (or sunk) shape, with its height beside it. */
  _layoutElevBar(b, on) {
    const bar = this.ebar;
    const hide = () => { bar.style.display = 'none'; };
    if (!on || Math.abs(b.min.z) < 1e-6) return hide();
    const ed = this.editor, vp = this.viewport;
    const c = b.getCenter(new THREE.Vector3()), v = new THREE.Vector3(), lo = {}, hi = {};
    vp.project(v.set(c.x, c.y, 0).applyMatrix4(ed.frame), lo);
    vp.project(v.set(c.x, c.y, b.min.z).applyMatrix4(ed.frame), hi);
    if (lo.behind || hi.behind) return hide();
    const len = Math.hypot(hi.x - lo.x, hi.y - lo.y);
    if (len < 14) return hide();
    bar.style.display = '';
    bar.style.width = Math.round(len) + 'px';
    bar.style.transform = `translate(${Math.round(lo.x)}px, ${Math.round(lo.y)}px) rotate(${Math.atan2(hi.y - lo.y, hi.x - lo.x)}rad)`;
    // the height above the workplane sits beside its line (not while it is being dragged by the arrow)
    if (this.dragKind !== 'lift' && !this.hoverLift) {
      this.labels.e.el.style.transform = `translate(${Math.round((lo.x + hi.x) / 2 + 10)}px, ${Math.round((lo.y + hi.y) / 2)}px) translate(0, -50%)`;
    }
  }

  /** Faint dashed lines between the four corner handles, so length and width are easy to read. */
  _layoutFootprint(b, on, o) {
    const line = this.footprint;
    if (!on) { line.visible = false; return; }
    const z = b.min.z, x0 = b.min.x, x1 = b.max.x, y0 = b.min.y, y1 = b.max.y;
    const pos = line.geometry.attributes.position;
    // each side runs the same way round, so the dashes do not jump at a corner
    pos.array.set([x0, y0, z, x1, y0, z, x1, y0, z, x1, y1, z, x1, y1, z, x0, y1, z, x0, y1, z, x0, y0, z]);
    pos.needsUpdate = true;
    line.computeLineDistances();
    // dashes keep their size on screen: o is 30 pixels at the shape
    line.material.dashSize = o * 0.14;
    line.material.gapSize = o * 0.11;
    line.matrix.copy(this.editor.frame);
    line.updateMatrixWorld(true);
    line.visible = true;
  }

  // ---------------------------------------------------------------- drags
  /**
   * With `slop` (pixels), the pointer has to travel that far before the drag begins; let go sooner,
   * it was a click, and `onClick` is called instead.
   */
  _drag(e, kind, onMove, onEnd, { alwaysCommit = false, slop = 0, onClick = null } = {}) {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    this.dragKind = kind;
    this.dragging = true;
    // resizing, raising or turning it: the distances of the last move are no longer its story
    if (!slop) this.editor.moved = null;
    this.editor.emit('drag', true);
    let moved = false;
    const move = (ev) => {
      if (!moved) {
        if (slop && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < slop) return;
        this.editor.moved = null;
      }
      moved = true;
      onMove(ev);
    };
    const up = (ev) => {
      try { el.releasePointerCapture(e.pointerId); } catch { /* released */ }
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      this.dragKind = null;
      this.dragging = false;
      this.protractor.visible = false;
      this.angleLabel.style.display = 'none';
      this.editor.emit('drag', false);
      if (onEnd) onEnd(ev);
      if (moved || alwaysCommit) { this.editor.sync(); this.editor.commit(); this.editor.emit('selection'); }
      else { if (onClick && ev.type === 'pointerup' && e.button === 0) onClick(ev); this.refresh(); }
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  /** A vertical plane through `point` that faces the camera, for dragging along Z. */
  _verticalHit(ev, point) {
    const ed = this.editor;
    const ray = ed.localRay(ev);
    const view = this.viewport.viewDirection().transformDirection(ed.frameInv);
    const n = new THREE.Vector3(view.x, view.y, 0);
    if (n.lengthSq() < 1e-4) {
      const up = new THREE.Vector3().setFromMatrixColumn(this.viewport.camera.matrixWorld, 1).transformDirection(ed.frameInv);
      n.set(up.x, up.y, 0);
    }
    n.normalize();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, point);
    return ray.intersectPlane(plane, new THREE.Vector3());
  }

  _scaleDrag(e, which) {
    const ed = this.editor;
    const nodes = ed.movableNodes();
    if (!nodes.length || !this.box) return;
    const start = ed.startMatrices(nodes);
    const b0 = this.box.clone();
    const c0 = b0.getCenter(new THREE.Vector3());
    const size0 = b0.getSize(new THREE.Vector3());
    // A square dragged past the side that stays goes on: the size is then less than nothing, and the
    // shape is turned over (mirrored) about that side. It is never nothing: it jumps over that.
    const least = ed.snap > 0 ? ed.snap : MIN_SIZE;
    const snapSize = (v) => { const s = ed.snapValue(v); return Math.abs(s) >= least ? s : v < 0 ? -least : least; };
    this._drag(e, 'scale', (ev) => {
      const alt = ev.altKey;
      let sx = 1, sy = 1, sz = 1;
      if (which.z != null) {
        const p = this._verticalHit(ev, new THREE.Vector3(c0.x, c0.y, which.z ? b0.max.z : b0.min.z));
        if (!p) return;
        const hNew = alt ? 2 * snapSize((p.z - c0.z) * (which.z ? 1 : -1)) : snapSize(which.z ? p.z - b0.min.z : b0.max.z - p.z);
        if (size0.z > 1e-9) sz = hNew / size0.z;
      } else {
        const p = ed.planePoint(ev, b0.min.z);
        if (!p) return;
        if (which.x != null && size0.x > 1e-9) {
          const anchor = which.x ? b0.min.x : b0.max.x, sign = which.x ? 1 : -1;
          const w = alt ? 2 * snapSize((p.x - c0.x) * sign) : snapSize((p.x - anchor) * sign);
          sx = w / size0.x;
        }
        if (which.y != null && size0.y > 1e-9) {
          const anchor = which.y ? b0.min.y : b0.max.y, sign = which.y ? 1 : -1;
          const l = alt ? 2 * snapSize((p.y - c0.y) * sign) : snapSize((p.y - anchor) * sign);
          sy = l / size0.y;
        }
      }
      if (ev.shiftKey) {
        // every direction changes by the same amount; only the directions being dragged turn over
        const cands = [sx, sy, sz].filter((s) => s !== 1);
        const m = cands.length ? Math.abs(cands.reduce((a, v) => (Math.abs(Math.abs(v) - 1) > Math.abs(Math.abs(a) - 1) ? v : a))) : 1;
        const over = [which.x != null && sx < 0, which.y != null && sy < 0, which.z != null && sz < 0];
        sx = over[0] ? -m : m; sy = over[1] ? -m : m; sz = over[2] ? -m : m;
      }
      const pivot = new THREE.Vector3(
        alt ? c0.x : which.x === 1 ? b0.min.x : which.x === 0 ? b0.max.x : c0.x,
        alt ? c0.y : which.y === 1 ? b0.min.y : which.y === 0 ? b0.max.y : c0.y,
        alt && which.z != null ? c0.z : which.z === 0 ? b0.max.z : b0.min.z);
      if (which.x == null && !alt) pivot.x = ev.shiftKey ? c0.x : pivot.x;
      if (which.y == null && !alt) pivot.y = ev.shiftKey ? c0.y : pivot.y;
      ed.applyLocal(nodes, start, about(pivot, S(sx, sy, sz)));
    }, null, { slop: e.pointerType === 'touch' || e.pointerType === 'pen' ? GRIP_SLOP_TOUCH : GRIP_SLOP, onClick: () => ed.pickSizeEnds(which) });
  }

  _liftDrag(e) {
    const ed = this.editor;
    const nodes = ed.movableNodes();
    if (!nodes.length || !this.box) return;
    const start = ed.startMatrices(nodes);
    const b0 = this.box.clone();
    const c0 = b0.getCenter(new THREE.Vector3());
    const anchor = new THREE.Vector3(c0.x, c0.y, b0.max.z);
    const p0 = this._verticalHit(e, anchor);
    this._drag(e, 'lift', (ev) => {
      const p = this._verticalHit(ev, anchor);
      if (!p || !p0) return;
      const dz = ed.snapValue(b0.min.z + (p.z - p0.z)) - b0.min.z;
      ed.applyLocal(nodes, start, T(0, 0, dz));
    });
  }

  _rotateDrag(e, axis) {
    const ed = this.editor, vp = this.viewport;
    const dup = e.altKey && ed._duplicateInPlace().length > 0;
    const nodes = ed.movableNodes();
    if (!nodes.length) return;
    this._boxOnly();
    if (!this.box) return;
    const start = ed.startMatrices(nodes);
    const c = this.box.getCenter(new THREE.Vector3());
    const cWorld = c.clone().applyMatrix4(ed.frame);
    const axisLocal = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
    const axisWorld = axisLocal.clone().transformDirection(ed.frame);
    const facing = -axisWorld.dot(vp.viewDirection());
    const usePlane = Math.abs(facing) > 0.18;
    const cs = vp.project(cWorld, {});
    const rect = vp.canvas.getBoundingClientRect();
    const angleAt = (ev) => {
      if (usePlane) {
        const ray = ed.localRay(ev);
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(axisLocal, c);
        const p = ray.intersectPlane(plane, new THREE.Vector3());
        if (p) {
          const d = p.sub(c);
          return axis === 'x' ? Math.atan2(d.z, d.y) : axis === 'y' ? Math.atan2(d.x, d.z) : Math.atan2(d.y, d.x);
        }
      }
      const a = Math.atan2(-(ev.clientY - rect.top - cs.y), ev.clientX - rect.left - cs.x);
      return facing >= 0 ? a : -a;
    };
    const a0 = angleAt(e);
    // protractor
    const basis = axis === 'x' ? new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0))
      : axis === 'y' ? new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))
        : new THREE.Matrix4();
    const scale = vp.unitsPerPixel(cWorld) * RING_PX;
    this.protractor.matrix.copy(ed.frame).multiply(T(c.x, c.y, c.z)).multiply(basis).multiply(S(scale, scale, scale));
    this.protractor.updateMatrixWorld(true);
    this.protractor.visible = true;
    let prev = a0, total = 0, shown = 0;
    this._closeRotateBox(true);
    this._drag(e, 'rotate', (ev) => {
      const a = angleAt(ev);
      let step = a - prev;
      if (step > Math.PI) step -= Math.PI * 2; else if (step < -Math.PI) step += Math.PI * 2;
      total += step;
      prev = a;
      const dist = Math.hypot(ev.clientX - rect.left - cs.x, ev.clientY - rect.top - cs.y);
      const inc = ev.shiftKey ? 45 : dist < RING_PX * 0.6 ? 22.5 : 1;
      const deg = Math.round(((total * 180) / Math.PI) / inc) * inc;
      shown = deg;
      ed.applyLocal(nodes, start, about(c, rotMatrix(axis, deg)));
      this.angleLabel.style.display = '';
      this.angleLabel.textContent = (Math.round(deg * 10) / 10) + '°';
      this.angleLabel.style.transform = `translate(${ev.clientX - rect.left + 18}px, ${ev.clientY - rect.top - 18}px)`;
    }, () => this._openRotateBox(axis, nodes, start, c, shown), { alwaysCommit: dup });
  }

  // ---------------------------------------------------------------- typed rotation
  /**
   * The angle box under a rotate handle: it stays until a click elsewhere, takes hundredths of a
   * degree, and turns the shape (from where this rotation started) a moment after typing stops.
   */
  _openRotateBox(axis, nodes, start, c, deg) {
    const ed = this.editor;
    const input = h('input', { class: 'gz-input', type: 'text', value: fmtDeg(deg) });
    const el = h('div', { class: 'gz-label gz-rotbox', title: 'Degrees (applies after a short pause, or Enter)' }, input, h('span', {}, '\u00b0'));
    this.layer.append(el);
    // the angle is typed along the axes the turn was made in: a shape's own axes follow it as it turns
    const f = ed.frame.clone(), fi = ed.frameInv.clone();
    const st = { axis, nodes, start, c, deg, el, input, timer: null, selKey: [...ed.selection].join(',') };
    st.apply = () => {
      clearTimeout(st.timer); st.timer = null;
      const v = evalNumber(input.value);
      if (!isFinite(v) || nodes.some((n) => !ed.doc.nodes.includes(n))) return;
      const d = Math.round(v * 100) / 100;
      if (Math.abs(d - st.deg) < 1e-9) return;
      st.deg = d;
      ed.applyWorld(nodes, start, f.clone().multiply(about(c, rotMatrix(axis, d))).multiply(fi));
      ed.sync(); ed.commit(); ed.emit('selection');
    };
    input.addEventListener('input', () => { clearTimeout(st.timer); st.timer = setTimeout(st.apply, LIVE_MS); });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { st.apply(); input.select(); }
      else if (e.key === 'Escape') this._closeRotateBox(false);
    });
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    st.outside = (e) => { if (!el.contains(e.target)) this._closeRotateBox(true); };
    window.addEventListener('pointerdown', st.outside, true);
    this.rotEdit = st;
    this.protractor.visible = true;
    this.refresh();
    input.focus();
    input.select();
  }

  _closeRotateBox(apply) {
    const st = this.rotEdit;
    if (!st) return;
    this.rotEdit = null;
    window.removeEventListener('pointerdown', st.outside, true);
    if (apply && st.timer) st.apply();
    clearTimeout(st.timer);
    st.el.remove();
    this.protractor.visible = false;
    this.viewport.requestRender();
  }

  // ---------------------------------------------------------------- typed dimensions
  _editLabel(key) {
    const ed = this.editor;
    if (this.editingLabel || !this.box || !ed.movableNodes().length) return;
    const moving = MOVE_KEYS.includes(key);
    if (moving && !this._trail(this.box)) return;
    const it = this.labels[key];
    const b = this.box;
    // (a move is measured to the right and to the front: the front is the low end of Y)
    const movedBy = (bb) => { const t = this._trail(bb); return !t ? NaN : key === 'mx' ? t.dx : -t.dy; };
    const valueOf = (bb) => (moving ? movedBy(bb) : key === 'x' ? bb.max.x - bb.min.x : key === 'y' ? bb.max.y - bb.min.y : key === 'z' ? bb.max.z - bb.min.z
      : key === 'e' ? bb.min.z : key === 'rx' ? bb.min.x - ed.ruler.x : bb.min.y - ed.ruler.y);
    const first = valueOf(b);
    const input = h('input', { class: 'gz-input', type: 'text', value: formatLength(Math.abs(first) < 5e-7 ? 0 : first, ed.units) });
    const selKey = [...ed.selection].join(',');
    let touched = false, timer = null;
    // apply the typed value; untouched text (the rounded prefill) or a changed selection is not an edit
    const apply = () => {
      clearTimeout(timer); timer = null;
      const v = parseLength(input.value, ed.units);
      if (!touched || !this.box || [...ed.selection].join(',') !== selKey || !isFinite(v)) return;
      const now = valueOf(this.box);
      if (!isFinite(now) || Math.abs(v - now) <= 1e-9) return;
      if (moving) ed.transformSelection(key === 'mx' ? T(v - now, 0, 0) : T(0, now - v, 0));
      else if (key === 'x' || key === 'y' || key === 'z') { if (v > 0) ed.setSize(key, v); }
      else if (key === 'e') ed.setPosition('z', v);
      else if (key === 'rx') ed.setPosition('x', ed.ruler.x + v);
      else if (key === 'ry') ed.setPosition('y', ed.ruler.y + v);
    };
    input.addEventListener('input', () => { touched = true; clearTimeout(timer); timer = setTimeout(apply, LIVE_MS); });
    this.editingLabel = key;
    it.el.textContent = '';
    it.el.append(input);
    it.el.classList.add('editing');
    input.focus();
    input.select();
    let finished = false;
    const finish = (doApply, next) => {
      if (finished) return;
      finished = true;
      this.editingLabel = null;
      it.el.classList.remove('editing');
      clearTimeout(timer);
      if (doApply) apply();
      input.remove();
      this.refresh();
      if (moving) this._armTrail();
      if (next) setTimeout(() => this._editLabel(next), 0);
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
      else if (e.key === 'Tab') { e.preventDefault(); const order = moving ? MOVE_KEYS : ['x', 'y', 'z']; finish(true, order[(order.indexOf(key) + 1) % order.length]); }
    });
    input.addEventListener('blur', () => finish(true));
  }

  // ---------------------------------------------------------------- notes
  _renderNotes() {
    const host = this.notesHost;
    while (host.firstChild) host.removeChild(host.firstChild);
    for (const n of this.editor.doc.notes) {
      const el = h('div', { class: 'gz-note', title: 'Click to edit' }, h('span', { class: 'gz-note-pin' }), h('span', { class: 'gz-note-text' }, n.text || 'Note'));
      el._note = n;
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('click', () => this.editor.emit('note-edit', n));
      host.append(el);
    }
    this.viewport.requestRender();
  }
}
