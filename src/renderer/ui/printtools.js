// Dialogs for the make-ready tools: lay flat, split with pegs, bend / twist / taper, wrap round
// a cylinder, sweep along an outline, arrange on the bed and the turntable animation.
import * as THREE from 'three';
import { h, modal, button, toast } from './dom.js';
import { platform } from '../platform.js';
import { calcInput } from '../core/expr.js';
import { nodeToMesh, meshNode, meshBounds } from '../core/meshops.js';
import { splitWithPegs, deformMesh, wrapMesh, sweepPath, footprint, arrangeOnBed, silhouette } from '../core/printtools.js';
import { getGeometry } from '../core/geometry.js';
import { extrusionNode } from '../core/io.js';
import { encodeGif } from '../core/gif.js';
import { fitGap } from '../core/printer.js';

const AXES = ['x', 'y', 'z'];
const fmt = (v) => +(+v).toFixed(2);

/** A number box bound to state[key]; expressions such as "25.4*2" work in it. */
export function num(state, key, label, { min = -1e6, max = 1e6, step = 1, title = '' } = {}, onChange = null) {
  const input = calcInput(h('input', { class: 'input', type: 'number', min, max, step, value: state[key], title }));
  input.dataset.key = key;
  input.addEventListener('change', () => {
    const v = parseFloat(input.value);
    if (isFinite(v)) state[key] = Math.min(max, Math.max(min, v));
    input.value = state[key];
    if (onChange) onChange();
  });
  input.addEventListener('keydown', (e) => e.stopPropagation());
  return h('label', { class: 'field' }, h('span', {}, label), input);
}

export function choice(state, key, label, options, onChange = null) {
  const sel = h('select', { class: 'select' }, ...options.map(([v, t]) => h('option', { value: v }, t)));
  sel.value = state[key];
  sel.dataset.key = key;
  sel.addEventListener('change', () => { state[key] = sel.value; if (onChange) onChange(); });
  sel.addEventListener('keydown', (e) => e.stopPropagation());
  return h('label', { class: 'field' }, h('span', {}, label), sel);
}

export function tick(state, key, label, onChange = null) {
  const box = h('input', { type: 'checkbox' });
  box.checked = !!state[key];
  box.dataset.key = key;
  box.addEventListener('change', () => { state[key] = box.checked; if (onChange) onChange(); });
  return h('label', { class: 'check' }, box, h('span', {}, label));
}

export const actions = (m, label, run) => h('div', { class: 'modal-actions' },
  button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
  button({ label, cls: 'btn-primary', onClick: run }));

export const moved = (M, dx, dy, dz) => {
  const v = Float32Array.from(M.v);
  for (let i = 0; i < v.length; i += 3) { v[i] += dx; v[i + 1] += dy; v[i + 2] += dz; }
  return { ...M, v };
};

/** The one selected, unlocked shape, or null with a hint on screen. */
function oneShape(app, what) {
  const nodes = app.editor.movableNodes();
  if (nodes.length !== 1) { toast(`Select one shape to ${what}`); return null; }
  return nodes[0];
}

export async function work(app, fn) {
  try { return await app.editor._busy(fn); } catch (err) { toast(err.message || String(err), 'warn', 6000); return null; }
}

// ------------------------------------------------------------------ lay flat
/** Click a face: the shape turns so that face sits on the workplane. */
export async function layFlatTool(app) {
  const ed = app.editor;
  if (!ed.doc.nodes.length) { toast('Add a shape first'); return false; }
  const pts = await ed.pickPoints(1, 'Lay flat: click the face that should sit on the workplane (Esc to cancel)');
  if (!pts) return false;
  const hit = pts[0];
  if (!hit.node) { toast('Click a face of a shape'); return false; }
  if (hit.node.locked) { toast('That shape is locked'); return false; }
  ed.layFlat(hit.node, hit.normal, hit.point);
  return true;
}

// ------------------------------------------------------------------ align to face, snap to point
/** Ask for two clicks; the first has to be on a shape that may be moved. Resolves to the two hits, or null. */
async function twoClicks(app, prompt, options) {
  const ed = app.editor;
  if (app.explode.on) app.explode.set(false); // faces and points are clicked on the real shapes
  let why = '';
  const pts = await ed.pickPoints(2, prompt, (list) => {
    if (list.length !== 1) return;
    why = !list[0].node ? 'Click the shape that should move first' : list[0].node.locked ? 'That shape is locked' : '';
    if (why) setTimeout(() => ed.setTool('select'), 0);
  }, options);
  if (why) toast(why, 'info', 4000);
  return pts && !why ? pts : null;
}

