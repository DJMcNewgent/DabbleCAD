// Tools for getting a design ready to make: lay a face flat, split a big part into pieces
// that plug together, bend / twist / taper, wrap a flat shape round a cylinder, run a bar
// along a drawn outline, and pack the parts onto the printer bed.
// Everything here is plain geometry on welded meshes M = { v, t, c, g } (see meshops.js).
import * as THREE from 'three';
import { kernel, toSolid } from './solid.js';
import { bakedWorldGeometry } from './geometry.js';
import { soupToMesh, meshToSolid, solidToMesh, meshBounds, splitLongEdges, signedVolume, flipNormals } from './meshops.js';
import { pathFromPolys, mul } from '../laser/model.js';
import { nestShapes } from '../laser/nest.js';

const free = (list) => { for (const s of list) { try { s.delete(); } catch { /* already freed */ } } };
const AX = { x: 0, y: 1, z: 2 };

// ------------------------------------------------------------------ lay flat
/** The rotation that turns `normal` to point straight down along `down` (both world vectors). */
export function layFlatRotation(normal, down = new THREE.Vector3(0, 0, -1)) {
  const n = normal.clone().normalize(), d = down.clone().normalize();
  const q = new THREE.Quaternion();
  if (n.dot(d) < -0.999999) {
    // pointing straight up: turn it over about any line across the plane
    const side = Math.abs(d.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    q.setFromAxisAngle(side.cross(d).normalize(), Math.PI);
  } else q.setFromUnitVectors(n, d);
  return new THREE.Matrix4().makeRotationFromQuaternion(q);
}

// ------------------------------------------------------------------ split with pegs
function cylinderAlong(api, k, axis, radius, length, segments = 40) {
  let c = k(api.Manifold.cylinder(length, radius, radius, segments, true));
  if (axis === 0) c = k(c.rotate(0, 90, 0));
  else if (axis === 1) c = k(c.rotate(90, 0, 0));
  return c;
}

/** The least material left under the bottom of a peg hole (mm). */
export const PEG_FLOOR = 0.8;

/** Spread-out places on the cut where a peg of the given size is surrounded by material on both sides. */
function pegPlaces(api, solid, axis, pos, bb, { radius, below, above, count, margin }) {
  const u = (axis + 1) % 3, v = (axis + 2) % 3;
  const need = radius + margin;
  const lo = [bb.min[u] + need, bb.min[v] + need], hi = [bb.max[u] - need, bb.max[v] - need];
  if (hi[0] < lo[0] || hi[1] < lo[1]) return [];
  const steps = 9, ok = [];
  for (let i = 0; i < steps; i++) for (let j = 0; j < steps; j++) {
    const p = [0, 0, 0];
    p[axis] = pos;
    p[u] = steps === 1 || hi[0] === lo[0] ? (lo[0] + hi[0]) / 2 : lo[0] + ((hi[0] - lo[0]) * i) / (steps - 1);
    p[v] = hi[1] === lo[1] ? (lo[1] + hi[1]) / 2 : lo[1] + ((hi[1] - lo[1]) * j) / (steps - 1);
    const made = [];
    const k = (x) => { made.push(x); return x; };
    try {
      // solid all the way from the bottom of one hole to the bottom of the other, and a little beyond
      const mid = [...p];
      mid[axis] += (above - below) / 2;
      const probe = k(cylinderAlong(api, k, axis, need, below + above).translate(mid[0], mid[1], mid[2]));
      const inside = k(probe.intersect(solid));
      if (inside.volume() >= probe.volume() * 0.995) ok.push(p);
    } catch { /* this place is no good */ } finally { free(made); }
  }
  if (!ok.length) return [];
  // the middle first, then whichever free place is farthest from those already chosen
  const mid = [0, 1, 2].map((a) => (bb.min[a] + bb.max[a]) / 2);
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const chosen = [];
  if (count === 1) chosen.push(ok.reduce((best, p) => (d2(p, mid) < d2(best, mid) ? p : best)));
  else chosen.push(ok.reduce((best, p) => (d2(p, mid) > d2(best, mid) ? p : best)));
  while (chosen.length < count) {
    let best = null, bestD = (2 * radius + 2 * margin) ** 2; // pegs never crowd each other
    for (const p of ok) {
      const d = Math.min(...chosen.map((c) => d2(p, c)));
      if (d > bestD) { bestD = d; best = p; }
    }
    if (!best) break;
    chosen.push(best);
  }
  return chosen;
}

/**
 * Cut a closed mesh in two across an axis and add pegs so the pieces line up again.
 * style: 'dowel' (holes in both pieces and loose pegs), 'peg' (pegs on the lower piece, holes in
 * the other) or 'none'. Returns { pieces: [below, above], pegs: [mesh], places } (pieces may be
 * missing when the cut misses the shape). Throws when the shape is not a closed solid.
 */
export function splitWithPegs(M, axis = 'z', pos = 0, { style = 'dowel', diameter = 4, length = 8, clearance = 0.2, count = 2, margin = 1.2 } = {}) {
  const api = kernel();
  if (!api) throw new Error('The solid kernel did not load, so this tool is unavailable');
  const a = AX[axis] ?? 2;
  const solid = meshToSolid(M);
  if (!solid) throw new Error('This shape is not a closed solid, so it cannot be split. Try Mesh tools ▸ Make solid first.');
  const made = [solid];
  const k = (x) => { made.push(x); return x; };
  try {
    const n = [0, 0, 0];
    n[a] = 1;
    const parts = solid.splitByPlane(n, pos);
    made.push(...parts);
    let above = parts[0], below = parts[1];
    if (above.isEmpty() || below.isEmpty()) return { pieces: [], pegs: [], places: [] };
    const bbRaw = meshBounds(M);
    const r = diameter / 2;
    const depth = length + 0.5; // a little room at the bottom of each hole
    // a hole needs a floor under it, or it breaks out through the far side of a thin piece
    const reach = depth + PEG_FLOOR;
    const places = style === 'none' || count < 1 ? [] : pegPlaces(api, solid, a, pos, bbRaw, { radius: r, below: style === 'peg' ? 1 : reach, above: reach, count: Math.round(count), margin });
    const pegs = [];
    for (const p of places) {
      const at = (offset) => { const q = [...p]; q[a] += offset; return q; };
      if (style === 'peg') {
        const up = at(depth / 2 - 0.01), hole = k(cylinderAlong(api, k, a, r + clearance, depth + 0.02).translate(up[0], up[1], up[2]));
        above = k(above.subtract(hole));
        const pp = at(length / 2 - 0.05), peg = k(cylinderAlong(api, k, a, r, length + 0.1).translate(pp[0], pp[1], pp[2]));
        below = k(below.add(peg));
      } else {
        const hole = k(cylinderAlong(api, k, a, r + clearance, 2 * depth).translate(p[0], p[1], p[2]));
        above = k(above.subtract(hole));
        below = k(below.subtract(hole));
        pegs.push(solidToMesh(k(api.Manifold.cylinder(2 * length - 0.4, r, r, 40))));
      }
    }
    return { pieces: [solidToMesh(below, !!M.c), solidToMesh(above, !!M.c)], pegs, places };
  } finally { free([...new Set(made)]); }
}

// ------------------------------------------------------------------ bend, twist, taper
const fine = (M, maxLen) => splitLongEdges(M, Math.max(maxLen, 0.05), null, 6, 400000).mesh;

/**
 * Deform a mesh. type: 'twist' (angle in degrees over the length of `axis`), 'taper' (`factor`:
 * the size of the far end, 1 = unchanged) or 'bend' (`angle` in degrees; `axis` x or y is the
 * direction the shape is bent along, positive bends the ends down). Returns a new mesh.
 */
export function deformMesh(M, type, { axis = 'z', angle = 90, factor = 0.5 } = {}) {
  const bb = meshBounds(M);
  const longest = Math.max(bb.size[0], bb.size[1], bb.size[2]);
  if (!(longest > 0)) return M;
  const src = fine(M, longest / 48);
  const v = Float32Array.from(src.v);
  const a = type === 'bend' ? (axis === 'y' ? 1 : 0) : AX[axis] ?? 2;
  if (type === 'bend') {
    const len = bb.size[a], theta = (angle * Math.PI) / 180;
    if (!(len > 0) || Math.abs(theta) < 1e-6) return src;
    let R = len / theta;
    // bending upwards, the top is squeezed: it must not be squeezed past nothing
    if (R < 0 && -R < bb.size[2] * 1.05) R = -bb.size[2] * 1.05;
    const th = len / R, lc = bb.center[a], z0 = bb.min[2];
    for (let i = 0; i < v.length; i += 3) {
      const phi = (th * (v[i + a] - lc)) / len, h = v[i + 2] - z0;
      v[i + a] = lc + (R + h) * Math.sin(phi);
      v[i + 2] = z0 - R + (R + h) * Math.cos(phi);
    }
  } else {
    const u = (a + 1) % 3, w = (a + 2) % 3;
    const len = bb.size[a] || 1, cu = bb.center[u], cw = bb.center[w], lo = bb.min[a];
    const theta = (angle * Math.PI) / 180;
    for (let i = 0; i < v.length; i += 3) {
      const t = (v[i + a] - lo) / len, pu = v[i + u] - cu, pw = v[i + w] - cw;
      if (type === 'twist') {
        const c = Math.cos(theta * t), s = Math.sin(theta * t);
        v[i + u] = cu + pu * c - pw * s;
        v[i + w] = cw + pu * s + pw * c;
      } else {
        const f = 1 + (Math.max(0.01, factor) - 1) * t;
        v[i + u] = cu + pu * f;
        v[i + w] = cw + pw * f;
      }
    }
  }
  const out = { v, t: Uint32Array.from(src.t), c: src.c ? Float32Array.from(src.c) : null, g: src.g ? Int32Array.from(src.g) : null };
  // keep it standing where it stood
  const nb = meshBounds(out), dz = bb.min[2] - nb.min[2];
  if (dz) for (let i = 2; i < v.length; i += 3) v[i] += dz;
  return out;
}

// ------------------------------------------------------------------ wrap round a cylinder
/** The most of a circle a wrapped shape may cover. */
export const WRAP_LIMIT = 2 * Math.PI;

/**
 * Wrap a shape lying flat (the way text is added) round an upright cylinder of the given radius,
 * centred on the origin: left-to-right runs round the cylinder, front-to-back becomes height and
 * the thickness stands out from the surface. `sink` pushes it into the surface. The middle of
 * the shape faces the front (-Y), turned by `turn` degrees. Returns a mesh whose lowest point is z = 0.
 */
export function wrapMesh(M, { radius = 20, sink = 0.4, turn = 0 } = {}) {
  const bb = meshBounds(M);
  if (!(radius > 0)) throw new Error('The diameter must be more than zero');
  if (bb.size[0] > WRAP_LIMIT * radius) throw new Error(`The shape is ${bb.size[0].toFixed(1)} mm long, more than once round a ${(2 * radius).toFixed(1)} mm cylinder (${(WRAP_LIMIT * radius).toFixed(1)} mm). Make it shorter or the diameter bigger.`);
  const src = fine(M, Math.max((2 * Math.PI * radius) / 96, bb.size[0] / 400));
  const v = Float32Array.from(src.v);
  const cx = bb.center[0], y0 = bb.min[1], z0 = bb.min[2], t0 = (turn * Math.PI) / 180;
  for (let i = 0; i < v.length; i += 3) {
    const ang = (v[i] - cx) / radius + t0, r = radius - sink + (v[i + 2] - z0), up = v[i + 1] - y0;
    v[i] = r * Math.sin(ang);
    v[i + 1] = -r * Math.cos(ang);
    v[i + 2] = up;
  }
  return { v, t: Uint32Array.from(src.t), c: src.c ? Float32Array.from(src.c) : null, g: src.g ? Int32Array.from(src.g) : null };
}

// ------------------------------------------------------------------ sweep along a path
function smoothPath(pts, closed, rounds) {
  let cur = pts;
  for (let r = 0; r < rounds; r++) {
    const next = [], n = cur.length;
    if (!closed) next.push(cur[0]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = cur[i], b = cur[(i + 1) % n];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    if (!closed) next.push(cur[n - 1]);
    cur = next;
  }
  return cur;
}

/** The outline of the bar, counter-clockwise, as [across, up] with its foot on up = 0. */
function barProfile(profile, width, height, inset = 0) {
  const w = width / 2 - inset, hh = height / 2 - inset, mid = height / 2;
  if (profile === 'round') {
    const out = [], n = 32;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push([w * Math.cos(a), mid + hh * Math.sin(a)]); }
    return out;
  }
  // corners doubled up by a hair would only add slivers: four plain corners
  return [[-w, mid - hh], [w, mid - hh], [w, mid + hh], [-w, mid + hh]];
}

/**
 * Run a bar along a flat path. path: [[x, y], ...] on the plane z = 0. profile: 'round', 'square'
 * or 'flat' (width x height). wall > 0 makes a tube. smooth rounds the path's corners.
 * Returns a closed mesh sitting on z = 0, or throws when the path is too short.
 */
export function sweepPath(path, { profile = 'round', width = 4, height = 4, wall = 0, closed = false, smooth = 0 } = {}) {
  // drop repeated points, which have no direction
  let pts = path.filter((p, i) => i === 0 || Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) > 1e-6);
  if (closed && pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-6) pts = pts.slice(0, -1);
  if (pts.length < (closed ? 3 : 2)) throw new Error('The path needs at least two points');
  if (smooth > 0 && pts.length > 2) pts = smoothPath(pts, closed, Math.min(4, Math.round(smooth)));
  if (profile !== 'flat') height = width;
  const hollow = wall > 0 && wall * 2 < Math.min(width, height) - 0.05;
  const loops = [barProfile(profile, width, height)];
  if (hollow) loops.push(barProfile(profile, width, height, wall));
  const n = pts.length, m = loops[0].length;
  // at each point: the direction to step sideways, stretched at corners so the bar keeps its width
  const sides = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], next = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], here = pts[i];
    const d0 = [here[0] - prev[0], here[1] - prev[1]], d1 = [next[0] - here[0], next[1] - here[1]];
    const l0 = Math.hypot(d0[0], d0[1]), l1 = Math.hypot(d1[0], d1[1]);
    const a = l0 > 1e-9 ? [d0[0] / l0, d0[1] / l0] : null, b = l1 > 1e-9 ? [d1[0] / l1, d1[1] / l1] : null;
    const t = a && b ? [a[0] + b[0], a[1] + b[1]] : a || b;
    const tl = Math.hypot(t[0], t[1]) || 1;
    const tx = t[0] / tl, ty = t[1] / tl;
    const cos = a && b ? Math.max(0.34, tx * a[0] + ty * a[1]) : 1; // a mitre, but never a spike
    sides.push([ty / cos, -tx / cos]); // to the right of the direction of travel
  }
  const tri = [];
  const point = (i, q) => [pts[i][0] + sides[i][0] * q[0], pts[i][1] + sides[i][1] * q[0], q[1]];
  const quad = (a, b, c, d) => { tri.push(...a, ...b, ...c, ...a, ...c, ...d); };
  const spans = closed ? n : n - 1;
  loops.forEach((loop, li) => {
    for (let i = 0; i < spans; i++) {
      const j = (i + 1) % n;
      for (let q = 0; q < m; q++) {
        const r = (q + 1) % m;
        const a = point(i, loop[q]), b = point(i, loop[r]), c = point(j, loop[r]), d = point(j, loop[q]);
        if (li === 0) quad(a, d, c, b); else quad(a, b, c, d); // the inside of a tube faces inwards
      }
    }
  });
  if (!closed) {
    for (const [i, flip] of [[0, false], [n - 1, true]]) {
      for (let q = 0; q < m; q++) {
        const r = (q + 1) % m;
        if (hollow) {
          const a = point(i, loops[0][q]), b = point(i, loops[0][r]), c = point(i, loops[1][r]), d = point(i, loops[1][q]);
          if (flip) quad(a, d, c, b); else quad(a, b, c, d);
        } else if (q > 0 && q < m - 1) {
          const a = point(i, loops[0][0]), b = point(i, loops[0][q]), c = point(i, loops[0][r]);
          if (flip) tri.push(...a, ...c, ...b); else tri.push(...a, ...b, ...c);
        }
      }
    }
  }
  let M = soupToMesh(new Float32Array(tri));
  if (signedVolume(M) < 0) M = flipNormals(M);
  return M;
}

