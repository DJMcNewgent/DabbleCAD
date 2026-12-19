// Geometry engine: builds (and caches) the mesh for any node, including boolean groups.
import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg';
import { KINDS } from './shapes.js';
import { geomKey, mat4, ownColors } from './doc.js';
import { solidBoolean, withSolid } from './solid.js';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const CREASE = 0.58; // ~33 degrees
const cache = new Map();
const CACHE_LIMIT = 500;
export const stats = { csgRuns: 0, csgFailures: 0, lastCsgMs: 0, solidRuns: 0, fallbackRuns: 0 };

const evaluator = new Evaluator();
evaluator.attributes = ['position', 'normal', 'color'];
evaluator.useGroups = false;
evaluator.useCDTClipping = true;

const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

function finalize(g) {
  g.computeBoundingBox();
  g.computeBoundingSphere();
  if (g.attributes.position.count > 0) {
    try { g.computeBoundsTree(); } catch { /* fall back to brute force raycasts */ }
  }
  return g;
}

function finishPrimitive(raw, kind, smooth = false) {
  let g = raw;
  // an edited mesh may carry painted vertex colours; everything else is rebuilt from positions
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && !(kind === 'mesh' && name === 'color')) g.deleteAttribute(name);
  g.clearGroups();
  g.morphAttributes = {};
  const tris = triCount(g);
  if (tris < 350000) {
    if (!g.index) g = mergeVertices(g, 1e-4);
    else g = mergeVertices(g.toNonIndexed(), 1e-4);
    g = toCreasedNormals(g, kind === 'mesh' ? (smooth ? 1.15 : 0.45) : CREASE);
  } else {
    // copy: the caller's position array (e.g. an imported mesh's params) must not be translated in place
    g = g.index ? g.toNonIndexed() : g.clone();
    g.computeVertexNormals();
  }
  g.computeBoundingBox();
  const bb = g.boundingBox;
  if (isFinite(bb.min.x)) g.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, -bb.min.z);
  return finalize(g);
}

function flipWinding(g) {
  for (const attr of Object.values(g.attributes)) {
    const a = attr.array, n = attr.itemSize;
    for (let i = 0; i < attr.count; i += 3) {
      for (let k = 0; k < n; k++) {
        const t = a[(i + 1) * n + k];
        a[(i + 1) * n + k] = a[(i + 2) * n + k];
        a[(i + 2) * n + k] = t;
      }
    }
  }
}