/** Align to face: click a face of the shape to move, then the face of another shape it should lie against. */
export async function alignFaceTool(app) {
  const ed = app.editor;
  if (ed.doc.nodes.filter((n) => !n.hidden).length < 2) { toast('Align to face needs two shapes: add another one first', 'info', 4000); return false; }
  const pts = await twoClicks(app, 'Align to face: click a face of the shape to move, then the face it should lie against', { faces: true });
  if (!pts) return false;
  if (!pts[1].node || pts[1].node === pts[0].node) { toast('Click a face of another shape the second time', 'info', 4000); return false; }
  return ed.mateFaces(pts[0], pts[1]);
}

/** Snap to point: click a point on the shape to move, then the point it should go to. The shape is not turned. */
export async function snapPointTool(app) {
  const ed = app.editor;
  if (!ed.doc.nodes.some((n) => !n.hidden)) { toast('Add a shape first'); return false; }
  const pts = await twoClicks(app, 'Snap to point: click a point on the shape to move, then the point it should go to. A click near a corner takes the corner.', { snap: true });
  if (!pts) return false;
  if (pts[1].node === pts[0].node) { toast('Click a point on another shape, or on the workplane, the second time', 'info', 4000); return false; }
  return ed.movePointToPoint(pts[0], pts[1]);
}

// ------------------------------------------------------------------ silhouette
/**
 * Add a flat plate in the outline of `nodes` as they are seen from above the workplane. where:
 * 'under' lifts the shapes and puts the plate beneath them; 'inside' leaves them and lets the plate
 * share their lowest layer. Returns the plate. One undo step.
 */
export function addSilhouette(ed, nodes, { thickness = 2, grow = 0, fill = true, where = 'under' } = {}) {
  const solid = nodes.filter((n) => !n.hole);
  const from = solid.length ? solid : nodes;
  const polys = silhouette(from, ed.planeInv, { grow, fill });
  if (!polys) throw new Error('This needs the solid engine, which did not start');
  if (!polys.length) throw new Error('These shapes have no outline to trace');
  const b = ed.planeBounds(from);
  const plate = extrusionNode(polys, 'Silhouette', thickness);
  // an outline shape is drawn about the middle of its outlines: move it back to where they are
  let x0 = Infinity, y0 = Infinity;
  for (const p of polys) for (const [x, y] of p.outer) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); }
  const g = getGeometry(plate);
  if (!g.boundingBox) g.computeBoundingBox();
  const lift = where === 'under' && !from.some((n) => n.locked);
  const z = where === 'under' && !lift ? b.min.z - thickness : b.min.z; // (locked shapes cannot be lifted: the plate goes beneath them)
  ed.plane.clone().multiply(new THREE.Matrix4().makeTranslation(x0 - g.boundingBox.min.x, y0 - g.boundingBox.min.y, z - g.boundingBox.min.z)).toArray(plate.matrix);
  if (lift) ed.applyPlane(from, ed.startMatrices(from), new THREE.Matrix4().makeTranslation(0, 0, thickness));
  ed.doc.nodes.push(plate);
  ed.selection = new Set([plate.id, ...from.map((n) => n.id)]);
  ed.sync();
  ed.commit();
  ed.emit('selection');
  return plate;
}

export function silhouetteDialog(app) {
  const ed = app.editor;
  const nodes = ed.selectedNodes().filter((n) => !n.hidden);
  if (!nodes.length) { toast('Select the shapes to make a silhouette of'); return null; }
  const state = { thickness: 2, grow: 0, fill: true, where: 'under' };
  const m = modal({ title: 'Silhouette', width: 440 });
  const run = async () => {
    const plate = await work(app, () => addSilhouette(ed, nodes, state));
    if (!plate) return;
    m.close();
    toast('Added a plate in the outline of the selection. Press Group to join them into one shape.', 'info', 6000);
  };
  m.body.append(
    h('div', { class: 'insp-note' }, 'Makes a flat plate in the outline of the selection, as it is seen from straight above the workplane. Good for a solid back behind lettering or a drawing.'),
    h('div', { class: 'row' },
      num(state, 'thickness', 'Thickness (mm)', { min: 0.2, max: 200, step: 0.5 }),
      num(state, 'grow', 'Wider all round (mm)', { min: 0, max: 100, step: 0.5, title: 'More than 0 makes the plate stand out round the shape as a rim' })),
    choice(state, 'where', 'Where the plate goes', [['under', 'Under the shape: the shape is lifted to make room'], ['inside', 'In the bottom of the shape: nothing moves']]),
    tick(state, 'fill', 'Fill the openings inside the outline'),
    actions(m, 'Make the plate', run));
  m.el.__tool = { state, run };
  return m;
}

