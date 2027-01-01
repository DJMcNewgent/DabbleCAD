// Shape library: parametric builders (Z-up, nominal 20 mm) and the shape-panel catalog.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { textShapes } from './fonts.js';
import { bevelExtrude, twistExtrude, revolvePolys, axisPolys } from './solid.js';
import { GENERATOR_KINDS, GENERATOR_CATALOG } from './generators.js';
import { makeShape, makeGroup, uid, cloneNode } from './doc.js';
import { fitted } from './printer.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// the most sides a round shape can have. A shape that is round one way (a cylinder, a cone, a tube)
// gains triangles in step with its sides, so it can have many; a ball gains them with the square.
export const MAX_SIDES = 256, MAX_STEPS = 128;

function fromTriangles(pos) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/**
 * Surface of revolution around Z. profile = [[r, z], ...] walked counter-clockwise
 * in the (r, z) half plane (solid on the left). loop closes the profile.
 */
export function revolve(profile, sides, loop = false, phase = 0) {
  const pos = [];
  const n = profile.length;
  const segs = loop ? n : n - 1;
  const eps = 1e-7;
  for (let s = 0; s < segs; s++) {
    const [r0, z0] = profile[s];
    const [r1, z1] = profile[(s + 1) % n];
    if (r0 < eps && r1 < eps) continue;
    for (let i = 0; i < sides; i++) {
      const a0 = phase + (i / sides) * TAU, a1 = phase + ((i + 1) / sides) * TAU;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      if (r0 > eps) pos.push(r0 * c0, r0 * s0, z0, r0 * c1, r0 * s1, z0, r1 * c1, r1 * s1, z1);
      if (r1 > eps) pos.push(r0 * c0, r0 * s0, z0, r1 * c1, r1 * s1, z1, r1 * c0, r1 * s0, z1);
    }
  }
  return fromTriangles(pos);
}

// quarter-round corner points from angle a0 to a1 around (cr, cz)
function arc(cr, cz, rad, a0, a1, steps) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    out.push([cr + rad * Math.cos(a), cz + rad * Math.sin(a)]);
  }
  return out;
}

const AXIS = Infinity; // profile inset meaning 'on the axis'

/**
 * Revolve a profile of [inset, z] points around Z, where inset is the distance in from an
 * outer wall with radii rx (along X) and ry (along Y). A bevel drawn as an inset stays the
 * same size in millimetres however wide or narrow the shape is.
 */
function revolveInset(profile, rx, ry, sides, phase = 0) {
  const pos = [];
  const at = (d, a, z) => (d === AXIS ? [0, 0, z] : [(rx - d) * Math.cos(a), (ry - d) * Math.sin(a), z]);
  for (let s = 0; s < profile.length - 1; s++) {
    const [d0, z0] = profile[s], [d1, z1] = profile[s + 1];
    if (d0 === AXIS && d1 === AXIS) continue;
    for (let i = 0; i < sides; i++) {
      const a0 = phase + (i / sides) * TAU, a1 = phase + ((i + 1) / sides) * TAU;
      const p00 = at(d0, a0, z0), p01 = at(d0, a1, z0), p10 = at(d1, a0, z1), p11 = at(d1, a1, z1);
      if (d0 !== AXIS) pos.push(...p00, ...p01, ...p11);
      if (d1 !== AXIS) pos.push(...p00, ...p11, ...p10);
    }
  }
  return fromTriangles(pos);
}

/** A flat-topped column of height h with a rounded bevel b (mm) top and bottom, as insets. */
function bevelInsets(rmin, h, bevel, segs) {
  const b = clamp(bevel, 0, Math.min(rmin, h / 2) - 0.01);
  if (b <= 0.001) return [[AXIS, 0], [0, 0], [0, h], [AXIS, h]];
  const flip = (pts) => pts.map(([x, z]) => [Math.max(0, -x), z]);
  return [[AXIS, 0], ...flip(arc(-b, b, b, -Math.PI / 2, 0, segs)), ...flip(arc(-b, h - b, b, 0, Math.PI / 2, segs)), [AXIS, h]];
}

/** Column shapes (cylinder, polygon, prism) at size s = [x, y, z] scale of the 20 mm original. */
function column(p, s, sides, phase) {
  const rx = 10 * s[0], ry = 10 * s[1], h = 20 * s[2];
  return revolveInset(bevelInsets(Math.min(rx, ry), h, p.bevel, Math.round(p.segments)), rx, ry, sides, phase);
}

/**
 * A tube at size s = [x, y, z] scale of the 20 mm original, with its wall and bevel in
 * millimetres. `round` ({ r, bevel, edges, segs }) rounds the top and/or bottom edges more.
 */
function tube(p, s, round = null) {
  const rx = 10 * s[0], ry = 10 * s[1], h = 20 * s[2];
  const w = clamp(Number(p.wall) || 0, 0.1, Math.max(0.1, Math.min(rx, ry) - 0.05));
  const max = Math.max(0, Math.min(w, h) / 2 - 0.01);
  const own = { c: clamp(Number(p.bevel) || 0, 0, max), n: Math.max(1, Math.round(Number(p.segments) || 4)) };
  let top = own, bottom = own;
  if (round) {
    const extra = { c: clamp(round.r, 0, max), n: round.bevel ? 1 : Math.max(1, Math.round(round.segs)) };
    if (round.edges !== 'bottom' && extra.c > top.c) top = extra;
    if ((round.edges === 'all' || round.edges === 'bottom' || round.edges === 'topbottom') && extra.c > bottom.c) bottom = extra;
  }
  // corners as [inset from the outer wall, z], walked outer bottom, outer top, inner top, inner bottom
  const prof = [];
  const corner = ({ c, n }, at) => {
    if (c <= 0.001) { prof.push(at(0, 0, 0)); return; }
    for (let i = 0; i <= n; i++) { const u = (i / n) * (Math.PI / 2); prof.push(at(c, c * Math.sin(u), c * Math.cos(u))); }
  };
  corner(bottom, (c, sn, cs) => [c - sn, c - cs]);
  corner(top, (c, sn, cs) => [c - cs, h - c + sn]);
  corner(top, (c, sn, cs) => [w - c + sn, h - c + cs]);
  corner(bottom, (c, sn, cs) => [w - c + cs, c - sn]);
  prof.push(prof[0]);
  return revolveInset(prof, rx, ry, Math.round(clamp(Number(p.sides) || 48, 3, MAX_SIDES)));
}

