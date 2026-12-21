// Textures: a pattern pressed into, or raised from, the faces of a shape. The faces are cut
// into small triangles and each point is moved in or out by the height of the pattern there.
// The result is real geometry, so it prints as it looks.
import * as THREE from 'three';
import { splitLongEdges, vertexNormals } from './meshops.js';

export const TEXTURES = [
  ['knurl', 'Knurl: diamonds, for a grip'],
  ['ribs', 'Ribs: ridges along the height'],
  ['rings', 'Rings: ridges round it'],
  ['bumps', 'Bumps: round dots'],
  ['hex', 'Honeycomb'],
  ['leather', 'Leather: a soft, uneven grain'],
  ['weave', 'Weave: a basket pattern'],
  ['picture', 'From a picture: bright is high'],
];
export const FACE_SETS = [['sides', 'The sides'], ['top', 'The top'], ['upper', 'Everything but the bottom'], ['all', 'Everything']];

const frac = (x) => x - Math.floor(x);
const tri = (x) => 1 - Math.abs(frac(x) - 0.5) * 2; // 0 at whole numbers, 1 half way between
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * The height (0..1) of a pattern at a point of the surface. u and v are in pattern repeats:
 * one repeat is one `size`. `picture` ({ data, w, h }) is used by 'picture'.
 */