function paint(g, hex) {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

/** Geometry of a child, baked into its parent's space with a colour attribute. */
function bakedChild(child, parentMatrix) {
  let g = getGeometry(child).clone();
  if (g.index) g = g.toNonIndexed();
  g.boundsTree = undefined;
  const m = parentMatrix ? parentMatrix.clone().multiply(mat4(child.matrix)) : mat4(child.matrix);
  g.applyMatrix4(m);
  if (m.determinant() < 0) flipWinding(g);
  if (!(ownColors(child) && g.attributes.color)) paint(g, child.color);
  return g;
}

// Bundles are transparent to booleans: their members act as individual operands.
function collectOperands(children, parentMatrix, out) {
  for (const c of children) {
    if (c.type === 'group' && c.mode === 'bundle') {
      const m = parentMatrix ? parentMatrix.clone().multiply(mat4(c.matrix)) : mat4(c.matrix);
      collectOperands(c.children, m, out);
    } else {
      const g = bakedChild(c, parentMatrix);
      if (g.attributes.position.count >= 3) out.push({ g, hole: c.hole });
    }
  }
  return out;
}

function mergeRaw(geos) {
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arr = new Float32Array(total * 3);
    let o = 0;
    for (const g of geos) { arr.set(g.attributes[name].array.subarray(0, g.attributes[name].count * 3), o); o += g.attributes[name].count * 3; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  return out;
}

function csg(a, b, op) {
  const A = a.isBrush ? a : new Brush(a);
  const B = new Brush(b);
  A.updateMatrixWorld();
  B.updateMatrixWorld();
  // the CSG library still passes an option its BVH dependency has renamed; keep the console readable
  const warn = console.warn;
  console.warn = (...args) => { if (!String(args[0]).includes('maxLeafSize')) warn.apply(console, args); };
  try { return evaluator.evaluate(A, B, op); } finally { console.warn = warn; }
}

function buildGroup(node) {
  if (node.mode === 'bundle') {
    const parts = node.children.map((c) => bakedChild(c, null)).filter((g) => g.attributes.position.count);
    return parts.length ? mergeRaw(parts) : emptyGeometry();
  }
  const ops = collectOperands(node.children, null, []);
  const solids = ops.filter((o) => !o.hole).map((o) => o.g);
  const holes = ops.filter((o) => o.hole).map((o) => o.g);
  if (!ops.length) return emptyGeometry();
  const t0 = performance.now();
  stats.csgRuns += 1;
  // Preferred path: the solid kernel, which always returns a closed, printable mesh.
  const solid = solidBoolean(solids, holes, node.mode);
  if (solid) {
    stats.solidRuns += 1;
    stats.lastCsgMs = performance.now() - t0;
    if (!solid.attributes.position.count) return emptyGeometry();
    return toCreasedNormals(solid, CREASE);
  }
  // Fallback for operands that are not closed solids (e.g. some imported meshes).
  stats.fallbackRuns += 1;
  try {
    let result;
    if (!solids.length) {
      result = holes[0];
      for (let i = 1; i < holes.length; i++) result = csg(result, holes[i], ADDITION);
    } else {
      result = solids[0];
      const joinOp = node.mode === 'intersect' ? INTERSECTION : ADDITION;
      for (let i = 1; i < solids.length; i++) result = csg(result, solids[i], joinOp);
      for (const h of holes) {
        if ((result.isBrush ? result.geometry : result).attributes.position.count < 3) break;
        result = csg(result, h, SUBTRACTION);
      }
    }
    let g = result.isBrush ? result.geometry : result;
    g.boundsTree = undefined;
    g.halfEdges = undefined;
    g.groupIndices = undefined;
    g.clearGroups();
    if (g.index) g = g.toNonIndexed();
    stats.lastCsgMs = performance.now() - t0;
    return g;
  } catch (err) {
    console.warn('Boolean operation failed, falling back to a simple merge', err);
    stats.csgFailures += 1;
    return mergeRaw(solids.length ? solids : holes);
  }
}

export const ROUND_LIMIT = 6000; // triangles; beyond this the operation takes too long to be usable
export const SLOW_ROUND_LIMIT = 1200; // the same, for the slower jobs: top-only, bottom-only and inside corners
// 'topbottom': the top and the bottom edges are rounded, the upright edges stay sharp
export const EDGE_SETS = ['all', 'upper', 'topbottom', 'top', 'bottom', 'sides'];
const edgeSet = (v) => (EDGE_SETS.includes(v) ? v : 'all');
export const MAX_ROUND_SEGS = 120; // past about 48 a round looks and prints the same, only slower
const AUTO_MAX = 48; // 'Auto' never goes past this
const AUTO_TOLERANCE = 0.01; // mm: how far 'Auto' lets the flat steps stray from a true curve

/** The fewest steps around a quarter round of this radius (mm) that stay within AUTO_TOLERANCE. */
export function autoSegments(radius) {
  if (!(radius > AUTO_TOLERANCE)) return 2;
  const half = Math.acos(1 - AUTO_TOLERANCE / radius); // half the angle one step may cover
  return Math.min(AUTO_MAX, Math.max(2, Math.ceil(Math.PI / 4 / half)));
}

/** The largest stretch the node's own transform applies, so 'Auto' follows the size on the plate. */
export function nodeScale(node) {
  const m = node.matrix;
  if (!m) return 1;
  return Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])) || 1;
}

/** The stretch the node's transform applies along each of its own axes. */
export function axisScale(node) {
  const m = node.matrix;
  if (!m) return [1, 1, 1];
  return [Math.hypot(m[0], m[1], m[2]) || 1, Math.hypot(m[4], m[5], m[6]) || 1, Math.hypot(m[8], m[9], m[10]) || 1];
}
const isUnit = (s) => s.every((v) => Math.abs(v - 1) < 1e-6);
const scaleTag = (s) => (isUnit(s) ? '' : '#' + s.map((v) => Math.round(v * 1e5) / 1e5).join(','));

/** Is this shape built at its real size (its radius or bevel is in millimetres on the plate)? */
export const isSized = (node) => node.type === 'shape' && !!(KINDS[node.kind] && KINDS[node.kind].sized);

/**
 * How many millimetres on the workplane one unit of a length setting is. A shape that is stretched
 * to its size (a cone, a gear, a bolt...) has its settings stretched with it; one built at its real
 * size does not.
 */