function cylinderProfile(r, h, bevel, segs) {
  const b = clamp(bevel, 0, Math.min(r, h / 2) - 0.01);
  if (b <= 0.001) return [[0, 0], [r, 0], [r, h], [0, h]];
  return [[0, 0], ...arc(r - b, b, b, -Math.PI / 2, 0, segs), ...arc(r - b, h - b, b, 0, Math.PI / 2, segs), [0, h]];
}

function shapeFromPoints(points, holes = []) {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p[0], p[1])));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
  return shape;
}

export function extrude(shapes, depth, { bevel = 0, bevelSegments = 2, curveSegments = 10 } = {}) {
  const b = clamp(bevel, 0, depth / 2 - 0.01);
  return new THREE.ExtrudeGeometry(shapes, {
    depth: b > 0 ? depth - 2 * b : depth, steps: 1, curveSegments,
    bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: Math.max(1, Math.round(bevelSegments)),
  });
}

/**
 * A circle (radii rx, ry) whose top is a roof that climbs at 45 degrees to a point, or to a short
 * flat that a printer bridges. The roof points along +Y, turned by `turn` degrees. Counter-clockwise.
 */
export function teardropOutline(rx, ry, turn = 0, flat = false, sides = 48) {
  const tip = Math.PI / 2 + (turn * Math.PI) / 180, n = Math.max(12, sides), pts = [];
  // the round part: from 45 degrees past the top, the long way round, to 45 degrees before it
  const from = tip + Math.PI / 4, span = (Math.PI * 3) / 2, steps = Math.max(9, Math.round((n * 3) / 4));
  for (let i = 0; i <= steps; i++) { const a = from + (span * i) / steps; pts.push([Math.cos(a), Math.sin(a)]); }
  const c = Math.cos(tip), sn = Math.sin(tip), k = Math.SQRT2 - 1;
  // along the roof direction (c, sn) and across it (-sn, c)
  if (flat) pts.push([c + sn * k, sn - c * k], [c - sn * k, sn + c * k]);
  else pts.push([c * Math.SQRT2, sn * Math.SQRT2]);
  return pts.map(([x, y]) => [x * rx, y * ry]);
}

/**
 * Where the middle of a teardrop's round part sits, measured from the middle of the whole outline,
 * in the shape's own units (a shape is 20 units across). A shape is centred on its outline, so a
 * teardrop that takes a round hole's place moves by this much to keep the round part where it was.
 */
export function teardropShift(turn = 0, flat = false, sides = 48) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of teardropOutline(10, 10, turn, flat, sides)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

// Extrude a profile drawn in the X-Z plane along Y (centred), e.g. roofs and wedges.
function extrudeXZ(points, length, holes = []) {
  const g = extrude([shapeFromPoints(points, holes)], length);
  g.rotateX(Math.PI / 2);
  return g;
}

function circlePts(r, n, cx = 0, cy = 0, a0 = 0, a1 = TAU) {
  const pts = [];
  const full = Math.abs(a1 - a0 - TAU) < 1e-9;
  const count = full ? n : n + 1;
  for (let i = 0; i < count; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

function roundedRectPts(w, h, r, n = 6) {
  const hw = w / 2, hh = h / 2;
  r = clamp(r, 0, Math.min(hw, hh));
  if (r < 0.001) return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return [
    ...circlePts(r, n, hw - r, -hh + r, -Math.PI / 2, 0),
    ...circlePts(r, n, hw - r, hh - r, 0, Math.PI / 2),
    ...circlePts(r, n, -hw + r, hh - r, Math.PI / 2, Math.PI),
    ...circlePts(r, n, -hw + r, -hh + r, Math.PI, Math.PI * 1.5),
  ];
}

// Tube swept along a polyline whose tangent is never vertical-only (used by the spring).
function sweep(path, radius, radial) {
  const pos = [];
  const rings = [];
  const Z = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < path.length; i++) {
    const prev = path[Math.max(0, i - 1)], next = path[Math.min(path.length - 1, i + 1)];
    const T = next.clone().sub(prev).normalize();
    const U = new THREE.Vector3().crossVectors(T, Z).normalize();
    const V = new THREE.Vector3().crossVectors(T, U);
    const ring = [];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * TAU;
      ring.push(path[i].clone().addScaledVector(U, Math.cos(a) * radius).addScaledVector(V, Math.sin(a) * radius));
    }
    rings.push(ring);
  }
  const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const k = (j + 1) % radial;
      tri(rings[i][j], rings[i][k], rings[i + 1][k]);
      tri(rings[i][j], rings[i + 1][k], rings[i + 1][j]);
    }
  }
  const last = rings.length - 1;
  for (let j = 0; j < radial; j++) {
    const k = (j + 1) % radial;
    tri(path[0], rings[0][k], rings[0][j]);
    tri(path[last], rings[last][j], rings[last][k]);
  }
  return fromTriangles(pos);
}

function gearPts(teeth, outer, root) {
  const pts = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * TAU, step = TAU / teeth;
    for (const [f, r] of [[0, root], [0.22, root], [0.32, outer], [0.58, outer], [0.68, root]]) {
      pts.push([r * Math.cos(a + f * step), r * Math.sin(a + f * step)]);
    }
  }
  return pts;
}

function starPts(points, outer, innerRatio) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : outer * innerRatio;
    const a = Math.PI / 2 + (i / (points * 2)) * TAU;
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return pts;
}