// ------------------------------------------------------------------ pack on the printer bed
/** The outline a node covers on the bed, seen from above: closed loops of [x, y] in world millimetres. */
export function footprint(node) {
  const geo = bakedWorldGeometry(node, false);
  const made = [];
  try {
    const solid = toSolid(geo);
    if (solid) {
      made.push(solid);
      const cs = solid.project();
      made.push(cs);
      const simple = cs.simplify ? cs.simplify(0.05) : cs;
      if (simple !== cs) made.push(simple);
      const loops = simple.toPolygons().map((loop) => Array.from(loop, (p) => [p[0], p[1]])).filter((loop) => loop.length > 2);
      if (loops.length) return loops;
    }
  } catch { /* fall through to the box */ } finally { free(made); geo.dispose(); }
  const box = new THREE.Box3().setFromBufferAttribute(bakedWorldGeometry(node, false).attributes.position);
  return [[[box.min.x, box.min.y], [box.max.x, box.min.y], [box.max.x, box.max.y], [box.min.x, box.max.y]]];
}

// ------------------------------------------------------------------ silhouette
/**
 * The outline of shapes seen from straight above the workplane, as sketch outlines
 * ([{ outer, holes }], workplane millimetres). `planeInv` takes world points onto the workplane.
 * `grow` widens the outline all round; `fill` closes the openings inside it. Null: no solid kernel.
 */