export function paramScale(node, def) {
  if (!def || !def.mm || node.type !== 'shape' || isSized(node)) return 1;
  const s = axisScale(node);
  return def.mm === 'y' ? s[1] : def.mm === 'z' ? s[2] : s[0];
}

/** Is the shape stretched by different amounts in the directions this length setting runs in? */
export function paramUneven(node, def) {
  if (!def || !def.mm || node.type !== 'shape' || isSized(node)) return false;
  const s = axisScale(node), differ = (a, b) => Math.abs(a - b) > 1e-4 * Math.max(a, b);
  if (def.mm === 'r') return differ(s[0], s[1]);
  if (def.mm === 'a') return differ(s[0], s[1]) || differ(s[0], s[2]);
  return false;
}

/** The radius (mm on the plate) a shape parameter's 'Auto' works from. */
export function autoRadius(node, def) {
  return (Number(node.params[def.auto]) || 0) * (isSized(node) ? 1 : nodeScale(node));
}

/** Replace 'auto' segment settings with the count the current radius needs. */
function resolveAuto(node) {
  let out = node;
  if (node.roundSegs === 'auto') out = { ...out, roundSegs: autoSegments(Math.max(node.round || 0, node.fillet || 0)) };
  const def = node.type === 'shape' && KINDS[node.kind];
  if (def && node.params) {
    for (const d of def.params) {
      if (d.auto && node.params[d.key] === 'auto') out = { ...out, params: { ...out.params, [d.key]: autoSegments(autoRadius(node, d)) } };
    }
  }
  return out;
}

/**
 * Run a rounding step at the size the shape has on the plate, so a 10 mm round is 10 mm
 * however the shape was stretched, then hand back geometry in the node's own units.
 */
function atRealSize(base, s, fn) {
  if (isUnit(s)) return fn(base);
  const big = base.clone();
  big.applyMatrix4(new THREE.Matrix4().makeScale(s[0], s[1], s[2]));
  const out = fn(big);
  big.dispose();
  out.applyMatrix4(new THREE.Matrix4().makeScale(1 / s[0], 1 / s[1], 1 / s[2]));
  return out;
}
/** Steps around a quarter round: the node's own setting, or `def` (the long-standing default) when unset. */
const segsOf = (segs, def) => (segs > 0 ? Math.min(MAX_ROUND_SEGS, Math.max(1, Math.round(segs))) : def);

/**
 * Round (or bevel) only the edges around the top, leaving upright edges sharp. Works down
 * through the top `r` mm in a few layers; in each one the solid is cut back from its own
 * outline by the distance a quarter circle (or a 45 degree slope) needs at that depth.
 */
function roundTop(api, s, k, r, bevel, segs) {
  const { Manifold } = api;
  const bb = s.boundingBox(), top = bb.max[2], pad = r + 1;
  // each layer is a slow pass, so the steps down the side stop at 12 however smooth the round
  const n = segsOf(segs, 0), layers = bevel ? 1 : Math.min(12, n || 4), h = r / layers, eps = Math.min(0.02, h / 5);
  const inset = (depth) => (bevel ? r - depth : r - Math.sqrt(Math.max(0, r * r - (r - depth) * (r - depth))));
  const w = bb.max[0] - bb.min[0] + 2 * pad, d = bb.max[1] - bb.min[1] + 2 * pad;
  const cuts = [];
  for (let i = 0; i < layers; i++) {
    // everything outside the solid, in a thin sheet at the bottom of this layer
    const sheet = k(k(Manifold.cube([w, d, eps])).translate(bb.min[0] - pad, bb.min[1] - pad, top - (i + 1) * h));
    const outside = k(sheet.subtract(s));
    if (outside.isEmpty()) continue;
    const cone = k(Manifold.cylinder(h, Math.max(1e-3, inset((i + 1) * h)), Math.max(1e-3, inset(i * h)), bevel ? 8 : n ? Math.min(48, Math.max(12, 4 * n)) : 12));
    cuts.push(k(outside.minkowskiSum(cone)));
  }
  if (!cuts.length) return s;
  return k(s.subtract(cuts.length === 1 ? cuts[0] : k(Manifold.union(cuts))));
}

/**
 * Round the upright outside edges of a shape with upright walls (a tube, a box, a star, text...)
 * exactly: only the corners of its outline seen from above are cut away, so holes, wall
 * thickness and every flat side stay as they were. Returns null for shapes that lean or
 * taper (a pyramid, a wedge), which go the general way.
 */
