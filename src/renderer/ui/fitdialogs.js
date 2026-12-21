// Dialogs for "My printer" and for making parts fit: the printer's facts, the fit test, a socket
// cut with the printer's gap, a small test piece cut out of a design, and the fixes the print
// check offers (split to fit the bed, roofs on sideways holes).
import * as THREE from 'three';
import { h, modal, button, toast } from './dom.js';
import { num, choice, actions, moved, work } from './printtools.js';
import { nodeToMesh, meshNode, meshBounds } from '../core/meshops.js';
import { CATALOG, nodeFromCatalog } from '../core/shapes.js';
import { fitTestGaps } from '../core/generators.js';
import { MATERIALS, PRINTER_BEDS, fitGap } from '../core/printer.js';
import { socketCutter, cropToBox, boxAround } from '../core/fittools.js';
import { splitToFit, roofHoles } from '../core/printfix.js';

const fmt = (v, d = 2) => +(+v).toFixed(d);
const nameOf = (n, fallback) => n.name || fallback;

// ------------------------------------------------------------------ my printer
/** The facts about the printer that the print check, the fit tools and slicing share. */
export function printerDialog(app, { onDone = null } = {}) {
  const pr = app.printer();
  const state = { x: pr.bed.x, y: pr.bed.y, z: pr.bed.z, nozzle: pr.nozzle, layer: pr.layer, fit: pr.fit, material: pr.material, walls: pr.walls, infill: pr.infill, ease: pr.ease, origin: pr.origin, preset: '' };
  const hit = PRINTER_BEDS.findIndex(([, x, y, z]) => x === state.x && y === state.y && z === state.z);
  state.preset = hit >= 0 ? String(hit) : '';
  const m = modal({ title: 'My printer', width: 500 });
  const bedRow = h('div', { class: 'row' });
  const bedFields = () => {
    while (bedRow.firstChild) bedRow.removeChild(bedRow.firstChild);
    const own = () => { state.preset = ''; preset.querySelector('select').value = ''; };
    bedRow.append(num(state, 'x', 'Bed width, X (mm)', { min: 20, max: 2000, step: 1 }, own), num(state, 'y', 'Bed depth, Y (mm)', { min: 20, max: 2000, step: 1 }, own), num(state, 'z', 'Height, Z (mm)', { min: 20, max: 2000, step: 1 }, own));
  };
  const preset = choice(state, 'preset', 'Printer', [['', 'My own sizes'], ...PRINTER_BEDS.map(([name, x, y, z], i) => [String(i), `${name} (${x} × ${y} × ${z} mm)`])], () => {
    const p = PRINTER_BEDS[+state.preset];
    if (state.preset !== '' && p) { state.x = p[1]; state.y = p[2]; state.z = p[3]; bedFields(); }
  });
  bedFields();
  const fitField = num(state, 'fit', 'Gap for a sliding fit (mm)', { min: 0, max: 0.6, step: 0.05, title: 'The room a part needs on each side to slide into a hole on this printer. Print the fit test to find it.' });
  const save = () => {
    app.setPrinter({ bed: { x: state.x, y: state.y, z: state.z }, nozzle: state.nozzle, layer: state.layer, fit: state.fit, material: state.material, walls: Math.round(state.walls), infill: state.infill, ease: state.ease, origin: state.origin });
    m.close();
    toast('Saved your printer');
    if (onDone) onDone();
  };
  m.body.append(
    preset, bedRow,
    h('div', { class: 'row' }, num(state, 'nozzle', 'Nozzle (mm)', { min: 0.1, max: 2, step: 0.05 }), num(state, 'layer', 'Layer height (mm)', { min: 0.04, max: 1.2, step: 0.02 })),
    h('div', { class: 'row' },
      choice(state, 'material', 'Plastic', Object.keys(MATERIALS).map((k) => [k, k])),
      num(state, 'walls', 'Walls', { min: 1, max: 10, step: 1, title: 'How many passes round the outside of each layer' }),
      num(state, 'infill', 'Infill (%)', { min: 0, max: 100, step: 5, title: 'How much of the inside is filled' })),
    h('div', { class: 'row' }, fitField,
      h('div', { class: 'field' }, h('span', {}, ' '), button({ label: 'Measure it…', cls: 'btn-outline', title: 'Print a small test piece once and tell the app which hole fitted', onClick: () => fitTestDialog(app, { onDone: (v) => { state.fit = v; fitField.querySelector('input').value = v; } }) }))),
    h('div', { class: 'insp-note' }, 'New generator shapes (lids, hinges, knobs, nuts, screw holes), split pegs and sockets start with this gap. Shapes you have already made keep the clearance they have.'),
    h('div', { class: 'row' },
      num(state, 'ease', 'Ease the bottom edge (mm)', { min: 0, max: 1, step: 0.05, title: 'Takes a small slope off the edge on the plate when a file is exported, against a first layer that is squashed wider. 0 leaves it alone; most slicers have their own setting for this.' }),
      choice(state, 'origin', 'Where X0 Y0 is', [['corner', 'Front left corner'], ['center', 'Middle of the bed']])),
    actions(m, 'Save', save));
  m.el.__tool = { state, run: save };
  return m;
}