// ------------------------------------------------------------------ split for printing
export function splitDialog(app) {
  const ed = app.editor, node = oneShape(app, 'split');
  if (!node) return null;
  const box = ed.worldBounds([node]);
  const state = { axis: 'z', pos: 0, style: 'dowel', diameter: 4, length: 8, clearance: fitGap(), count: 2, gap: 5 };
  const range = () => [box.min[state.axis], box.max[state.axis]];
  const centre = () => { const [lo, hi] = range(); state.pos = fmt((lo + hi) / 2); };
  centre();
  const m = modal({ title: 'Split for printing', width: 460 });
  const info = h('div', { class: 'insp-note' });
  const posField = num(state, 'pos', 'Where to cut (mm)', { step: 0.5 }, () => describe());
  function describe() {
    const [lo, hi] = range();
    state.pos = Math.min(hi, Math.max(lo, state.pos));
    posField.querySelector('input').value = fmt(state.pos);
    info.textContent = `The shape runs from ${fmt(lo)} to ${fmt(hi)} mm along ${state.axis.toUpperCase()}: pieces of ${fmt(state.pos - lo)} and ${fmt(hi - state.pos)} mm.`;
  }
  const run = async () => {
    const out = await work(app, () => {
      const M = nodeToMesh(node);
      const res = splitWithPegs(M, state.axis, state.pos, state);
      if (res.pieces.length < 2) throw new Error('The cut misses the shape: move it inside the shape');
      const a = AXES.indexOf(state.axis), shift = [0, 0, 0];
      shift[a] = state.gap;
      const base = node.name || 'Part';
      const fresh = [
        meshNode(res.pieces[0], node, { name: `${base} (piece 1)` }),
        meshNode(moved(res.pieces[1], ...shift), node, { name: `${base} (piece 2)` }),
      ];
      const bb = meshBounds(M);
      res.pegs.forEach((peg, i) => fresh.push(meshNode(moved(peg, bb.max[0] + 6 + state.diameter / 2 + i * (state.diameter + 3), bb.min[1] + state.diameter / 2, bb.min[2]), { color: '#b0bec5' }, { name: 'Peg' })));
      ed.replaceNodes([node.id], fresh);
      return res;
    });
    if (!out) return;
    m.close();
    const pegs = out.places.length;
    toast(state.style === 'none' ? 'Split into two pieces' : pegs ? `Split into two pieces with ${pegs} peg${pegs === 1 ? '' : 's'}` : 'Split into two pieces. There was no room for a peg of that size: try a thinner or shorter peg.', pegs || state.style === 'none' ? 'info' : 'warn', 5000);
  };
  m.body.append(
    h('div', { class: 'row' },
      choice(state, 'axis', 'Cut across', [['z', 'Height (Z): top and bottom'], ['x', 'Left to right (X)'], ['y', 'Front to back (Y)']], () => { centre(); describe(); }),
      posField),
    info,
    choice(state, 'style', 'Join the pieces with', [['dowel', 'Loose pegs: holes in both pieces (prints best)'], ['peg', 'Pegs on one piece, holes in the other'], ['none', 'Nothing: a plain cut']]),
    h('div', { class: 'row' }, num(state, 'count', 'How many pegs', { min: 1, max: 8, step: 1 }), num(state, 'diameter', 'Peg diameter (mm)', { min: 1, max: 30, step: 0.5 }), num(state, 'length', 'Peg depth (mm)', { min: 1, max: 60, step: 0.5, title: 'How far a peg goes into each piece' })),
    h('div', { class: 'row' }, num(state, 'clearance', 'Looseness (mm)', { min: 0, max: 1, step: 0.05, title: 'Extra room round each peg so it slides in' }), num(state, 'gap', 'Move the pieces apart (mm)', { min: 0, max: 200, step: 1 })),
    h('div', { class: 'insp-note' }, 'Pegs are put where there is solid material all round them on both sides of the cut. Undo (Ctrl+Z) brings the whole shape back.'),
    actions(m, 'Split', run));
  describe();
  m.el.__tool = { state, run, describe };
  return m;
}

