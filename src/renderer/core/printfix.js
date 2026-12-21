// Fixes the print check offers: cut a part that is too big into pieces that fit the bed, give
// round holes that lie on their side a roof a printer can build, find parts that nearly touch,
// and ease the bottom edge against a first layer that spreads.
import * as THREE from 'three';
import { kernel, toSolid, fromSolid } from './solid.js';
import { meshBounds } from './meshops.js';
import { clearance } from './meshanalysis.js';
import { splitWithPegs } from './printtools.js';
import { teardropShift } from './shapes.js';

const free = (list) => { for (const s of new Set(list)) { try { s.delete(); } catch { /* already freed */ } } };

// ------------------------------------------------------------------ split to fit the bed
/**
 * How many pieces a part of `size` [x, y, z] has to be cut into along each axis to fit a bed
 * [x, y, z], with `margin` millimetres kept free. The part may lie either way round on the bed:
 * the way that needs fewer pieces is used. Returns { counts: [nx, ny, nz], turned }.
 */
export function piecesToFit(size, bed, margin = 2) {
  const need = (len, room) => Math.max(1, Math.ceil((len - 1e-6) / Math.max(1, room - margin)));
  const straight = [need(size[0], bed[0]), need(size[1], bed[1]), need(size[2], bed[2])];
  const turned = [need(size[0], bed[1]), need(size[1], bed[0]), need(size[2], bed[2])];
  const count = (c) => c[0] * c[1] * c[2];
  return count(turned) < count(straight) ? { counts: turned, turned: true } : { counts: straight, turned: false };
}

/**
 * Cut a closed mesh into pieces that each fit the bed, with pegs across every cut so the pieces
 * line up again. Returns { pieces: [mesh], pegs: [mesh], counts }. `options` go to splitWithPegs
 * (style, diameter, length, clearance, count). Throws when the mesh is not a closed solid.
 */
export function splitToFit(M, bed, options = {}, margin = 2) {
  const bb = meshBounds(M);
  const { counts } = piecesToFit(bb.size, bed, margin);
  let pieces = [M];
  const pegs = [];
  for (let a = 0; a < 3; a++) {
    const axis = 'xyz'[a];
    for (let i = 1; i < counts[a]; i++) {
      const pos = bb.min[a] + (bb.size[a] * i) / counts[a];
      const next = [];
      for (const piece of pieces) {
        const pb = meshBounds(piece);
        if (pos <= pb.min[a] + 1e-4 || pos >= pb.max[a] - 1e-4) { next.push(piece); continue; }
        const res = splitWithPegs(piece, axis, pos, options);
        if (res.pieces.length < 2) { next.push(piece); continue; }
        next.push(...res.pieces);
        pegs.push(...res.pegs);
      }
      pieces = next;
      if (pieces.length > 64) throw new Error('This would make more than 64 pieces. Scale the design down, or split it by hand.');
    }
  }
  return { pieces, pegs, counts };
}

// ------------------------------------------------------------------ bottom edge
/**
 * Take a 45 degree slope of `c` millimetres off the edge that sits on the plate, so a first layer
 * that is squashed wider does not stick out. Works on a non-indexed geometry in world
 * coordinates and returns a new one, or the same geometry when it is not a closed solid.
 */
export function easeBottom(geo, c, steps = 3) {
  const api = kernel();
  if (!api || !(c > 0.01)) return geo;
  const solid = toSolid(geo);
  if (!solid) return geo;
  const made = [solid];
  const k = (x) => { made.push(x); return x; };
  try {
    const bb = solid.boundingBox(), z0 = bb.min[2];
    if (bb.max[2] - z0 < c * 2) return geo; // too flat to take a slope
    const halves = solid.splitByPlane([0, 0, 1], z0 + c);
    made.push(...halves);
    const parts = [halves[0]];
    for (let i = 0; i < steps; i++) {
      const lo = (c * i) / steps, mid = lo + c / steps / 2;
      const cs = k(k(solid.slice(z0 + mid)).offset(-(c - lo), 'Miter', 2));
      if (cs.isEmpty()) continue;
      parts.push(k(k(api.Manifold.extrude(cs, c / steps + (i < steps - 1 ? 0 : 1e-4))).translate(0, 0, z0 + lo)));
    }
    const out = k(api.Manifold.union(parts));
    if (out.isEmpty() || out.status() !== 'NoError') return geo;
    return fromSolid(out);
  } catch (err) {
    console.warn('Could not ease the bottom edge', err);
    return geo;
  } finally { free(made); }
}