export function silhouette(nodes, planeInv, { grow = 0, fill = true } = {}) {
  const api = kernel();
  if (!api) return null;
  const made = [];
  const keep = (x) => { made.push(x); return x; };
  try {
    const parts = [];
    for (const node of nodes) {
      const geo = bakedWorldGeometry(node, false);
      geo.applyMatrix4(planeInv);
      const solid = toSolid(geo);
      if (solid) { keep(solid); parts.push(keep(solid.project())); } else {
        // not a closed solid: every triangle that can be seen from above casts its own shadow
        const pos = geo.attributes.position, tris = [];
        for (let i = 0; i + 2 < pos.count; i += 3) {
          const a = [pos.getX(i), pos.getY(i)], b = [pos.getX(i + 1), pos.getY(i + 1)], c = [pos.getX(i + 2), pos.getY(i + 2)];
          const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
          if (Math.abs(area) > 1e-9) tris.push(area > 0 ? [a, b, c] : [a, c, b]);
        }
        if (tris.length) parts.push(keep(new api.CrossSection(tris, 'NonZero')));
      }
      geo.dispose();
    }
    if (!parts.length) return [];
    let cs = parts.length > 1 ? keep(api.CrossSection.union(parts)) : parts[0];
    if (Math.abs(grow) > 1e-6) cs = keep(cs.offset(grow, 'Round'));
    cs = keep(cs.simplify(0.02));
    const loops = cs.toPolygons().map((loop) => Array.from(loop, (p) => [p[0], p[1]])).filter((loop) => loop.length > 2);
    const area = (l) => { let s = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
    const inside = (p, l) => {
      let hit = false;
      for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
        if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < ((l[j][0] - l[i][0]) * (p[1] - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]) hit = !hit;
      }
      return hit;
    };
    let outers = loops.filter((l) => area(l) > 0).map((outer) => ({ outer, holes: [] }));
    if (fill) {
      // with the openings closed, an island inside one is covered by the plate around it
      outers = outers.filter((o) => !outers.some((q) => q !== o && inside(o.outer[0], q.outer)));
    } else {
      for (const hole of loops.filter((l) => area(l) < 0)) {
        // the smallest outline that holds an opening is the one it is cut out of
        const owner = outers.filter((o) => inside(hole[0], o.outer)).sort((p, q) => area(p.outer) - area(q.outer))[0];
        if (owner) owner.holes.push(hole);
      }
    }
    return outers;
  } finally { free([...new Set(made)]); }
}