function roundOutline(api, s, k, r, bevel, segs) {
  const { CrossSection, Manifold } = api;
  const bb = s.boundingBox(), height = bb.max[2] - bb.min[2];
  const foot = k(s.project());
  if (!(height > 0) || s.volume() < 0.8 * foot.area() * height) return null;
  // the outline without its holes: counter-clockwise loops are the outsides
  const area = (loop) => { let a = 0; for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) a += loop[j][0] * loop[i][1] - loop[i][0] * loop[j][1]; return a / 2; };
  const outers = foot.toPolygons().filter((loop) => area(loop) > 0);
  if (!outers.length) return null;
  const outer = k(new CrossSection(outers, 'Positive'));
  // shrink then grow: outside corners come back round, everything else comes back as it was.
  // A bevel uses a flat-cornered grow, from further in so the flat is about as wide as the radius.
  const d = bevel ? r * 1.7 : r, round = 4 * segsOf(segs, 4);
  const opened = k(k(outer.offset(-d, 'Round', 2, round)).offset(d, bevel ? 'Square' : 'Round', 2, round));
  // parts thinner than the round (fins, gear teeth) would vanish with it: keep those as they were
  const lost = k(outer.subtract(opened)), t = 0.25 * d;
  const thin = k(k(k(lost.offset(-t, 'Round', 2, 16)).offset(t * 1.05, 'Round', 2, 16)).intersect(lost));
  const mask = thin.isEmpty() ? opened : k(opened.add(thin));
  if (mask.isEmpty()) return null;
  const prism = k(k(Manifold.extrude(mask, height + 2)).translate(0, 0, bb.min[2] - 1));
  return s.intersect(prism);
}

/**
 * Round (or bevel) outside edges without changing the overall size. `edges` picks which:
 * 'all', 'upper' (everything but the bottom, so the part still sits flat), 'top',
 * 'bottom' or 'sides' (upright edges only). Up is the shape's own Z axis.
 * All but top and bottom shrink the solid and grow it back with a rounded tool, so holes
 * and gaps end up slightly tighter. Returns the input when it cannot run.
 */
function roundEdges(base, radius, style, edges, segs) {
  edges = edgeSet(edges);
  const bevel = style === 'bevel';
  const slow = edges === 'top' || edges === 'bottom' || edges === 'topbottom';
  const limit = slow ? SLOW_ROUND_LIMIT : ROUND_LIMIT;
  const tris = triCount(base);
  if (tris < 4 || tris > limit) { stats.roundSkipped = tris > limit ? 'detail' : 'empty'; return base.clone(); }
  const bb = base.boundingBox;
  const size = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z];
  const c = [(bb.max.x + bb.min.x) / 2, (bb.max.y + bb.min.y) / 2, (bb.max.z + bb.min.z) / 2];
  const room = edges === 'all' || edges === 'topbottom' ? Math.min(...size) / 2 : edges === 'sides' ? Math.min(size[0], size[1]) / 2 : Math.min(size[0] / 2, size[1] / 2, size[2]);
  const r = Math.min(radius, room - 0.05);
  if (!(r > 0.01)) return base.clone();
  const flat = base.index ? base.toNonIndexed() : base;
  const out = withSolid(flat, (api, s, k) => {
    const { Manifold } = api;
    if (edges === 'top') return k(roundTop(api, s, k, r, bevel, segs)).simplify(0.005);
    if (edges === 'bottom') return k(k(roundTop(api, k(s.mirror([0, 0, 1])), k, r, bevel, segs)).mirror([0, 0, 1])).simplify(0.005);
    if (edges === 'topbottom') {
      const upper = k(roundTop(api, s, k, r, bevel, segs));
      return k(k(roundTop(api, k(upper.mirror([0, 0, 1])), k, r, bevel, segs)).mirror([0, 0, 1])).simplify(0.005);
    }
    if (edges === 'sides') { const exact = roundOutline(api, s, k, r, bevel, segs); if (exact) return exact; }
    // the tool that is swept around the shrunken solid, and how much height it adds
    let tool, anchorZ = c[2], grow = 2 * r;
    const ball = bevel ? 4 : 4 * segsOf(segs, 2);
    if (edges === 'upper') { tool = k(k(Manifold.sphere(r, ball)).trimByPlane([0, 0, 1], 0)); anchorZ = bb.min.z; grow = r; }
    else if (edges === 'sides') { grow = 0.02; tool = k(Manifold.cylinder(grow, r, r, bevel ? 4 : 4 * segsOf(segs, 4))); anchorZ = bb.min.z; }
    else tool = k(Manifold.sphere(r, ball));
    const scale = [(size[0] - 2 * r) / size[0], (size[1] - 2 * r) / size[1], (size[2] - grow) / size[2]];
    const small = k(k(k(s.translate(-c[0], -c[1], -anchorZ)).scale(scale)).translate(c[0], c[1], anchorZ));
    return small.minkowskiSum(tool);
  });
  if (!out || !out.attributes.position.count) { stats.roundSkipped = 'open'; return base.clone(); }
  return toCreasedNormals(out, bevel ? 0.2 : CREASE);
}