// ------------------------------------------------------------------ bend, twist, taper
export function deformDialog(app, type = 'twist') {
  const ed = app.editor, node = oneShape(app, 'bend, twist or taper');
  if (!node) return null;
  const state = { type, axis: 'z', bendAxis: 'x', angle: 90, factor: 50 };
  const m = modal({ title: 'Bend, twist or taper', width: 440 });
  const rows = h('div', {});
  const note = h('div', { class: 'insp-note' });
  function fields() {
    while (rows.firstChild) rows.removeChild(rows.firstChild);
    if (state.type === 'bend') {
      rows.append(h('div', { class: 'row' },
        choice(state, 'bendAxis', 'Bend along', [['x', 'Its length, left to right (X)'], ['y', 'Front to back (Y)']]),
        num(state, 'angle', 'Angle (degrees)', { min: -350, max: 350, step: 5, title: 'Positive bends the ends down, negative bends them up' })));
      note.textContent = 'A flat bar becomes an arch. Positive angles bend the ends down, negative ones bend them up. 180 makes a half circle.';
    } else if (state.type === 'twist') {
      rows.append(h('div', { class: 'row' },
        choice(state, 'axis', 'Twist around', [['z', 'Upright (Z)'], ['x', 'Left to right (X)'], ['y', 'Front to back (Y)']]),
        num(state, 'angle', 'Angle (degrees)', { min: -1440, max: 1440, step: 5 })));
      note.textContent = 'One end stays still and the other is turned by the angle. 360 is one full turn.';
    } else {
      rows.append(h('div', { class: 'row' },
        choice(state, 'axis', 'Taper along', [['z', 'Upright (Z): the top changes'], ['x', 'Left to right (X)'], ['y', 'Front to back (Y)']]),
        num(state, 'factor', 'Size of the far end (%)', { min: 1, max: 400, step: 5, title: '50 makes the far end half as wide, 200 twice as wide' })));
      note.textContent = 'The near end keeps its size; the far end shrinks or grows to the percentage.';
    }
  }
  const run = async () => {
    const ok = await work(app, () => {
      const out = deformMesh(nodeToMesh(node), state.type, { axis: state.type === 'bend' ? state.bendAxis : state.axis, angle: state.angle, factor: state.factor / 100 });
      ed.replaceNodes([node.id], [meshNode(out, node, { name: node.name || undefined, smooth: true })]);
      return true;
    });
    if (ok) m.close();
  };
  m.body.append(
    choice(state, 'type', 'What to do', [['twist', 'Twist'], ['taper', 'Taper'], ['bend', 'Bend']], fields),
    rows, note,
    h('div', { class: 'insp-note' }, 'The shape becomes a plain mesh, so its own settings (size boxes, rounding) no longer apply. Undo (Ctrl+Z) brings it back.'),
    actions(m, 'Apply', run));
  fields();
  m.el.__tool = { state, run, fields };
  return m;
}