// ------------------------------------------------------------------ parts that nearly touch
/**
 * Pairs of separate pieces that are closer than `limit` millimetres without touching.
 * parts: [{ mesh }] (welded meshes in world millimetres). Returns [{ a, b, gap, at }] with the
 * indices of the two pieces and a point in the gap, nearest first. At most `max` pieces are compared.
 */
export function nearGaps(parts, limit = 0.3, max = 24) {
  const list = parts.slice(0, max).map((p, i) => ({ i, mesh: p.mesh, bb: meshBounds(p.mesh) }));
  const out = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j];
      let apart = 0;
      for (let a = 0; a < 3; a++) apart = Math.max(apart, A.bb.min[a] - B.bb.max[a], B.bb.min[a] - A.bb.max[a]);
      if (apart >= limit) continue;
      const c = clearance(A.mesh, B.mesh);
      if (!c.a || !(c.distance < limit)) continue;
      out.push({ a: A.i, b: B.i, gap: c.distance, at: [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2, (c.a[2] + c.b[2]) / 2] });
    }
  }
  return out.sort((p, q) => p.gap - q.gap);
}

// ------------------------------------------------------------------ holes that lie on their side
/**
 * Round holes inside groups whose length runs along the bed: their tops are printed over thin
 * air and sag. Returns [{ path, diameter, turn }]: the ids from the top-level group down to the
 * hole, its diameter in millimetres, and the turn that points a Teardrop Hole's roof straight up.
 */
export function sidewaysHoles(nodes, minDiameter = 6) {
  const found = [];
  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  const visit = (node, parent, path, cut) => {
    const m = parent.clone().multiply(new THREE.Matrix4().fromArray(node.matrix));
    const here = [...path, node.id];
    if (node.type === 'group') {
      // a group that is a hole itself cuts with everything in it
      for (const child of node.children) visit(child, m, here, cut || !!child.hole);
      return;
    }
    if (!cut || node.kind !== 'cylinder' || node.hidden || (node.params.bevel || 0) > 0.01 || (node.round || 0) > 0 || (node.params.sides || 48) < 12) return;
    m.extractBasis(x, y, z);
    const axis = z.clone().normalize();
    if (Math.abs(axis.z) > 0.26) return; // within 15 degrees of lying flat
    const diameter = 20 * Math.min(x.length(), y.length());
    if (diameter < minDiameter) return;
    // the highest point of the rim is where the roof goes
    const turn = (Math.atan2(y.z, x.z) * 180) / Math.PI - 90;
    found.push({ path: here, diameter, turn: Math.round((((turn + 540) % 360) - 180) * 100) / 100 });
  };
  for (const node of nodes) if (!node.hidden && node.type === 'group') visit(node, new THREE.Matrix4(), [], !!node.hole);
  return found;
}

/**
 * Give the holes found by sidewaysHoles() a roof: each becomes a Teardrop Hole of the same size
 * in the same place. Returns new top-level nodes (the old ones are not changed) and how many
 * holes were changed.
 */
export function roofHoles(nodes, found, top = 'pointed') {
  const byId = new Map(found.map((f) => [f.path[f.path.length - 1], f]));
  let changed = 0;
  const redo = (node) => {
    const hit = byId.get(node.id);
    if (hit && node.type === 'shape' && node.kind === 'cylinder') {
      changed += 1;
      const sides = Math.max(12, Math.round(node.params.sides || 48));
      // a shape is centred on its outline: move it so the round part stays where the hole was
      const [sx, sy] = teardropShift(hit.turn, top === 'flat', sides);
      const matrix = new THREE.Matrix4().fromArray(node.matrix).multiply(new THREE.Matrix4().makeTranslation(sx, sy, 0)).toArray();
      return { ...node, kind: 'teardrop', params: { top, turn: hit.turn, sides }, matrix };
    }
    if (!node.children) return node;
    const children = node.children.map(redo);
    return children.some((c, i) => c !== node.children[i]) ? { ...node, children } : node;
  };
  return { nodes: nodes.map(redo), changed };
}