/**
 * Fill every inside corner with a fillet (or a 45 degree slope): the solid is grown by a
 * ball and then cut back by the same ball, which leaves flat faces and outside edges where
 * they were. Slots and holes narrower than twice the radius close up.
 */
function filletCorners(base, radius, style, segs) {
  const bevel = style === 'bevel';
  const tris = triCount(base);
  if (tris < 4 || tris > SLOW_ROUND_LIMIT) { stats.roundSkipped = tris > SLOW_ROUND_LIMIT ? 'detail' : 'empty'; return base.clone(); }
  const r = Math.min(radius, 5);
  if (!(r > 0.01)) return base.clone();
  const flat = base.index ? base.toNonIndexed() : base;
  const out = withSolid(flat, (api, s, k) => {
    const ball = k(api.Manifold.sphere(r, bevel ? 4 : 4 * segsOf(segs, 2)));
    // tidying the grown solid first makes cutting it back several times faster
    return k(k(k(s.minkowskiSum(ball)).simplify(0.005)).minkowskiDifference(ball)).simplify(0.005);
  });
  if (!out || !out.attributes.position.count) { stats.roundSkipped = 'open'; return base.clone(); }
  return toCreasedNormals(out, bevel ? 0.2 : CREASE);
}

function emptyGeometry() {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(0), 3));
  return g;
}

export function getGeometry(node) {
  node = resolveAuto(node);
  // rounds and sized shapes depend on the stretch along each axis, so it is part of the key
  const s = node.round > 0 || node.fillet > 0 || isSized(node) ? axisScale(node) : [1, 1, 1];
  const key = geomKey(node) + scaleTag(s);
  let g = cache.get(key);
  if (g) {
    cache.delete(key); // refresh LRU position
    cache.set(key, g);
    return g;
  }
  const own = node.round > 0 && !(node.fillet > 0) && node.type === 'shape' && KINDS[node.kind] && KINDS[node.kind].rounded;
  const exact = own ? own(node.params, s, { r: node.round, bevel: node.roundStyle === 'bevel', edges: edgeSet(node.roundEdges), segs: segsOf(node.roundSegs, 2) }) : null;
  if (exact) {
    // the shape rounds its own edges: exact, quick, and holes keep their size
    g = finishPrimitive(exact, node.kind);
    if (!isUnit(s)) g = finalize(g.applyMatrix4(new THREE.Matrix4().makeScale(1 / s[0], 1 / s[1], 1 / s[2])));
  } else if (node.round > 0) {
    // outside edges go last, on top of any filled inside corners
    g = finalize(atRealSize(getGeometry({ ...node, round: 0 }), s, (b) => roundEdges(b, node.round, node.roundStyle, node.roundEdges, node.roundSegs)));
  } else if (node.fillet > 0) {
    g = finalize(atRealSize(getGeometry({ ...node, fillet: 0 }), s, (b) => filletCorners(b, node.fillet, node.roundStyle, node.roundSegs)));
  } else if (node.type === 'group') {
    g = finalize(buildGroup(node));
  } else {
    const def = KINDS[node.kind];
    let raw;
    try {
      raw = def.sized ? def.build(node.params, s) : def.build(node.params);
    } catch (err) {
      console.warn('Shape build failed', node.kind, err);
      raw = new THREE.BoxGeometry(20, 20, 20);
    }
    g = finishPrimitive(raw, node.kind, !!(node.params && node.params.mesh && node.params.mesh.smooth));
    // built at its real size: bring it back to the node's own units (the matrix stretches it out again)
    if (def.sized && !isUnit(s)) g = finalize(g.applyMatrix4(new THREE.Matrix4().makeScale(1 / s[0], 1 / s[1], 1 / s[2])));
  }
  cache.set(key, g);
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    const old = cache.get(oldest);
    cache.delete(oldest);
    disposeGeometry(old);
  }
  return g;
}