// ------------------------------------------------------------------ wrap round a cylinder
export function wrapDialog(app) {
  const ed = app.editor, nodes = ed.movableNodes();
  if (nodes.length < 1 || nodes.length > 2) { toast('Select the text or shape to wrap, and the round shape to wrap it onto'); return null; }
  const vol = (n) => { const s = ed.worldBounds([n]).getSize(new THREE.Vector3()); return s.x * s.y * s.z; };
  // with two shapes selected the bigger one is what the other is wrapped onto
  const target = nodes.length === 2 ? (vol(nodes[0]) >= vol(nodes[1]) ? nodes[0] : nodes[1]) : null;
  const label = target ? nodes.find((n) => n !== target) : nodes[0];
  const tb = target ? ed.worldBounds([target]) : null;
  const lb = ed.worldBounds([label]);
  const lsize = lb.getSize(new THREE.Vector3());
  const state = {
    diameter: fmt(tb ? Math.max(tb.max.x - tb.min.x, tb.max.y - tb.min.y) : Math.max(20, (lsize.x / Math.PI) * 1.5)),
    mode: 'raised', sink: 0.4, turn: 0,
    lift: fmt(tb ? Math.max(0, (tb.max.z - tb.min.z - lsize.y) / 2) : 0),
    keep: false,
  };
  const m = modal({ title: 'Wrap round a cylinder', width: 440 });
  const sinkField = num(state, 'sink', 'Sunk into the surface (mm)', { min: 0, max: 20, step: 0.1 });
  const setMode = () => {
    state.sink = state.mode === 'raised' ? 0.4 : fmt(Math.max(0.4, Math.min(1, lsize.z * 0.5)));
    sinkField.querySelector('span').textContent = state.mode === 'raised' ? 'Sunk into the surface (mm)' : 'Depth of the engraving (mm)';
    sinkField.querySelector('input').value = state.sink;
  };
  const run = async () => {
    const ok = await work(app, () => {
      const M = wrapMesh(nodeToMesh(label), { radius: state.diameter / 2, sink: state.sink, turn: state.turn });
      const c = tb ? [(tb.min.x + tb.max.x) / 2, (tb.min.y + tb.max.y) / 2, tb.min.z] : [(lb.min.x + lb.max.x) / 2, (lb.min.y + lb.max.y) / 2 + state.diameter / 2, lb.min.z];
      const wrapped = meshNode(moved(M, c[0], c[1], c[2] + state.lift), label, { name: (label.name || 'Shape') + ' (wrapped)' });
      if (state.mode === 'engraved') wrapped.hole = true;
      if (state.keep) { ed.addNode(wrapped); } else ed.replaceNodes([label.id], [wrapped]);
      return true;
    });
    if (!ok) return;
    m.close();
    if (target) toast(state.mode === 'engraved' ? 'Wrapped as a hole. Select both and Group (Ctrl+G) to cut it in.' : 'Wrapped. Select both and Group (Ctrl+G) to make them one part.', 'info', 5000);
  };
  m.body.append(
    h('div', { class: 'insp-note' }, target
      ? `“${label.name || 'The smaller shape'}” will be wrapped round “${target.name || 'the bigger shape'}”.`
      : 'The shape will be wrapped round a cylinder of the diameter below. Select a round shape as well to wrap straight onto it.'),
    h('div', { class: 'row' }, num(state, 'diameter', 'Diameter to wrap round (mm)', { min: 1, max: 2000, step: 0.5 }),
      choice(state, 'mode', 'Make it', [['raised', 'Raised: stands out'], ['engraved', 'Engraved: cut in']], setMode)),
    h('div', { class: 'row' }, sinkField, num(state, 'turn', 'Turn round by (degrees)', { min: -360, max: 360, step: 5, title: '0 faces the front' })),
    h('div', { class: 'row' }, num(state, 'lift', 'Height above the bottom (mm)', { min: -1000, max: 1000, step: 0.5 })),
    tick(state, 'keep', 'Keep the flat shape as well'),
    h('div', { class: 'insp-note' }, 'Wrap the shape while it lies flat, the way text is added: left to right goes round, front to back becomes height.'),
    actions(m, 'Wrap', run));
  m.el.__tool = { state, run, label, target };
  return m;
}

// ------------------------------------------------------------------ sweep along an outline
/** The outline a sweep follows: the first outline of a Sketch or Scribble, in world millimetres. */
export function sweepSource(ed, node) {
  if (!node || node.type !== 'shape' || !node.params || !Array.isArray(node.params.polys) || !node.params.polys.length) return null;
  if (node.params.mode === 'revolve') return null; // a spun sketch stands its outline upright
  const poly = node.params.polys[0];
  const outer = poly.outer || poly;
  if (!Array.isArray(outer) || outer.length < 2) return null;
  // the shape is drawn centred on the middle of its outlines, so the path is taken from there too
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of node.params.polys) for (const [x, y] of q.outer || q) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const m = new THREE.Matrix4().fromArray(node.matrix), v = new THREE.Vector3();
  return outer.map(([x, y]) => { v.set(x - cx, y - cy, 0).applyMatrix4(m); return [v.x, v.y]; });
}