/**
 * Pack outlines onto a bed centred on the origin. items: [{ id, loops }]. Returns
 * { placed: [{ id, matrix }], missed: [id] } where matrix is the 4x4 (column-major array) that
 * moves the part from where it is now to its place on the bed; parts are only slid and turned in
 * quarter turns, never flipped.
 */
export function arrangeOnBed(items, { width = 200, length = 200, gap = 4, margin = 4, rotate = true } = {}) {
  // the packer's sheet has its origin at the back left with y running towards the front
  const F1 = [1, 0, 0, -1, 0, 0], F2 = [1, 0, 0, -1, -width / 2, length / 2];
  const shapes = items.map((it) => {
    const s = pathFromPolys(0, it.loops.map((loop) => ({ closed: true, pts: loop.map(([x, y]) => [x, -y]) })));
    s.partId = it.id;
    return s;
  });
  const res = nestShapes(shapes, { width, height: length, gap, margin, rotate });
  const placed = res.placed.map(({ shape, m }) => {
    const t = mul(F2, mul(m, F1));
    return { id: shape.partId, matrix: [t[0], t[1], 0, 0, t[2], t[3], 0, 0, 0, 0, 1, 0, t[4], t[5], 0, 1] };
  });
  return { placed, missed: res.missed.map((s) => s.partId) };
}