function heartPts() {
  const pts = [];
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * TAU;
    pts.push([10 * Math.sin(t) ** 3, (10 / 16) * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
  }
  return pts;
}

function moonPts() {
  const a = (50 * Math.PI) / 180;
  const px = 10 * Math.cos(a), py = 10 * Math.sin(a), c = 4;
  const r2 = Math.hypot(px - c, py), b = Math.atan2(py, px - c);
  return [...circlePts(10, 40, 0, 0, a, TAU - a), ...circlePts(r2, 30, c, 0, TAU - b, b)];
}

function stairsPts(steps) {
  const pts = [[-10, 0], [10, 0], [10, 20]];
  const run = 20 / steps, rise = 20 / steps;
  for (let i = 1; i <= steps; i++) {
    pts.push([10 - i * run, 20 - (i - 1) * rise]);
    if (i < steps) pts.push([10 - i * run, 20 - i * rise]);
  }
  return pts;
}

function squigglePts() {
  const top = [], bottom = [];
  for (let i = 0; i <= 40; i++) {
    const x = -12 + (24 * i) / 40, y = 5 * Math.sin(x / 2.6);
    top.push([x, y + 2.2]);
    bottom.push([x, y - 2.2]);
  }
  return [...bottom, ...top.reverse()];
}

const R = (key, label, min, max, step, def) => ({ key, label, type: 'range', min, max, step, def });
// bevel smoothness: up to 120 steps, or 'auto' to pick from the bevel size
const SEGS = (def) => ({ ...R('segments', 'Segments', 1, 120, 1, def), auto: 'bevel' });

// ------------------------------------------------------------------ builders
export const KINDS = {
  box: {
    name: 'Box',
    // sized: built at its real size, so the radius stays in millimetres when it is resized
    sized: true,
    params: [R('radius', 'Radius', 0, 50, 0.1, 0), { ...R('steps', 'Steps', 1, 120, 1, 10), auto: 'radius' }],
    build: (p, s = [1, 1, 1]) => {
      const w = 20 * s[0], d = 20 * s[1], h = 20 * s[2];
      const r = clamp(p.radius, 0, Math.min(w, d, h) / 2 - 0.01);
      return r > 0.01 ? new RoundedBoxGeometry(w, d, h, Math.round(clamp(p.steps, 1, 120)), r) : new THREE.BoxGeometry(w, d, h);
    },
  },
  cylinder: {
    name: 'Cylinder',
    sized: true,
    params: [R('sides', 'Sides', 3, MAX_SIDES, 1, 48), R('bevel', 'Bevel', 0, 50, 0.1, 0), SEGS(4)],
    build: (p, s = [1, 1, 1]) => column(p, s, Math.round(p.sides), 0),
  },
  teardrop: {
    name: 'Teardrop Hole',
    // a round hole that prints lying on its side: the top is a 45 degree roof instead of an arch that sags.
    // Its length runs along the shape's own Z, like a cylinder; the roof points along its own Y, turned by 'turn'.
    sized: true,
    params: [{ key: 'top', label: 'Top', type: 'select', options: ['pointed', 'flat'], def: 'pointed' }, R('turn', 'Turn the top (degrees)', -180, 180, 1, 0), R('sides', 'Sides', 12, MAX_SIDES, 1, 48)],
    build: (p, s = [1, 1, 1]) => {
      const like = column({ bevel: 0, segments: 1 }, s, 8, 0);
      like.computeBoundingBox();
      const z0 = like.boundingBox.min.z, h = like.boundingBox.max.z - z0;
      like.dispose();
      const g = extrude([shapeFromPoints(teardropOutline(10 * s[0], 10 * s[1], p.turn, p.top === 'flat', Math.round(p.sides)))], h);
      g.translate(0, 0, z0);
      return g;
    },
  },
  sphere: {
    name: 'Sphere',
    params: [R('steps', 'Steps', 6, MAX_STEPS, 1, 40)],
    build: (p) => revolve(arc(0, 10, 10, -Math.PI / 2, Math.PI / 2, Math.max(3, Math.round(p.steps / 2))).map(([r, z]) => [Math.max(0, r), z]), Math.round(p.steps)),
  },
  cone: {
    name: 'Cone',
    params: [R('top', 'Top Radius', 0, 150, 0.1, 0), R('base', 'Base Radius', 0.1, 150, 0.1, 10), R('sides', 'Sides', 3, MAX_SIDES, 1, 48)],
    build: (p) => revolve([[0, 0], [p.base, 0], [p.top, 20], [0, 20]], Math.round(p.sides)),
  },
  pyramid: {
    name: 'Pyramid',
    params: [R('sides', 'Sides', 3, 24, 1, 4)],
    build: (p) => {
      const n = Math.round(p.sides);
      return revolve([[0, 0], [n === 4 ? 10 * Math.SQRT2 : 10, 0], [0, 20]], n, false, n === 4 ? Math.PI / 4 : Math.PI / 2 - Math.PI / n);
    },
  },
  roof: { name: 'Roof', params: [], build: () => extrudeXZ([[-10, 0], [10, 0], [0, 20]], 20) },
  roundroof: {
    name: 'Round Roof',
    params: [R('sides', 'Sides', 4, MAX_SIDES / 2, 1, 32)],
    build: (p) => extrudeXZ(circlePts(10, Math.round(p.sides), 0, 0, 0, Math.PI), 20),
  },
  wedge: { name: 'Wedge', params: [], build: () => extrudeXZ([[-10, 0], [10, 0], [-10, 20]], 20) },
  halfsphere: {
    name: 'Half Sphere',
    params: [R('steps', 'Steps', 6, MAX_STEPS, 1, 40)],
    build: (p) => revolve([[0, 0], ...arc(0, 0, 10, 0, Math.PI / 2, Math.max(2, Math.round(p.steps / 4))).map(([r, z]) => [Math.max(0, r), z])], Math.round(p.steps)),
  },
  polygon: {
    name: 'Polygon',
    sized: true,
    params: [R('sides', 'Sides', 3, 24, 1, 6), R('bevel', 'Bevel', 0, 50, 0.1, 0), SEGS(3)],
    build: (p, s = [1, 1, 1]) => {
      const n = Math.round(p.sides);
      return column(p, s, n, Math.PI / 2 - Math.PI / n);
    },
  },
  paraboloid: {
    name: 'Paraboloid',
    params: [R('steps', 'Steps', 6, MAX_STEPS, 1, 40)],
    build: (p) => {
      const n = Math.max(4, Math.round(p.steps / 2));
      const prof = [[0, 0]];
      for (let i = 0; i <= n; i++) prof.push([10 * Math.sqrt(Math.max(0, 1 - i / n)), (20 * i) / n]);
      return revolve(prof, Math.round(p.steps));
    },
  },
  torus: {
    name: 'Torus',
    params: [R('radius', 'Radius', 2, 20, 0.1, 7.5), R('tube', 'Tube', 0.5, 10, 0.1, 2.5), R('sides', 'Sides', 3, MAX_SIDES, 1, 48), R('steps', 'Steps', 3, 48, 1, 24)],
    build: (p) => {
      const t = Math.min(p.tube, p.radius - 0.01);
      return revolve(circlePts(t, Math.round(p.steps), p.radius, 0), Math.round(p.sides), true);
    },
  },
  tube: {
    name: 'Tube',
    sized: true,
    // round: the inspector offers Diameter and Height instead of Length, Width and Height
    round: true,
    params: [R('wall', 'Wall Thickness', 0.2, 50, 0.1, 2.5), R('sides', 'Sides', 3, MAX_SIDES, 1, 48), R('bevel', 'Bevel', 0, 25, 0.05, 0), SEGS(4)],
    build: (p, s = [1, 1, 1]) => tube(p, s),
    // Edges > Outside edges: rounded in the profile itself, which is exact and keeps the hole open
    // (upright edges, which only a tube with few sides has, go the general way)
    rounded: (p, s, o) => (o.edges === 'sides' ? null : tube(p, s, o)),
  },
  ring: {
    name: 'Ring',
    params: [R('wall', 'Thickness', 0.3, 5, 0.1, 1.2), R('sides', 'Sides', 3, MAX_SIDES, 1, 64)],
    build: (p) => {
      const t = clamp(p.wall, 0.2, 6), h = 5;
      const prof = [...arc(10 - t / 2, t / 2, t / 2, -Math.PI, 0, 6), ...arc(10 - t / 2, h - t / 2, t / 2, 0, Math.PI, 6)];
      return revolve(prof, Math.round(p.sides), true);
    },
  },
  heart: { name: 'Heart', params: [], build: () => extrude([shapeFromPoints(heartPts())], 10) },
  star: {
    name: 'Star',
    params: [R('points', 'Points', 3, 24, 1, 5), R('inner', 'Inner Radius', 0.1, 0.95, 0.01, 0.5)],
    build: (p) => extrude([shapeFromPoints(starPts(Math.round(p.points), 10, p.inner))], 10),
  },
  icosahedron: { name: 'Icosahedron', params: [], build: () => new THREE.IcosahedronGeometry(10, 0) },
  dodecahedron: { name: 'Dodecahedron', params: [], build: () => new THREE.DodecahedronGeometry(10, 0) },
  octahedron: { name: 'Octahedron', params: [], build: () => new THREE.OctahedronGeometry(10, 0) },
  tetrahedron: {
    name: 'Tetrahedron', params: [],
    build: () => revolve([[0, 0], [11.547, 0], [0, 16.33]], 3, false, Math.PI / 2),
  },
  diamond: {
    name: 'Diamond',
    params: [R('sides', 'Sides', 4, 24, 1, 8)],
    build: (p) => revolve([[0, 0], [10, 13], [6, 18], [0, 18]], Math.round(p.sides)),
  },
  rhombus: {
    // a square block turned 45 degrees: width and length run point to point
    name: 'Diamond Prism',
    sized: true,
    params: [R('bevel', 'Bevel', 0, 50, 0.1, 0), SEGS(3)],
    build: (p, s = [1, 1, 1]) => column(p, s, 4, 0),
  },
  capsule: {
    name: 'Capsule',
    params: [R('steps', 'Steps', 6, MAX_STEPS, 1, 40)],
    build: (p) => {
      const n = Math.max(2, Math.round(p.steps / 4));
      const prof = [...arc(0, 6, 6, -Math.PI / 2, 0, n), ...arc(0, 18, 6, 0, Math.PI / 2, n)].map(([r, z]) => [Math.max(0, r), z]);
      return revolve(prof, Math.round(p.steps));
    },
  },
  egg: {
    name: 'Egg',
    params: [R('steps', 'Steps', 6, MAX_STEPS, 1, 40)],
    build: (p) => {
      const n = Math.max(6, Math.round(p.steps / 2));
      const prof = [];
      for (let i = 0; i <= n; i++) {
        const t = -Math.PI / 2 + (Math.PI * i) / n;
        const z = 12 * Math.sin(t);
        prof.push([Math.max(0, 8.5 * Math.cos(t) * (1 - 0.18 * Math.sin(t))), z]);
      }
      return revolve(prof, Math.round(p.steps));
    },
  },
  bowl: {
    name: 'Bowl',
    params: [R('wall', 'Wall Thickness', 0.4, 6, 0.1, 1.5), R('steps', 'Steps', 8, MAX_STEPS, 1, 48)],
    build: (p) => {
      const t = clamp(p.wall, 0.2, 9), n = Math.max(4, Math.round(p.steps / 4));
      const outer = arc(0, 10, 10, -Math.PI / 2, 0, n).map(([r, z]) => [Math.max(0, r), z]);
      const inner = arc(0, 10, 10 - t, 0, -Math.PI / 2, n).map(([r, z]) => [Math.max(0, r), z]);
      return revolve([...outer, ...inner], Math.round(p.steps), true);
    },
  },
  cup: {
    name: 'Cup',
    params: [R('wall', 'Wall Thickness', 0.4, 6, 0.1, 1.5), R('sides', 'Sides', 3, MAX_SIDES, 1, 48)],
    build: (p) => {
      const t = clamp(p.wall, 0.2, 8);
      return revolve([[0, 0], [8, 0], [10, 20], [10 - t, 20], [8 - t, t], [0, t]], Math.round(p.sides), true);
    },
  },
  hollowbox: {
    name: 'Open Box',
    params: [R('wall', 'Wall Thickness', 0.4, 8, 0.1, 1.6)],
    build: (p) => {
      const t = clamp(p.wall, 0.2, 9), s = 10 * Math.SQRT2;
      const g = revolve([[0, 0], [s, 0], [s, 20], [s - t * Math.SQRT2, 20], [s - t * Math.SQRT2, t], [0, t]], 4, true, Math.PI / 4);
      return g;
    },
  },
  gear: {
    name: 'Gear',
    params: [R('teeth', 'Teeth', 6, 48, 1, 12), R('depth', 'Tooth Depth', 0.5, 4, 0.1, 2), R('bore', 'Bore', 0, 6, 0.1, 2.5)],
    build: (p) => {
      const teeth = Math.round(p.teeth), root = 10 - p.depth;
      // keep the bore inside the root circle's chords, or the hole cuts through the rim
      const bore = Math.min(p.bore, root * Math.cos((0.32 * Math.PI) / teeth) - 0.5);
      const holes = bore > 0.05 ? [circlePts(bore, 32).reverse()] : [];
      return extrude([shapeFromPoints(gearPts(teeth, 10, root), holes)], 6);
    },
  },
  spring: {
    name: 'Spring',
    params: [R('turns', 'Turns', 1, 12, 0.5, 4), R('wire', 'Wire Radius', 0.4, 2.5, 0.1, 1), R('radius', 'Coil Radius', 3, 12, 0.1, 8)],
    build: (p) => {
      const path = [];
      const n = Math.round(p.turns * 28);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * p.turns * TAU;
        path.push(new THREE.Vector3(p.radius * Math.cos(a), p.radius * Math.sin(a), (20 * i) / n));
      }
      return sweep(path, Math.min(p.wire, (20 / p.turns) * 0.45), 12);
    },
  },
  stairs: {
    name: 'Stairs',
    params: [R('steps', 'Steps', 2, 20, 1, 5)],
    build: (p) => extrudeXZ(stairsPts(Math.round(p.steps)), 20),
  },
  arch: {
    name: 'Arch',
    params: [R('opening', 'Opening Radius', 2, 9, 0.1, 6)],
    build: (p) => extrudeXZ([[-10, 0], ...circlePts(p.opening, 24, 0, 0, Math.PI, 0), [10, 0], [10, 14], [-10, 14]], 8),
  },
  profile: {
    name: 'Profile',
    params: [{ key: 'shape', label: 'Profile', type: 'select', options: ['L', 'U', 'T', 'I', 'Z'], def: 'L' }, R('wall', 'Wall Thickness', 0.5, 6, 0.1, 3)],
    build: (p) => {
      const t = clamp(p.wall, 0.2, 9);
      const shapes = {
        L: [[-10, 0], [10, 0], [10, t], [-10 + t, t], [-10 + t, 20], [-10, 20]],
        U: [[-10, 0], [10, 0], [10, 20], [10 - t, 20], [10 - t, t], [-10 + t, t], [-10 + t, 20], [-10, 20]],
        T: [[-t / 2, 0], [t / 2, 0], [t / 2, 20 - t], [10, 20 - t], [10, 20], [-10, 20], [-10, 20 - t], [-t / 2, 20 - t]],
        I: [[-10, 0], [10, 0], [10, t], [t / 2, t], [t / 2, 20 - t], [10, 20 - t], [10, 20], [-10, 20], [-10, 20 - t], [-t / 2, 20 - t], [-t / 2, t], [-10, t]],
        Z: [[-t / 2, 0], [10, 0], [10, t], [t / 2, t], [t / 2, 20], [-10, 20], [-10, 20 - t], [-t / 2, 20 - t]],
      };
      return extrudeXZ(shapes[p.shape] || shapes.L, 20);
    },
  },
  flat: {
    name: 'Flat Shape',
    params: [{
      key: 'shape', label: 'Shape', type: 'select',
      options: ['arrow', 'cross', 'moon', 'bolt', 'drop', 'slot', 'trapezoid', 'parallelogram', 'bubble', 'hexnut', 'washer', 'semicircle', 'quarter'],
      def: 'arrow',
    }],
    build: (p) => {
      let pts, holes = [];
      switch (p.shape) {
        case 'cross': pts = [[-3, -10], [3, -10], [3, -3], [10, -3], [10, 3], [3, 3], [3, 10], [-3, 10], [-3, 3], [-10, 3], [-10, -3], [-3, -3]]; break;
        case 'moon': pts = moonPts(); break;
        case 'bolt': pts = [[3, 10], [-6, -1], [-1, -1], [-4, -10], [6, 2], [1, 2], [5, 10]]; break;
        case 'drop': {
          // Arc around the bottom of the circle between the tangent points seen from the tip.
          const t = Math.acos(7 / 13);
          pts = [...circlePts(7, 36, 0, -3, Math.PI / 2 + t, Math.PI * 2.5 - t), [0, 10]];
          break;
        }
        case 'slot': pts = roundedRectPts(20, 10, 5, 12); break;
        case 'trapezoid': pts = [[-10, -6], [10, -6], [6, 6], [-6, 6]]; break;
        case 'parallelogram': pts = [[-10, -6], [6, -6], [10, 6], [-6, 6]]; break;
        case 'bubble': {
          const rr = roundedRectPts(20, 14, 3, 6).map(([x, y]) => [x, y + 3]);
          pts = [...rr.slice(0, 0), [-4, -4], [-7, -10], [0, -4], ...rr];
          break;
        }
        case 'hexnut': pts = circlePts(10, 6); holes = [circlePts(5, 32).reverse()]; break;
        case 'washer': pts = circlePts(10, 48); holes = [circlePts(5, 32).reverse()]; break;
        case 'semicircle': pts = circlePts(10, 32, 0, 0, 0, Math.PI); break;
        case 'quarter': pts = [[0, 0], ...circlePts(20, 24, 0, 0, 0, Math.PI / 2)]; break;
        default: pts = [[-10, -3], [2, -3], [2, -8], [10, 0], [2, 8], [2, 3], [-10, 3]];
      }
      return extrude([shapeFromPoints(pts, holes)], 5);
    },
  },
  knot: {
    name: 'Torus Knot',
    params: [R('p', 'P', 1, 6, 1, 2), R('q', 'Q', 1, 8, 1, 3), R('tube', 'Tube', 0.5, 3, 0.1, 1.6)],
    build: (p) => {
      // When p and q share a factor the curve is traced several times over itself; reduce
      // them so the same knot is drawn once and the mesh stays watertight.
      const pp = Math.max(1, Math.round(p.p)), qq = Math.max(1, Math.round(p.q));
      const gcd = (a, b) => (b ? gcd(b, a % b) : a);
      const g = gcd(pp, qq);
      return new THREE.TorusKnotGeometry(7, p.tube, 140, 14, pp / g, qq / g);
    },
  },
  text: {
    name: 'Text',
    params: [
      { key: 'text', label: 'Text', type: 'text', def: 'TEXT' },
      { key: 'font', label: 'Font', type: 'font', def: 'Sans Bold' },
      { key: 'align', label: 'Align', type: 'select', options: ['left', 'center', 'right'], def: 'left' },
      R('bevel', 'Bevel', 0, 1.5, 0.05, 0), SEGS(2),
    ],
    build: (p) => {
      const shapes = textShapes(p.text && p.text.length ? p.text : ' ', p.font, 14, p.align);
      if (!shapes.length) return new THREE.BoxGeometry(6, 14, 6);
      if (p.bevel > 0) {
        // three's bevel self-intersects on thin strokes; the solid kernel keeps it printable
        const polys = shapes.map((s) => { const pts = s.extractPoints(6); return { outer: pts.shape.map((v) => [v.x, v.y]), holes: pts.holes.map((hh) => hh.map((v) => [v.x, v.y])) }; });
        const solid = bevelExtrude(polys, 6, p.bevel, p.segments);
        if (solid) return solid;
      }
      return extrude(shapes, 6, { bevel: p.bevel, bevelSegments: p.segments, curveSegments: 6 });
    },
  },
  extrusion: {
    name: 'Scribble',
    // an outline pulled straight up, twisted or tapered on the way, or spun around an axis like a lathe
    params: [
      { ...R('twist', 'Twist (°)', -720, 720, 1, 0), show: (p) => p.mode !== 'revolve' },
      { ...R('taper', 'Top size (%)', 5, 300, 1, 100), show: (p) => p.mode !== 'revolve' },
      { ...R('angle', 'Spin angle (°)', 5, 360, 1, 360), show: (p) => p.mode === 'revolve' },
      { ...R('sides', 'Smoothness', 6, MAX_SIDES, 1, 64), show: (p) => p.mode === 'revolve' },
      { ...R('gap', 'Gap to the axis (mm)', 0, 200, 0.5, 0), show: (p) => p.mode === 'revolve' && ['left', 'right', 'bottom', 'top'].includes(p.axis) },
    ],
    build: (p) => {
      const polys = p.polys || [];
      const depth = p.depth || 10;
      if (!polys.length) return new THREE.BoxGeometry(10, 10, depth);
      if (p.mode === 'revolve') {
        const spun = revolvePolys(axisPolys(polys, p.axis, p.gap), p.angle ?? 360, p.sides ?? 64);
        // an axis that lies flat in the drawing lies flat in the shape too
        if (spun && (p.axis === 'bottom' || p.axis === 'top')) spun.rotateY(Math.PI / 2);
        if (spun) return spun;
      }
      const twist = Number(p.twist) || 0, top = (Number(p.taper) || 100) / 100;
      if (p.mode !== 'revolve' && (twist || Math.abs(top - 1) > 1e-6)) {
        const turned = twistExtrude(polys, depth, twist, top);
        if (turned) return turned;
      }
      return extrude(polys.map((poly) => shapeFromPoints(poly.outer, poly.holes || [])), depth);
    },
  },
  mesh: {
    name: 'Imported Mesh',
    params: [],
    build: (p) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p.mesh.positions, 3));
      if (p.mesh.colors && p.mesh.colors.length === p.mesh.positions.length) g.setAttribute('color', new THREE.BufferAttribute(p.mesh.colors, 3));
      return g;
    },
  },
};