export function sweepDialog(app) {
  const ed = app.editor, node = oneShape(app, 'sweep along');
  if (!node) return null;
  const path = sweepSource(ed, node);
  if (!path) { toast('Select a Sketch or Scribble: the bar follows its outline', 'info', 5000); return null; }
  const state = { profile: 'round', width: 4, height: 2, wall: 0, closed: true, smooth: 0, keep: false };
  const m = modal({ title: 'Sweep along an outline', width: 440 });
  const heightField = num(state, 'height', 'Height (mm)', { min: 0.2, max: 200, step: 0.5 });
  const show = () => { heightField.style.display = state.profile === 'flat' ? '' : 'none'; };
  const run = async () => {
    const ok = await work(app, () => {
      const M = sweepPath(path, state);
      const z = ed.worldBounds([node]).min.z;
      const fresh = meshNode(moved(M, 0, 0, z), node, { name: (node.name || 'Outline') + ' (swept)', smooth: state.profile === 'round' });
      if (state.keep) ed.addNode(fresh); else ed.replaceNodes([node.id], [fresh]);
      return true;
    });
    if (ok) m.close();
  };
  m.body.append(
    h('div', { class: 'insp-note' }, `A bar is run along the outline of “${node.name || 'the selected shape'}” (${path.length} points).`),
    h('div', { class: 'row' },
      choice(state, 'profile', 'Bar', [['round', 'Round'], ['square', 'Square'], ['flat', 'Flat strip']], show),
      num(state, 'width', 'Width / diameter (mm)', { min: 0.2, max: 200, step: 0.5 }), heightField),
    h('div', { class: 'row' },
      num(state, 'wall', 'Wall (mm, 0 = solid)', { min: 0, max: 50, step: 0.1, title: 'More than 0 makes a hollow tube' }),
      num(state, 'smooth', 'Round the corners (0 to 4)', { min: 0, max: 4, step: 1 })),
    tick(state, 'closed', 'Closed loop: join the end back to the start'),
    tick(state, 'keep', 'Keep the outline shape as well'),
    actions(m, 'Sweep', run));
  show();
  m.el.__tool = { state, run, path };
  return m;
}

// ------------------------------------------------------------------ arrange on the bed
/** Pack shapes onto the workplane. Returns { placed, missed } counts, or null when nothing could be done. */
export async function arrangeBed(app, { gap = 4, margin = 4, rotate = true } = {}) {
  const ed = app.editor;
  const chosen = ed.movableNodes();
  const nodes = (chosen.length > 1 ? chosen : ed.doc.nodes.filter((n) => !n.hidden && !n.locked)).filter((n) => !n.hole);
  if (!nodes.length) { toast('There is nothing to arrange'); return null; }
  if (ed.hasFrame) ed.setFrame(null); // parts are arranged on the main workplane
  const wp = ed.doc.workplane;
  return work(app, () => {
    const res = arrangeOnBed(nodes.map((n) => ({ id: n.id, loops: footprint(n) })), { width: wp.width, length: wp.length, gap, margin, rotate });
    const start = ed.startMatrices(nodes);
    for (const p of res.placed) {
      const n = nodes.find((x) => x.id === p.id);
      ed.applyWorld([n], start, new THREE.Matrix4().fromArray(p.matrix));
      const b = ed.bounds([n], true);
      if (!b.isEmpty() && Math.abs(b.min.z) > 1e-6) ed.applyWorld([n], ed.startMatrices([n]), new THREE.Matrix4().makeTranslation(0, 0, -b.min.z));
    }
    ed.sync();
    ed.commit();
    ed.emit('selection');
    return { placed: res.placed.length, missed: res.missed.length };
  });
}