// ------------------------------------------------------------------ fit test
/** Add a Fit Test piece to the design, standing on the workplane. Returns the new shape. */
export function addFitTest(ed) {
  const node = nodeFromCatalog(CATALOG.find((c) => c.id === 'gen-fittest'));
  node.name = 'Fit Test';
  ed.addAtViewCenter(node);
  return node;
}

/** Print the test piece once, say which hole fitted, and every fit follows your printer. */
export function fitTestDialog(app, { onDone = null } = {}) {
  const ed = app.editor;
  const gaps = fitTestGaps({ gap: 0.1, step: 0.05, count: 6 });
  const state = { fit: fitGap() };
  const m = modal({ title: 'Fit test', width: 480 });
  const field = num(state, 'fit', 'Gap of the hole that fitted (mm)', { min: 0, max: 0.6, step: 0.05, title: 'The number beside the hole, divided by 100: 15 is 0.15 mm' });
  const picks = h('div', { class: 'insp-row-btns' }, ...gaps.map((g) => button({ label: String(Math.round(g * 100)), cls: 'btn-outline', title: `${g.toFixed(2)} mm`, onClick: () => { state.fit = g; field.querySelector('input').value = g; } })));
  const save = () => {
    app.setPrinter({ fit: state.fit });
    m.close();
    toast(`Saved: parts get ${fitGap().toFixed(2)} mm of room on each side`, 'info', 5000);
    if (onDone) onDone(fitGap());
  };
  m.body.append(
    h('div', { class: 'insp-note' }, 'How tightly parts fit depends on the printer and the plastic. Print this small test piece once: a plate with a row of holes, each a little bigger than the last, and a pin. The number beside each hole is its gap in hundredths of a millimetre.'),
    h('div', { class: 'modal-actions', style: { justifyContent: 'flex-start' } }, button({ label: 'Add the test piece to this design', icon: 'plus', cls: 'btn-outline', onClick: () => { addFitTest(ed); app.fit(); toast('Added the fit test. Export it, print it, then come back here.', 'info', 6000); } })),
    h('div', { class: 'insp-note' }, 'Try the pin in each hole. Pick the smallest hole it slides into by hand without forcing:'),
    picks, field,
    h('div', { class: 'insp-note' }, 'From then on new lids, hinges, knobs, nuts, screw holes, split pegs and sockets start with that gap.'),
    actions(m, 'Save the fit', save));
  m.el.__tool = { state, run: save };
  return m;
}

// ------------------------------------------------------------------ fit one part into another
const SIDE = { top: [2, 1], bottom: [2, -1], back: [1, 1], front: [1, -1], right: [0, 1], left: [0, -1] };

/**
 * Cut a socket for `plug` into `body`, with `gap` millimetres of room on every side. The body
 * becomes a group of itself and the socket (a hole), so it can still be edited; the plug is left
 * as it is. Resolves to the new group. One undo step.
 */
export async function makeSocket(ed, plug, body, { gap = fitGap(), open = 'none' } = {}) {
  const pb = ed.worldBounds([plug]), bb = ed.worldBounds([body]);
  let reach = 0;
  if (SIDE[open]) {
    const [a, sign] = SIDE[open], key = 'xyz'[a];
    reach = Math.max(1, (sign > 0 ? bb.max[key] - pb.max[key] : pb.min[key] - bb.min[key]) + 1);
  }
  const cutter = socketCutter(nodeToMesh(plug), { gap, open, reach });
  const hole = meshNode(cutter, { color: '#b0bec5' }, { name: `Socket for ${nameOf(plug, 'the part')}` });
  hole.hole = true;
  ed.doc.nodes.push(hole);
  ed.selection = new Set([body.id, hole.id]);
  await ed.group('union');
  return ed.selectedNodes()[0] || null;
}