Object.assign(KINDS, GENERATOR_KINDS);

// Settings that are lengths. Most shapes are built at one size and stretched to fit, so the Shape
// panel multiplies these by the stretch and shows millimetres as they are on the workplane.
// 'x', 'y', 'z': runs along that axis of the shape. 'r': across the shape (X and Y). 'a': every way.
const LENGTHS = {
  cone: { top: 'r', base: 'r' }, torus: { radius: 'r', tube: 'a' }, ring: { wall: 'a' }, bowl: { wall: 'a' }, cup: { wall: 'a' },
  hollowbox: { wall: 'a' }, gear: { depth: 'r', bore: 'r' }, spring: { wire: 'a', radius: 'r' }, arch: { opening: 'a' },
  profile: { wall: 'a' }, knot: { tube: 'a' }, text: { bevel: 'a' },
  bolt: { diameter: 'r', pitch: 'z', length: 'z' }, nut: { diameter: 'r', pitch: 'z', height: 'z', clearance: 'r' },
  standoff: { outer: 'r', hole: 'r', height: 'z' }, hinge: { width: 'y', leaf: 'x', thickness: 'z', pin: 'a', clearance: 'a' },
  snapclip: { length: 'x', width: 'y', thickness: 'z', hook: 'z', base: 'x' },
  lidbox: { width: 'x', depth: 'y', height: 'z', wall: 'a', radius: 'r', lip: 'z', clearance: 'r' },
  loft: { bottom: 'r', top: 'r', height: 'z', wall: 'a' }, spurgear: { module: 'r', thickness: 'z', bore: 'r', backlash: 'r' },
  gearrack: { module: 'a', thickness: 'z', base: 'y' }, gridbin: { wall: 'a' },
  knob: { diameter: 'r', height: 'z', shaft: 'r', depth: 'z', clearance: 'r' }, screwhole: { length: 'z', extra: 'r' },
  bracket: { width: 'y', legA: 'x', legB: 'z', thickness: 'a', hole: 'a' },
  ventpanel: { width: 'x', depth: 'y', thickness: 'z', cell: 'r', wall: 'r', border: 'r' },
  pulley: { width: 'z', bore: 'r', clearance: 'r' }, coilspring: { outer: 'r', wire: 'a', length: 'z' },
  enclosure: { width: 'x', depth: 'y', height: 'z', wall: 'a', radius: 'r', clearance: 'r' },
  wallhook: { width: 'y', height: 'z', reach: 'a', thickness: 'a', tip: 'z', hole: 'a' },
  cableclip: { cable: 'a', wall: 'a', width: 'y', tab: 'x', hole: 'r' },
  bentpipe: { diameter: 'a', wall: 'a', radius: 'r', start: 'r', end: 'r' },
};
for (const [kind, keys] of Object.entries(LENGTHS)) {
  for (const def of KINDS[kind].params) if (keys[def.key]) def.mm = keys[def.key];
}