export function textureHeight(kind, u, v, picture = null) {
  switch (kind) {
    case 'knurl': { const a = tri(u + v), b = tri(u - v); return Math.min(a, b); }
    case 'ribs': return tri(u);
    case 'rings': return tri(v);
    case 'bumps': {
      // dots on a triangular grid
      const row = Math.round(v / 0.866), x = u - (row % 2 ? 0.5 : 0), dx = x - Math.round(x), dy = v - row * 0.866;
      const d = Math.hypot(dx, dy) / 0.36;
      return d >= 1 ? 0 : Math.sqrt(1 - d * d);
    }
    case 'hex': {
      // the walls of a honeycomb stand up; the cells are low
      const q = [u, v / 0.866];
      let best = 9, second = 9;
      const r0 = Math.round(q[1]);
      for (let r = r0 - 1; r <= r0 + 1; r++) {
        const off = r % 2 ? 0.5 : 0, c0 = Math.round(q[0] - off);
        for (let c = c0 - 1; c <= c0 + 1; c++) {
          const d = Math.hypot(u - (c + off), v - r * 0.866);
          if (d < best) { second = best; best = d; } else if (d < second) second = d;
        }
      }
      const w = Math.max(0, 1 - (second - best) / 0.3);
      return w * w * (3 - 2 * w);
    }
    case 'leather': {
      const n = noise(u * 1.3, v * 1.3) * 0.55 + noise(u * 2.9 + 7, v * 2.9 + 3) * 0.3 + noise(u * 6.1 + 2, v * 6.1 + 9) * 0.15;
      // creases where the grain folds
      return Math.min(1, Math.abs(n - 0.5) * 4);
    }
    case 'weave': {
      const cu = Math.floor(u), cv = Math.floor(v), over = (cu + cv) % 2 === 0;
      const a = Math.sin(frac(u) * Math.PI), b = Math.sin(frac(v) * Math.PI);
      return over ? 0.35 + 0.65 * a * (0.6 + 0.4 * b) : 0.35 + 0.65 * b * (0.6 + 0.4 * a);
    }
    case 'picture': {
      if (!picture) return 0;
      const x = frac(u) * (picture.w - 1), y = (1 - frac(v)) * (picture.h - 1);
      const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(picture.w - 1, x0 + 1), y1 = Math.min(picture.h - 1, y0 + 1), fx = x - x0, fy = y - y0;
      const at = (i, j) => picture.data[j * picture.w + i];
      return (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
    }
    default: return 0;
  }
}

/**
 * Is the shape round when seen from above (a cylinder, a cone, a vase), so that a pattern is best
 * wrapped round it? True when most of its side faces look neither along its own X nor its own Y.
 */
export function looksRound(M, frame) {
  const fm = new THREE.Matrix4().fromArray(frame || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const X = new THREE.Vector3().setFromMatrixColumn(fm, 0).normalize(), Y = new THREE.Vector3().setFromMatrixColumn(fm, 1).normalize(), Z = new THREE.Vector3().setFromMatrixColumn(fm, 2).normalize();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  let sides = 0, square = 0;
  for (let i = 0; i < M.t.length; i += 3) {
    a.fromArray(M.v, M.t[i] * 3); b.fromArray(M.v, M.t[i + 1] * 3); c.fromArray(M.v, M.t[i + 2] * 3);
    n.crossVectors(b.sub(a), c.sub(a));
    const area = n.length();
    if (!(area > 1e-12)) continue;
    n.divideScalar(area);
    if (Math.abs(n.dot(Z)) > 0.7) continue;
    sides += area;
    if (Math.abs(n.dot(X)) > 0.985 || Math.abs(n.dot(Y)) > 0.985) square += area;
  }
  return sides > 0 && square / sides < 0.5;
}

/**
 * Give the faces of a mesh a texture. M: a welded mesh in world millimetres. `frame` is the
 * shape's own matrix (16 numbers): the pattern is laid out along the shape's own directions.
 * options: kind, size (mm for one repeat), depth (mm), faces ('sides' | 'top' | 'upper' | 'all'),
 * raised (true: out of the surface, false: cut into it), wrap ('flat' by the way each face
 * looks, or 'round' about the shape's upright axis), detail (mm, the triangle size; 0 picks
 * one), picture. Returns { mesh, triangles, textured, detail }.
 */
export function textureMesh(M, frame, options = {}) {
  const { kind = 'knurl', size = 3, depth = 0.6, faces = 'sides', raised = true, wrap = 'flat', picture = null, limit = 700000 } = options;
  if (!(size > 0.05) || !(depth > 0.005)) throw new Error('The pattern needs a size and a depth');
  if (kind === 'picture' && !picture) throw new Error('Choose a picture first');
  // the shape's own directions and middle
  const fm = new THREE.Matrix4().fromArray(frame || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const ax = new THREE.Vector3().setFromMatrixColumn(fm, 0).normalize(), ay = new THREE.Vector3().setFromMatrixColumn(fm, 1).normalize(), az = new THREE.Vector3().setFromMatrixColumn(fm, 2).normalize();
  const X = [ax.x, ax.y, ax.z], Y = [ay.x, ay.y, ay.z], Z = [az.x, az.y, az.z];
  const dot = (p, i, a) => p[i] * a[0] + p[i + 1] * a[1] + p[i + 2] * a[2];
  let c = [0, 0, 0];
  { let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < M.v.length; i += 3) for (let k = 0; k < 3; k++) { const a = dot(M.v, i, [X, Y, Z][k]); if (a < lo[k]) lo[k] = a; if (a > hi[k]) hi[k] = a; } c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]; }

  // which faces take the texture, by the way they look in the shape's own frame
  const faceNormal = (mesh, i, out) => {
    const a = mesh.t[i * 3] * 3, b = mesh.t[i * 3 + 1] * 3, d = mesh.t[i * 3 + 2] * 3, v = mesh.v;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[d] - v[a], wy = v[d + 1] - v[a + 1], wz = v[d + 2] - v[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1;
    out[0] = nx / l; out[1] = ny / l; out[2] = nz / l;
    return out;
  };
  const wanted = (n) => {
    const up = n[0] * Z[0] + n[1] * Z[1] + n[2] * Z[2];
    if (faces === 'all') return true;
    if (faces === 'top') return up > 0.7;
    if (faces === 'upper') return up > -0.7;
    return Math.abs(up) < 0.7; // sides
  };
  const n = [0, 0, 0];
  const mask0 = new Uint8Array(M.t.length / 3);
  let area = 0;
  for (let i = 0; i < mask0.length; i++) {
    if (!wanted(faceNormal(M, i, n))) continue;
    mask0[i] = 1;
    const a = M.t[i * 3] * 3, b = M.t[i * 3 + 1] * 3, d = M.t[i * 3 + 2] * 3, v = M.v;
    area += 0.5 * Math.hypot((v[b + 1] - v[a + 1]) * (v[d + 2] - v[a + 2]) - (v[b + 2] - v[a + 2]) * (v[d + 1] - v[a + 1]), (v[b + 2] - v[a + 2]) * (v[d] - v[a]) - (v[b] - v[a]) * (v[d + 2] - v[a + 2]), (v[b] - v[a]) * (v[d + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[d] - v[a]));
  }
  if (!(area > 0)) throw new Error('The shape has no faces of that kind');
  // triangles small enough to show the pattern, but no more of them than a design can carry
  let detail = options.detail > 0 ? options.detail : Math.max(0.2, size / ({ hex: 11, bumps: 8, weave: 8, leather: 8, picture: 8 }[kind] || 6));
  // splitting leaves about nine triangles on a square of one detail a side
  const most = Math.min(limit * 0.6, options.triangles || 250000);
  if (area / (0.11 * detail * detail) > most) detail = Math.sqrt(area / (0.11 * most));
  let split = splitLongEdges(M, detail, mask0, 10, limit);
  // long thin faces split into more triangles than their area suggests: once more, coarser, if it came out too fine
  if (!(options.detail > 0) && split.mesh.t.length / 3 > most * 1.3) {
    detail *= Math.sqrt(split.mesh.t.length / 3 / most);
    split = splitLongEdges(M, detail, mask0, 10, limit);
  }
  const T = split.mesh, mask = split.mask;
  const nt = T.t.length / 3, nv = T.v.length / 3;

  // a corner where the surface turns sharply, or where the texture stops, stays where it is
  const fixed = new Uint8Array(nv), seen = new Uint8Array(nv), first = new Float32Array(nv * 3), axisOf = new Int8Array(nv).fill(-1);
  for (let i = 0; i < nt; i++) {
    faceNormal(T, i, n);
    const lx = Math.abs(n[0] * X[0] + n[1] * X[1] + n[2] * X[2]), ly = Math.abs(n[0] * Y[0] + n[1] * Y[1] + n[2] * Y[2]), lz = Math.abs(n[0] * Z[0] + n[1] * Z[1] + n[2] * Z[2]);
    const axis = lz >= lx && lz >= ly ? 2 : lx >= ly ? 0 : 1;
    for (let k = 0; k < 3; k++) {
      const vi = T.t[i * 3 + k];
      if (!mask[i]) { fixed[vi] = 1; continue; }
      if (!seen[vi]) { seen[vi] = 1; first[vi * 3] = n[0]; first[vi * 3 + 1] = n[1]; first[vi * 3 + 2] = n[2]; axisOf[vi] = axis; }
      else {
        if (n[0] * first[vi * 3] + n[1] * first[vi * 3 + 1] + n[2] * first[vi * 3 + 2] < 0.8) fixed[vi] = 1;
        // flat wrapping lays each face out by the way it looks: where two ways meet, the pattern does not join up
        if (wrap !== 'round' && axisOf[vi] !== axis) fixed[vi] = 1;
      }
    }
  }
  const N = vertexNormals(T);
  // round wrapping: a whole number of repeats goes round, so the pattern has no seam
  let radius = 0;
  if (wrap === 'round') { for (let i = 0; i < T.v.length; i += 3) radius = Math.max(radius, Math.hypot(dot(T.v, i, X) - c[0], dot(T.v, i, Y) - c[1])); }
  const turns = wrap === 'round' ? Math.max(3, Math.round((2 * Math.PI * radius) / size)) : 0;
  const out = Float32Array.from(T.v);
  let textured = 0;
  for (let vi = 0; vi < nv; vi++) {
    if (!seen[vi] || fixed[vi]) continue;
    const i = vi * 3;
    const lx = dot(T.v, i, X) - c[0], ly = dot(T.v, i, Y) - c[1], lz = dot(T.v, i, Z) - c[2];
    let u, v;
    if (wrap === 'round') {
      const up = Math.abs(N[i] * Z[0] + N[i + 1] * Z[1] + N[i + 2] * Z[2]);
      if (up > 0.7) { u = lx / size; v = ly / size; } // a flat end
      else { u = ((Math.atan2(ly, lx) / (2 * Math.PI)) + 0.5) * turns; v = lz / size; }
    } else if (axisOf[vi] === 2) { u = lx / size; v = ly / size; } else if (axisOf[vi] === 0) { u = ly / size; v = lz / size; } else { u = lx / size; v = lz / size; }
    const hgt = textureHeight(kind, u, v, picture);
    const move = raised ? hgt * depth : (hgt - 1) * depth;
    out[i] += N[i] * move; out[i + 1] += N[i + 1] * move; out[i + 2] += N[i + 2] * move;
    textured += 1;
  }
  return { mesh: { v: out, t: T.t, c: T.c || null, g: null }, triangles: nt, textured, detail };
}