export function makeFitDialog(app) {
  const ed = app.editor, nodes = ed.movableNodes();
  if (nodes.length !== 2) { toast('Select two shapes: the part that goes in, and the shape it goes into', 'info', 5000); return null; }
  const vol = (n) => { const s = ed.worldBounds([n]).getSize(new THREE.Vector3()); return s.x * s.y * s.z; };
  // the bigger shape is the one that gets the socket, until you swap them
  let body = vol(nodes[0]) >= vol(nodes[1]) ? nodes[0] : nodes[1];
  let plug = nodes.find((n) => n !== body);
  const state = { gap: fitGap(), open: 'none' };
  const m = modal({ title: 'Fit one part into another', width: 470 });
  const info = h('div', { class: 'insp-note' });
  const describe = () => { info.textContent = `“${nameOf(body, 'The bigger shape')}” gets a socket that “${nameOf(plug, 'the smaller shape')}” fits into. The part that goes in is not changed.`; };
  const run = async () => {
    const made = await work(app, () => makeSocket(ed, plug, body, state));
    if (!made) return;
    m.close();
    toast(`Made a socket with ${fmt(state.gap)} mm of room on every side`, 'info', 5000);
  };
  m.body.append(
    info,
    h('div', { class: 'modal-actions', style: { justifyContent: 'flex-start' } }, button({ label: 'Swap the two', cls: 'btn-outline', onClick: () => { [body, plug] = [plug, body]; describe(); } })),
    h('div', { class: 'row' },
      num(state, 'gap', 'Room on every side (mm)', { min: 0, max: 2, step: 0.05, title: 'Starts at your printer\'s measured fit. More is looser.' }),
      choice(state, 'open', 'The part goes in from', [['none', 'Nowhere: cut its own shape only'], ['top', 'Above'], ['bottom', 'Below'], ['front', 'The front'], ['back', 'The back'], ['left', 'The left'], ['right', 'The right']])),
    h('div', { class: 'insp-note' }, 'Put the part where it should sit first. Choosing a side also cuts the way in from there. The shape with the socket becomes a group: Edit parts still reaches what it was made of.'),
    actions(m, 'Make the socket', run));
  describe();
  m.el.__tool = { state, run, roles: () => ({ body, plug }), swap: () => { [body, plug] = [plug, body]; describe(); } };
  return m;
}

// ------------------------------------------------------------------ test piece
/**
 * Copy the part of the design inside a box round `point` (world millimetres) and set the copy
 * down beside the design: a small piece to print first, to try a joint or a fit. The design is
 * not changed. Returns the new shapes (one for each shape the box reaches). One undo step.
 */
export function addTestPiece(ed, point, size) {
  const nodes = ed.doc.nodes.filter((n) => !n.hidden && !n.hole);
  const all = ed.worldBounds(nodes);
  const box = boxAround(point, size, all.min.z);
  const cut = [];
  for (const node of nodes) {
    const b = ed.worldBounds([node]);
    if (b.max.x < box.min[0] || b.min.x > box.max[0] || b.max.y < box.min[1] || b.min.y > box.max[1] || b.max.z < box.min[2] || b.min.z > box.max[2]) continue;
    const part = cropToBox(nodeToMesh(node), box.min, box.max);
    if (part) cut.push({ node, part });
  }
  if (!cut.length) throw new Error('Nothing of the design is inside that box');
  // all the pieces move together, so they stay fitted into each other
  let lowest = Infinity, left = Infinity;
  for (const c of cut) { const mb = meshBounds(c.part); lowest = Math.min(lowest, mb.min[2]); left = Math.min(left, mb.min[0]); }
  const dx = all.max.x + 10 - left, dz = -lowest;
  const fresh = cut.map((c) => meshNode(moved(c.part, dx, 0, dz), c.node, { name: `${nameOf(c.node, 'Part')} (test)` }));
  ed.doc.nodes.push(...fresh);
  ed.selection = new Set(fresh.map((n) => n.id));
  ed.sync();
  ed.commit();
  ed.emit('selection');
  return fresh;
}