export function defaultParams(kind) {
  const out = {};
  // a clearance starts out moved by how much looser or tighter the user's printer was measured to print
  for (const p of KINDS[kind].params) out[p.key] = p.fit ? fitted(p.def, p.min, p.max) : p.def;
  return out;
}

export function kindName(node) {
  if (node.type === 'group') return node.mode === 'bundle' ? 'Bundle' : node.mode === 'intersect' ? 'Intersect Group' : 'Group';
  if (node.kind === 'flat' || node.kind === 'profile') return KINDS[node.kind].name;
  return KINDS[node.kind] ? KINDS[node.kind].name : 'Shape';
}

// ------------------------------------------------------------------ catalog
const C = (id, kind, name, cat, color, params = {}, extra = {}) => ({ id, kind, name, cat, color, params, ...extra });

const move = (node, x, y, z) => { node.matrix[12] = x; node.matrix[13] = y; node.matrix[14] = z; return node; };
const scaled = (node, sx, sy, sz, x = 0, y = 0, z = 0) => {
  node.matrix = [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, x, y, z, 1];
  return node;
};
const prim = (kind, color, params = {}) => makeShape(kind, { ...defaultParams(kind), ...params }, color);
const holeOf = (node) => { node.hole = true; return node; };

// Starters are ready-made groups built from the same primitives the user has.
const STARTERS = {
  bolt: () => makeGroup([
    scaled(prim('polygon', '#90a4ae', { sides: 6 }), 0.9, 0.9, 0.3),
    scaled(prim('cylinder', '#90a4ae'), 0.45, 0.45, 1.3, 0, 0, 5.5),
  ]),
  dice: () => {
    const pips = [[0, 0, 20], [-5, -10, 15], [5, -10, 5], [10, -5, 15], [10, 0, 10], [10, 5, 5]];
    return makeGroup([
      prim('box', '#ffffff', { radius: 2.5, steps: 6 }),
      ...pips.map(([x, y, z]) => holeOf(scaled(prim('sphere', '#212121', { steps: 16 }), 0.22, 0.22, 0.22, x, y, z - 2.2))),
    ]);
  },
  mug: () => makeGroup([
    scaled(prim('cylinder', '#1e88e5'), 1, 1, 1.1),
    scaled(prim('torus', '#1e88e5', { radius: 6, tube: 1.6 }), 1, 1, 1, 0, 0, 0),
    holeOf(scaled(prim('cylinder', '#1e88e5'), 0.85, 0.85, 1.1, 0, 0, 2)),
  ].map((n, i) => (i === 1 ? Object.assign(n, { matrix: [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 11, 1.6, 11, 1] }) : n))),
  nametag: () => makeGroup([
    scaled(prim('box', '#fdd835', { radius: 1.5, steps: 5 }), 2.6, 1, 0.15),
    holeOf(scaled(prim('cylinder', '#fdd835'), 0.2, 0.2, 0.5, -21, 0, -1)),
    scaled(prim('text', '#212121', { text: 'NAME', align: 'center' }), 0.75, 0.75, 0.4, 3, 0, 2.5),
  ], 'union'),
  house: () => {
    const g = makeGroup([
      scaled(prim('box', '#fb8c00'), 1.5, 1, 0.8),
      scaled(prim('roof', '#6d4c41'), 1.6, 1.1, 0.5, 0, 0, 16),
      holeOf(scaled(prim('box', '#fb8c00'), 0.3, 0.2, 0.5, 0, -10, 0)),
    ]);
    g.multicolor = true;
    return g;
  },
  table: () => makeGroup([
    scaled(prim('box', '#a1887f', { radius: 0.8, steps: 4 }), 2, 1.2, 0.1, 0, 0, 14),
    ...[[-17, -9], [17, -9], [17, 9], [-17, 9]].map(([x, y]) => scaled(prim('cylinder', '#6d4c41'), 0.12, 0.12, 0.7, x, y, 0)),
  ]),
  rocket: () => {
    const g = makeGroup([
      scaled(prim('cylinder', '#eceff1'), 0.6, 0.6, 1.2, 0, 0, 4),
      scaled(prim('paraboloid', '#e53935'), 0.6, 0.6, 0.5, 0, 0, 28),
      ...[0, 1, 2].map((i) => {
        const a = (i / 3) * TAU, c = Math.cos(a), s = Math.sin(a);
        const fin = prim('wedge', '#e53935');
        fin.matrix = [0.35 * c, 0.35 * s, 0, 0, -0.08 * s, 0.08 * c, 0, 0, 0, 0, 0.5, 0, 9 * c, 9 * s, 0, 1];
        return fin;
      }),
    ]);
    g.multicolor = true;
    return g;
  },
  keyring: () => makeGroup([
    scaled(prim('flat', '#00acc1', { shape: 'slot' }), 2, 1.4, 0.6),
    holeOf(scaled(prim('cylinder', '#00acc1'), 0.25, 0.25, 0.5, -14, 0, -2)),
  ]),
  snowman: () => {
    const g = makeGroup([
      scaled(prim('sphere', '#ffffff'), 1, 1, 0.9),
      scaled(prim('sphere', '#ffffff'), 0.72, 0.72, 0.66, 0, 0, 15),
      scaled(prim('sphere', '#ffffff'), 0.5, 0.5, 0.46, 0, 0, 26),
      scaled(prim('cone', '#fb8c00'), 0.1, 0.1, 0.25, 0, 0, 0),
      scaled(prim('cylinder', '#212121'), 0.45, 0.45, 0.25, 0, 0, 34),
    ]);
    // nose: the cone's tip axis points out of the face (-Y)
    g.children[3].matrix = [0.1, 0, 0, 0, 0, 0, 0.1, 0, 0, -0.25, 0, 0, 0, -4.5, 31, 1];
    g.multicolor = true;
    return g;
  },
};

