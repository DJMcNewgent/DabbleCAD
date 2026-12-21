// Making parts fit: grow a part by the printer's gap and cut that out of another (a socket),
// and cut a small piece out of a design so a joint can be test-printed in minutes.
// Meshes are the welded M = { v, t, c, g } of meshops.js.
import { kernel } from './solid.js';
import { meshToSolid, solidToMesh } from './meshops.js';

const free = (list) => { for (const s of new Set(list)) { try { s.delete(); } catch { /* already freed */ } } };
function needKernel() {
  const api = kernel();
  if (!api) throw new Error('The solid kernel did not load, so this tool is unavailable');
  return api;
}

/**
 * Move every face of a mesh outwards by `d` millimetres (inwards when negative), keeping flat
 * faces flat and corners sharp: each corner goes where its faces meet again. The mesh keeps
 * its triangles, so a closed mesh stays closed.
 */
export function offsetMesh(M, d) {
  const v = M.v, t = M.t, nv = v.length / 3, nt = t.length / 3;
  // the directions of the faces round each corner, each direction counted once
  const dirs = Array.from({ length: nv }, () => []);
  for (let i = 0; i < nt; i++) {
    const a = t[i * 3] * 3, b = t[i * 3 + 1] * 3, c = t[i * 3 + 2] * 3;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-12) continue;
    nx /= len; ny /= len; nz /= len;
    for (const corner of [a / 3, b / 3, c / 3]) {
      const list = dirs[corner];
      let seen = false;
      for (let k = 0; k < list.length; k += 3) if (list[k] * nx + list[k + 1] * ny + list[k + 2] * nz > 0.9995) { seen = true; break; }
      if (!seen) list.push(nx, ny, nz);
    }
  }
  const out = Float32Array.from(v), limit = Math.abs(d) * 4;
  for (let i = 0; i < nv; i++) {
    const list = dirs[i];
    if (!list.length) continue;
    // the shortest move x that takes every face out by d: (N'N + e) x = N' d
    let a00 = 1e-6, a01 = 0, a02 = 0, a11 = 1e-6, a12 = 0, a22 = 1e-6, b0 = 0, b1 = 0, b2 = 0;
    for (let k = 0; k < list.length; k += 3) {
      const x = list[k], y = list[k + 1], z = list[k + 2];
      a00 += x * x; a01 += x * y; a02 += x * z; a11 += y * y; a12 += y * z; a22 += z * z;
      b0 += x * d; b1 += y * d; b2 += z * d;
    }
    const c00 = a11 * a22 - a12 * a12, c01 = a02 * a12 - a01 * a22, c02 = a01 * a12 - a02 * a11;
    const det = a00 * c00 + a01 * c01 + a02 * c02;
    if (Math.abs(det) < 1e-18) continue;
    const c11 = a00 * a22 - a02 * a02, c12 = a01 * a02 - a00 * a12, c22 = a00 * a11 - a01 * a01;
    let x = (c00 * b0 + c01 * b1 + c02 * b2) / det, y = (c01 * b0 + c11 * b1 + c12 * b2) / det, z = (c02 * b0 + c12 * b1 + c22 * b2) / det;
    // a knife-sharp corner would shoot off a long way: hold it back
    const len = Math.hypot(x, y, z);
    if (len > limit && len > 0) { const f = limit / len; x *= f; y *= f; z *= f; }
    out[i * 3] += x; out[i * 3 + 1] += y; out[i * 3 + 2] += z;
  }
  return { v: out, t: Uint32Array.from(t), c: M.c ? Float32Array.from(M.c) : null, g: M.g ? Int32Array.from(M.g) : null };
}

// turns that bring a direction to straight up, and back again: [x degrees, y degrees]
const TURNS = { top: [0, 0], bottom: [180, 0], front: [-90, 0], back: [90, 0], right: [0, -90], left: [0, 90] };
export const OPEN_SIDES = Object.keys(TURNS);

/** Everything a solid passes through when it is lifted straight up to `top`, as a new solid. */
function liftedThrough(api, k, solid, top, steps = 28) {
  const bb = solid.boundingBox(), lo = bb.min[2], hi = bb.max[2], parts = [solid];
  for (let i = 0; i < steps; i++) {
    const z = lo + ((hi - lo) * (i + 0.5)) / steps;
    const cs = k(solid.slice(z));
    if (cs.isEmpty() || !(top - z > 0.01)) continue;
    // half a step lower, so the slope between two slices is never cut short
    const from = Math.max(lo, z - (hi - lo) / steps / 2);
    parts.push(k(k(api.Manifold.extrude(cs, top - from)).translate(0, 0, from)));
  }
  return parts.length > 1 ? k(api.Manifold.union(parts)) : solid;
}

/**
 * The shape to cut out of a body so that `plug` fits into it with `gap` millimetres of room on
 * every side. open: 'none', or the side the plug is put in from ('top', 'bottom', 'front', 'back',
 * 'left', 'right'): the way in is cut too, as far as `reach` millimetres past the plug.
 * Returns a closed mesh. Throws when the plug is not a closed solid.
 */
export function socketCutter(plug, { gap = 0.2, open = 'none', reach = 0 } = {}) {
  const api = needKernel();
  const grown = Math.abs(gap) > 1e-6 ? offsetMesh(plug, gap) : plug;
  const made = [];
  const k = (x) => { made.push(x); return x; };
  try {
    let solid = meshToSolid(grown);
    if (!solid) throw new Error('The part that goes in is not a closed solid, so a socket cannot be made for it. Try Mesh tools ▸ Make solid first.');
    k(solid);
    const turn = TURNS[open];
    if (turn && reach > 0) {
      const [rx, ry] = turn;
      const up = rx || ry ? k(solid.rotate(rx, ry, 0)) : solid;
      const lifted = liftedThrough(api, k, up, up.boundingBox().max[2] + reach);
      solid = rx || ry ? k(lifted.rotate(-rx, -ry, 0)) : lifted;
    }
    if (solid.isEmpty() || solid.status() !== 'NoError') throw new Error('The socket could not be worked out for this shape');
    return solidToMesh(solid);
  } finally { free(made); }
}

/**
 * The part of a closed mesh inside a box (min and max corners, world millimetres), or null when
 * nothing of it is inside. Throws when the mesh is not a closed solid.
 */
export function cropToBox(M, min, max) {
  const api = needKernel();
  const made = [];
  const k = (x) => { made.push(x); return x; };
  try {
    const solid = meshToSolid(M);
    if (!solid) throw new Error('This shape is not a closed solid, so a piece cannot be cut out of it. Try Mesh tools ▸ Make solid first.');
    k(solid);
    const box = k(k(api.Manifold.cube([max[0] - min[0], max[1] - min[1], max[2] - min[2]])).translate(min[0], min[1], min[2]));
    const part = k(solid.intersect(box));
    if (part.isEmpty() || part.volume() < 1e-6) return null;
    return solidToMesh(part, !!M.c);
  } finally { free(made); }
}

/** A box of the given size round a point, kept above the plate when `floor` is given. */
export function boxAround(point, size, floor = null) {
  const min = [point[0] - size[0] / 2, point[1] - size[1] / 2, point[2] - size[2] / 2];
  if (floor !== null && min[2] < floor) min[2] = floor;
  return { min, max: [min[0] + size[0], min[1] + size[1], min[2] + size[2]] };
}