export function testPieceDialog(app, point) {
  const ed = app.editor;
  const state = { width: 25, depth: 25, height: 20 };
  const m = modal({ title: 'Cut out a test piece', width: 440 });
  const run = async () => {
    const fresh = await work(app, () => addTestPiece(ed, point, [state.width, state.depth, state.height]));
    if (!fresh) return;
    m.close();
    app.fit();
    toast(`Cut out a test piece of ${fresh.length} part${fresh.length === 1 ? '' : 's'}, set down beside the design. Export the selected shapes to print just this.`, 'info', 7000);
  };
  m.body.append(
    h('div', { class: 'insp-note' }, 'Copies the part of the design inside a box round the point you clicked, and sets it down beside the design. Print that small piece first to try a joint, a thread or a fit, instead of the whole design.'),
    h('div', { class: 'row' }, num(state, 'width', 'Width, X (mm)', { min: 2, max: 500, step: 1 }), num(state, 'depth', 'Depth, Y (mm)', { min: 2, max: 500, step: 1 }), num(state, 'height', 'Height, Z (mm)', { min: 2, max: 500, step: 1 })),
    h('div', { class: 'insp-note' }, 'Shapes that fit into each other stay fitted in the copy. The design itself is not changed.'),
    actions(m, 'Cut out', run));
  m.el.__tool = { state, run };
  return m;
}

/** Click the joint or detail to try, then choose how big a piece to cut out round it. */
export async function testPieceTool(app) {
  const ed = app.editor;
  if (!ed.doc.nodes.some((n) => !n.hidden && !n.hole)) { toast('Add a shape first'); return null; }
  if (app.explode.on) app.explode.set(false);
  const pts = await ed.pickPoints(1, 'Test piece: click the joint or detail you want to try (Esc to cancel)');
  if (!pts) return null;
  const p = pts[0].point;
  return testPieceDialog(app, [p.x, p.y, p.z]);
}

// ------------------------------------------------------------------ fixes from the print check
/**
 * Cut the shapes with these ids into pieces that fit the printer's bed, with loose pegs across
 * each cut. The pieces are moved a little apart. Returns { pieces, pegs } counts. One undo step.
 */
export function splitNodesToFit(app, ids, { gap = 6 } = {}) {
  const ed = app.editor, bed = app.printer().bed;
  const nodes = ids.map((id) => ed.node(id)).filter((n) => n && !n.locked);
  if (!nodes.length) throw new Error('The shapes are locked');
  const fresh = [];
  let pieces = 0, pegs = 0;
  for (const node of nodes) {
    const M = nodeToMesh(node), bb = meshBounds(M);
    const res = splitToFit(M, [bed.x, bed.y, bed.z], { style: 'dowel', diameter: 4, length: 8, clearance: fitGap(), count: 2 });
    const base = nameOf(node, 'Part');
    res.pieces.forEach((piece, i) => {
      // each piece steps away from the corner it came from, so the cuts open up
      const pb = meshBounds(piece), shift = [0, 1, 2].map((a) => Math.round(((pb.center[a] - bb.min[a]) / (bb.size[a] || 1)) * res.counts[a] - 0.5) * (res.counts[a] > 1 ? gap : 0));
      fresh.push(meshNode(moved(piece, shift[0], shift[1], shift[2]), node, { name: `${base} (piece ${i + 1})` }));
    });
    const far = bb.max[0] + (res.counts[0] - 1) * gap + 8;
    res.pegs.forEach((peg, i) => fresh.push(meshNode(moved(peg, far + (i % 8) * 7, bb.min[1] + 2 + Math.floor(i / 8) * 7, bb.min[2]), { color: '#b0bec5' }, { name: 'Peg' })));
    pieces += res.pieces.length; pegs += res.pegs.length;
  }
  ed.replaceNodes(nodes.map((n) => n.id), fresh);
  return { pieces, pegs };
}

/** Give the sideways holes the print check found a roof (see sidewaysHoles). Returns how many were changed. One undo step. */
export function roofSidewaysHoles(ed, holes, top = 'pointed') {
  const { nodes, changed } = roofHoles(ed.doc.nodes, holes, top);
  if (!changed) return 0;
  ed.doc.nodes = nodes;
  ed.sync();
  ed.commit();
  ed.emit('selection');
  return changed;
}