export function buildStarter(id) {
  const g = STARTERS[id]();
  g.id = uid();
  return g;
}

export const CATEGORIES = [
  { id: 'basic', name: 'Basic Shapes' },
  { id: 'more', name: 'More Shapes' },
  { id: 'flat', name: 'Symbols & Flat Shapes' },
  { id: 'structural', name: 'Structural & Hardware' },
  { id: 'generators', name: 'Generators (real sizes)' },
  { id: 'text', name: 'Text & Numbers' },
  { id: 'starters', name: 'Design Starters' },
  { id: 'mine', name: 'Your Creations' },
  { id: 'all', name: 'All Shapes' },
];

export const CATALOG = [
  C('box', 'box', 'Box', 'basic', '#3fa7a3'),
  C('boxshell', 'boxshell', 'Box Shell', 'basic', '#26a69a', {}, { size: [20, 20, 10] }),
  C('cylinder', 'cylinder', 'Cylinder', 'basic', '#e07a5f'),
  C('box-hole', 'box', 'Box Hole', 'basic', '#b0bec5', {}, { hole: true }),
  C('cylinder-hole', 'cylinder', 'Cylinder Hole', 'basic', '#b0bec5', {}, { hole: true }),
  C('sphere', 'sphere', 'Sphere', 'basic', '#f2b134'),
  C('scribble', 'extrusion', 'Scribble', 'basic', '#7c8cf8', { polys: [{ outer: squigglePts(), holes: [] }], depth: 8, pid: 'squiggle' }, { special: 'scribble' }),
  C('sketch', 'extrusion', 'Sketch', 'basic', '#3fa7a3', { polys: [{ outer: [[-10, -8], [10, -8], [10, 0], [2, 0], [2, 8], [-10, 8]], holes: [[[-6, -4], [-6, 0], [-2, 0], [-2, -4]]] }], depth: 6, pid: 'sketch-tile' }, { special: 'sketch' }),
  C('roof', 'roof', 'Roof', 'basic', '#7a6fd6'),
  C('cone', 'cone', 'Cone', 'basic', '#4c9f70'),
  C('roundroof', 'roundroof', 'Round Roof', 'basic', '#d9658f'),
  C('text', 'text', 'Text', 'basic', '#5b8def'),
  C('wedge', 'wedge', 'Wedge', 'basic', '#c98b3c'),
  C('pyramid', 'pyramid', 'Pyramid', 'basic', '#8f5bbd'),
  C('halfsphere', 'halfsphere', 'Half Sphere', 'basic', '#2f9bd6'),
  C('polygon', 'polygon', 'Polygon', 'basic', '#e2725b'),
  C('paraboloid', 'paraboloid', 'Paraboloid', 'basic', '#57a773'),
  C('torus', 'torus', 'Torus', 'basic', '#d4a017'),
  // short enough to see through the middle in the shapes panel
  C('tube', 'tube', 'Tube', 'basic', '#5f7adb', {}, { size: [20, 20, 6] }),
  C('heart', 'heart', 'Heart', 'basic', '#cf5c78'),
  C('star', 'star', 'Star', 'basic', '#3aa6b9'),
  C('ring', 'ring', 'Ring', 'basic', '#b08d57'),
  C('icosahedron', 'icosahedron', 'Icosahedron', 'basic', '#9a6fb0'),
  C('diamond', 'diamond', 'Diamond', 'basic', '#6cc5b0'),
  C('dodecahedron', 'dodecahedron', 'Dodecahedron', 'basic', '#dd8452'),
  C('octahedron', 'octahedron', 'Octahedron', 'basic', '#4f8fc0'),
  C('tetrahedron', 'tetrahedron', 'Tetrahedron', 'basic', '#a3b34d'),

  C('capsule', 'capsule', 'Capsule', 'more', '#43a047'),
  C('rhombus', 'rhombus', 'Diamond Prism', 'more', '#26a69a'),
  C('egg', 'egg', 'Egg', 'more', '#fff3e0'),
  C('bowl', 'bowl', 'Bowl', 'more', '#00acc1'),
  C('cup', 'cup', 'Cup', 'more', '#1e88e5'),
  C('hollowbox', 'hollowbox', 'Open Box', 'more', '#fb8c00'),
  C('spring', 'spring', 'Spring', 'more', '#90a4ae'),
  C('knot', 'knot', 'Torus Knot', 'more', '#8e24aa'),
  C('star6', 'star', '6-Point Star', 'more', '#fb8c00', { points: 6, inner: 0.58 }),
  C('burst', 'star', 'Burst', 'more', '#e53935', { points: 14, inner: 0.72 }),
  C('hexprism', 'polygon', 'Hexagonal Prism', 'more', '#00897b', { sides: 6 }),
  C('triprism', 'polygon', 'Triangular Prism', 'more', '#3949ab', { sides: 3 }),
  C('frustum', 'cone', 'Truncated Cone', 'more', '#d81b60', { top: 5 }),
  C('roundbox', 'box', 'Rounded Box', 'more', '#7cb342', { radius: 3 }),
  C('pill', 'cylinder', 'Rounded Cylinder', 'more', '#f4511e', { bevel: 3, segments: 6 }),

  C('arrow', 'flat', 'Arrow', 'flat', '#e53935', { shape: 'arrow' }),
  C('cross', 'flat', 'Plus', 'flat', '#43a047', { shape: 'cross' }),
  C('moon', 'flat', 'Moon', 'flat', '#fdd835', { shape: 'moon' }),
  C('bolt-sym', 'flat', 'Lightning', 'flat', '#fb8c00', { shape: 'bolt' }),
  C('drop', 'flat', 'Drop', 'flat', '#039be5', { shape: 'drop' }),
  C('bubble', 'flat', 'Speech Bubble', 'flat', '#eceff1', { shape: 'bubble' }),
  C('slot', 'flat', 'Rounded Slot', 'flat', '#8e24aa', { shape: 'slot' }),
  C('trapezoid', 'flat', 'Trapezoid', 'flat', '#00897b', { shape: 'trapezoid' }),
  C('parallelogram', 'flat', 'Parallelogram', 'flat', '#3949ab', { shape: 'parallelogram' }),
  C('semicircle', 'flat', 'Semicircle', 'flat', '#d81b60', { shape: 'semicircle' }),
  C('quarter', 'flat', 'Quarter Circle', 'flat', '#6d4c41', { shape: 'quarter' }),

  C('teardrop-hole', 'teardrop', 'Teardrop Hole', 'structural', '#b0bec5', {}, { hole: true, keywords: 'sideways horizontal hole roof overhang print' }),
  C('gear', 'gear', 'Gear', 'structural', '#90a4ae'),
  C('hexnut', 'flat', 'Hex Nut', 'structural', '#90a4ae', { shape: 'hexnut' }),
  C('washer', 'flat', 'Washer', 'structural', '#b0bec5', { shape: 'washer' }),
  C('stairs', 'stairs', 'Stairs', 'structural', '#a1887f'),
  C('arch', 'arch', 'Arch', 'structural', '#fb8c00'),
  C('lbeam', 'profile', 'L Bracket', 'structural', '#546e7a', { shape: 'L' }),
  C('ubeam', 'profile', 'U Channel', 'structural', '#546e7a', { shape: 'U' }),
  C('tbeam', 'profile', 'T Beam', 'structural', '#546e7a', { shape: 'T' }),
  C('ibeam', 'profile', 'I Beam', 'structural', '#546e7a', { shape: 'I' }),
  C('zbeam', 'profile', 'Z Profile', 'structural', '#546e7a', { shape: 'Z' }),

  C('relief', 'box', 'Picture Relief', 'generators', '#eceff1', { radius: 0.6, steps: 3 }, { special: 'relief', size: [26, 20, 3] }),
  ...GENERATOR_CATALOG.map(([kind, name, color, extra]) => C('gen-' + kind, kind, name, 'generators', color, {}, extra || {})),

  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('').map((ch) =>
    C('char-' + ch, 'text', ch, 'text', /\d/.test(ch) ? '#1e88e5' : '#e53935', { text: ch })),

  C('st-bolt', 'starter', 'Bolt', 'starters', '#90a4ae', {}, { starter: 'bolt' }),
  C('st-dice', 'starter', 'Dice', 'starters', '#ffffff', {}, { starter: 'dice' }),
  C('st-mug', 'starter', 'Mug', 'starters', '#1e88e5', {}, { starter: 'mug' }),
  C('st-nametag', 'starter', 'Name Tag', 'starters', '#fdd835', {}, { starter: 'nametag' }),
  C('st-house', 'starter', 'House', 'starters', '#fb8c00', {}, { starter: 'house' }),
  C('st-table', 'starter', 'Table', 'starters', '#a1887f', {}, { starter: 'table' }),
  C('st-rocket', 'starter', 'Rocket', 'starters', '#e53935', {}, { starter: 'rocket' }),
  C('st-keyring', 'starter', 'Key Tag', 'starters', '#00acc1', {}, { starter: 'keyring' }),
  C('st-snowman', 'starter', 'Snowman', 'starters', '#ffffff', {}, { starter: 'snowman' }),
];

/** Create a fresh node (shape or starter group) for a catalog entry. */
export function nodeFromCatalog(entry) {
  if (entry.starter) {
    const g = buildStarter(entry.starter);
    g.name = entry.name;
    return g;
  }
  if (entry.node) {
    // user-saved creation
    return cloneNode(entry.node, true);
  }
  const node = makeShape(entry.kind, { ...defaultParams(entry.kind), ...entry.params }, entry.color);
  // size: the starting length, width and height (mm) of a shape that is built at its real size
  if (entry.size) entry.size.forEach((v, i) => { node.matrix[i * 5] = v / 20; });
  if (entry.hole) node.hole = true;
  return node;
}