function disposeGeometry(g) {
  if (g.userData.edges) g.userData.edges.dispose();
  g.dispose();
}

/** Points whose transformed bounds equal the transformed geometry's bounds (convex hull vertices). */
export function hullPoints(g) {
  if (g.userData.hull) return g.userData.hull;
  const pos = g.attributes.position;
  let pts;
  if (pos.count <= 400) {
    pts = new Float32Array(pos.array.subarray(0, pos.count * 3));
  } else {
    try {
      const vecs = [];
      const stride = Math.max(1, Math.floor(pos.count / 60000));
      for (let i = 0; i < pos.count; i += stride) vecs.push(new THREE.Vector3().fromBufferAttribute(pos, i));
      const hull = new ConvexHull().setFromPoints(vecs);
      const seen = new Set();
      const out = [];
      for (const face of hull.faces) {
        let e = face.edge;
        do {
          const p = e.head().point;
          if (!seen.has(p)) { seen.add(p); out.push(p.x, p.y, p.z); }
          e = e.next;
        } while (e !== face.edge);
      }
      // sub-sampled inputs: add the true extreme vertices in 26 directions so bounds stay tight
      // (bounding-box corners would inflate the bounds of rotated shapes)
      if (stride > 1) {
        const dirs = [];
        for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) dirs.push([x, y, z]);
        const best = new Float64Array(dirs.length).fill(-Infinity), bi = new Int32Array(dirs.length);
        const a = pos.array, s = pos.isInterleavedBufferAttribute ? null : pos.itemSize;
        for (let i = 0; i < pos.count; i++) {
          const px = s ? a[i * s] : pos.getX(i), py = s ? a[i * s + 1] : pos.getY(i), pz = s ? a[i * s + 2] : pos.getZ(i);
          for (let d = 0; d < dirs.length; d++) {
            const v = dirs[d][0] * px + dirs[d][1] * py + dirs[d][2] * pz;
            if (v > best[d]) { best[d] = v; bi[d] = i; }
          }
        }
        for (const i of new Set(bi)) out.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      }
      pts = new Float32Array(out.length >= 12 ? out : pos.array.subarray(0, pos.count * 3));
    } catch {
      pts = new Float32Array(pos.array.subarray(0, pos.count * 3));
    }
  }
  g.userData.hull = pts;
  return pts;
}

const _v = new THREE.Vector3();
/** Expand `box` by geometry `g` transformed with `matrix`. */
export function expandBox(box, g, matrix) {
  const pts = hullPoints(g);
  for (let i = 0; i < pts.length; i += 3) {
    _v.set(pts[i], pts[i + 1], pts[i + 2]).applyMatrix4(matrix);
    box.expandByPoint(_v);
  }
  return box;
}

export function getEdges(g) {
  if (g.userData.edges !== undefined) return g.userData.edges;
  g.userData.edges = triCount(g) > 250000 ? null : new THREE.EdgesGeometry(g, 28);
  return g.userData.edges;
}

/** Signed volume (mm^3) and surface area (mm^2) of a geometry under a matrix. */
export function measure(g, matrix) {
  const pos = g.attributes.position;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  let volume = 0, area = 0;
  const idx = g.index;
  const n = idx ? idx.count : pos.count;
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(matrix);
    b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(matrix);
    c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(matrix);
    volume += a.dot(ab.crossVectors(b, c)) / 6;
    area += ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() / 2;
  }
  return { volume: Math.abs(volume), area, triangles: n / 3 };
}

/** World-space, export-ready copy of a node's geometry (winding fixed for mirrored transforms). */
export function bakedWorldGeometry(node, colorize = true) {
  let g = getGeometry(node).clone();
  if (g.index) g = g.toNonIndexed();
  g.boundsTree = undefined;
  const m = mat4(node.matrix);
  g.applyMatrix4(m);
  if (m.determinant() < 0) flipWinding(g);
  if (colorize && !(ownColors(node) && g.attributes.color)) paint(g, node.color);
  return g;
}

export function clearGeometryCache() {
  for (const g of cache.values()) disposeGeometry(g);
  cache.clear();
}