export function arrangeDialog(app) {
  const ed = app.editor, wp = ed.doc.workplane;
  const state = { gap: 4, margin: 4, rotate: true };
  const m = modal({ title: 'Arrange on the bed', width: 420 });
  const count = ed.movableNodes().length;
  const run = async () => {
    const res = await arrangeBed(app, state);
    if (!res) return;
    m.close();
    app.fit();
    toast(res.missed ? `Arranged ${res.placed} parts. ${res.missed} did not fit on the bed and stayed where they were.` : `Arranged ${res.placed} part${res.placed === 1 ? '' : 's'} on the bed`, res.missed ? 'warn' : 'info', 5000);
  };
  m.body.append(
    h('div', { class: 'insp-note' }, `${count > 1 ? `The ${count} selected shapes are` : 'Every shape is'} packed onto the workplane (${fmt(wp.width)} × ${fmt(wp.length)} mm) by its real outline and set down on it. Set the workplane to your printer's bed in Edit grid.`),
    h('div', { class: 'row' }, num(state, 'gap', 'Space between parts (mm)', { min: 0, max: 50, step: 0.5 }), num(state, 'margin', 'Space at the edge (mm)', { min: 0, max: 50, step: 0.5 })),
    tick(state, 'rotate', 'Parts may be turned in quarter turns to fit'),
    actions(m, 'Arrange', run));
  m.el.__tool = { state, run };
  return m;
}

// ------------------------------------------------------------------ turntable animation
/** Spin the view once round the design and return the frames as an animated GIF (Uint8Array), or null when `stopped()` says to give up. */
export async function turntableGif(app, { width = 480, frames = 36, seconds = 4, onProgress = null, stopped = null } = {}) {
  const vp = app.viewport;
  const sw = vp.canvas.width, sh = vp.canvas.height;
  // every frame is held in memory until the file is written: keep the whole run under about 150 MB
  const fit = Math.min(1, Math.sqrt(37.5e6 / Math.max(1, width * ((width * sh) / sw) * frames)));
  const w = Math.max(16, Math.round(width * fit)), hgt = Math.max(2, Math.round((w * sh) / sw));
  const out = document.createElement('canvas');
  out.width = w; out.height = hgt;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  const start = vp.theta, anim = vp._anim;
  vp._anim = null;
  const shots = [];
  try {
    for (let i = 0; i < frames; i++) {
      vp.theta = start + (i / frames) * Math.PI * 2;
      vp.renderNow();
      ctx.drawImage(vp.canvas, 0, 0, w, hgt);
      shots.push(ctx.getImageData(0, 0, w, hgt).data);
      if (onProgress) onProgress(i + 1, frames);
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0)); // let the window breathe
      if (stopped && stopped()) return null; // cancelled: no file
    }
  } finally {
    vp.theta = start; vp._anim = anim;
    vp.renderNow();
  }
  return encodeGif(shots, w, hgt, { delay: (seconds * 1000) / frames });
}

export function turntableDialog(app) {
  const state = { width: 480, frames: 36, seconds: 4 };
  // closing the dialog (Cancel, the cross, Escape or a click outside) stops the drawing: nothing is saved
  let closed = false;
  const m = modal({ title: 'Turntable animation', width: 420, onClose: () => { closed = true; } });
  const status = h('div', { class: 'insp-note' }, 'The view turns once round the design and is saved as a looping GIF, ready to share. Set up the view you want first.');
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    const ed = app.editor, sel = [...ed.selection];
    try {
      ed.clearSelection(); // no handles or outlines in the picture
      const data = await turntableGif(app, { ...state, stopped: () => closed, onProgress: (i, n) => { status.textContent = `Drawing frame ${i} of ${n}…`; } });
      if (!data || closed) return;
      status.textContent = `Saving (${(data.length / 1048576).toFixed(1)} MB)…`;
      const path = await platform.saveDialog({ title: 'Save animation', defaultName: `${app._fileBase()} turntable.gif`, filters: [{ name: 'Animated GIF', extensions: ['gif'] }], data });
      if (path) { toast('Saved the animation to ' + path); m.close(); } else status.textContent = 'Not saved.';
    } catch (err) {
      status.textContent = err.message || String(err);
    } finally {
      busy = false;
      if (sel.length) ed.select(sel);
    }
  };
  m.body.append(
    h('div', { class: 'row' },
      choice(state, 'width', 'Picture width', [[320, 'Small (320)'], [480, 'Medium (480)'], [640, 'Large (640)'], [800, 'Extra large (800)']], () => { state.width = +state.width; }),
      num(state, 'frames', 'Frames in one turn', { min: 8, max: 120, step: 4, title: 'More frames turn more smoothly and make a bigger file' }),
      num(state, 'seconds', 'Seconds for one turn', { min: 1, max: 20, step: 0.5 })),
    status,
    actions(m, 'Save GIF…', run));
  m.el.__tool = { state, run };
  return m;
}
