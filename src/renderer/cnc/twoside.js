// A whole part carved from both sides. A relief only ever sees the top of a model; a part that is to
// be cut out of the material needs its underside as well. So the model is kept as two height maps, one
// seen from above and one from below. Side A carves the top down to the middle of the part, the
// material is turned over on dowels (the flip pins), and side B carves the rest. Small bridges (tabs)
// keep the part in its frame until both sides are done.
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { zlibSync, unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';
import { h, modal, button, toast, clear } from '../ui/dom.js';
import { t } from '../i18n.js';
import { platform } from '../platform.js';
import { bakedWorldGeometry, getGeometry } from '../core/geometry.js';
import { MODEL_EXTENSIONS, isStepName, stepTriangles } from '../core/step.js';
import { makeImage, makeEllipse, boundsOf, apply, invert, translate } from '../laser/model.js';
import { numRow, selectRow } from './ui.js';

// which way is up: u and v lie across the material, d points up out of side A
const VIEWS = {
  top: { u: [1, 0, 0], v: [0, 1, 0], d: [0, 0, 1], label: 'Top' },
  bottom: { u: [-1, 0, 0], v: [0, 1, 0], d: [0, 0, -1], label: 'Bottom' },
  front: { u: [1, 0, 0], v: [0, 0, 1], d: [0, -1, 0], label: 'Front' },
  back: { u: [-1, 0, 0], v: [0, 0, 1], d: [0, 1, 0], label: 'Back' },
  right: { u: [0, 1, 0], v: [0, 0, 1], d: [1, 0, 0], label: 'Right' },
  left: { u: [0, -1, 0], v: [0, 0, 1], d: [-1, 0, 0], label: 'Left' },
};
export const PART_VIEWS = Object.entries(VIEWS).map(([k, v]) => [k, v.label]);
export const FLIPS = [['x', 'Left to right, like a page'], ['y', 'Front to back']];
export const DEFAULT_PIN = { dia: 6, into: 6 };
export const DEFAULT_TAB = { w: 8, t: 3 };
const OVERLAP = 0.3; // each side cuts this much past the middle, so no skin is left around the part
const TAB_IN = 2.5;  // a tab reaches this far into the part, to be sure it holds (mm)

/**
 * Triangles (flat xyz array) seen from `view`: for every point of a grid, the highest and the lowest
 * the model reaches there. Returns { w, h, top, bot (0..1 of the model's thickness), mask, mm: [width, height, thickness] }.
 * Row 0 is the far edge (the largest v), as in a picture.
 */
export function partFromTriangles(pos, viewName = 'top', res = 700) {
  const V = VIEWS[viewName] || VIEWS.top;
  const n = pos.length / 3;
  const U = new Float32Array(n), W = new Float32Array(n), D = new Float32Array(n);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, d0 = Infinity, d1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const u = x * V.u[0] + y * V.u[1] + z * V.u[2], v = x * V.v[0] + y * V.v[1] + z * V.v[2], d = x * V.d[0] + y * V.d[1] + z * V.d[2];
    U[i] = u; W[i] = v; D[i] = d;
    if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; if (d < d0) d0 = d; if (d > d1) d1 = d;
  }
  if (!isFinite(u0)) throw new Error('The model has no triangles');
  const du = Math.max(1e-6, u1 - u0), dv = Math.max(1e-6, v1 - v0), dd = Math.max(1e-6, d1 - d0);
  const s = (res - 1) / Math.max(du, dv);
  const w = Math.max(2, Math.round(du * s) + 1), hgt = Math.max(2, Math.round(dv * s) + 1);
  const top = new Float32Array(w * hgt), bot = new Float32Array(w * hgt), mask = new Uint8Array(w * hgt);
  for (let t = 0; t < n - 2; t += 3) {
    const ax = (U[t] - u0) * s, ay = (v1 - W[t]) * s, bx = (U[t + 1] - u0) * s, by = (v1 - W[t + 1]) * s, cx = (U[t + 2] - u0) * s, cy = (v1 - W[t + 2]) * s;
    const az = (D[t] - d0) / dd, bz = (D[t + 1] - d0) / dd, cz = (D[t + 2] - d0) / dd;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(hgt - 1, Math.ceil(Math.max(ay, by, cy)));
    const eps = -1e-4;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const w0 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
      const w1 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < eps || w1 < eps || w2 < eps) continue;
      const z = Math.max(0, Math.min(1, w0 * az + w1 * bz + w2 * cz)), i = y * w + x;
      if (!mask[i]) { top[i] = z; bot[i] = z; mask[i] = 1; } else { if (z > top[i]) top[i] = z; if (z < bot[i]) bot[i] = z; }
    }
  }
  return { w, h: hgt, top, bot, mask, mm: [du, dv, dd], xf: { u0, v1, d0, s, dd } };
}

/**
 * The triangles of the model themselves, laid on the same grid as the height maps: for every corner,
 * the pixel it is over (x, y) and how high it is (0..1 of the model's thickness). The finished part is
 * drawn from these, so it is as smooth as the model is.
 */
export function meshFromTriangles(pos, viewName, part) {
  const V = VIEWS[viewName] || VIEWS.top, x = part.xf, n = Math.floor(pos.length / 9) * 3, out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = pos[i * 3], b = pos[i * 3 + 1], c = pos[i * 3 + 2];
    out[i * 3] = (a * V.u[0] + b * V.u[1] + c * V.u[2] - x.u0) * x.s;
    out[i * 3 + 1] = (x.v1 - (a * V.v[0] + b * V.v[1] + c * V.v[2])) * x.s;
    out[i * 3 + 2] = Math.max(0, Math.min(1, (a * V.d[0] + b * V.d[1] + c * V.d[2] - x.d0) / x.dd));
  }
  return out;
}

/** The triangles packed to keep in the design: 16 bits a number. */
export function packMesh(mesh, part) {
  const n = mesh.length / 3, u = new Uint8Array(n * 6), k = [65535 / part.w, 65535 / part.h, 65535];
  for (let i = 0; i < n * 3; i++) { const v = Math.max(0, Math.min(65535, Math.round(mesh[i] * k[i % 3]))); u[i * 2] = v & 255; u[i * 2 + 1] = v >> 8; }
  return toB64(zlibSync(u, { level: 6 }));
}
export function unpackMesh(text, rec) {
  const u = unzlibSync(fromB64(text)), n = Math.floor(u.length / 6), out = new Float32Array(n * 3), k = [rec.w / 65535, rec.h / 65535, 1 / 65535];
  for (let i = 0; i < n * 3; i++) out[i] = (u[i * 2] | (u[i * 2 + 1] << 8)) * k[i % 3];
  return out;
}

const toB64 = (bytes) => { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
const fromB64 = (text) => { const bin = atob(text), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };

/** The two height maps, small enough to keep in the design: 16 bits a point, 0 = no model there. */
export function packPart(part) {
  const n = part.w * part.h;
  const one = (arr) => {
    const u = new Uint8Array(n * 2);
    for (let i = 0; i < n; i++) { const v = part.mask[i] ? 1 + Math.round(Math.max(0, Math.min(1, arr[i])) * 65534) : 0; u[i * 2] = v & 255; u[i * 2 + 1] = v >> 8; }
    return toB64(zlibSync(u, { level: 6 }));
  };
  return { top: one(part.top), bot: one(part.bot) };
}
export function unpackPart(rec) {
  const n = rec.w * rec.h, mask = new Uint8Array(n);
  const one = (text) => {
    const u = unzlibSync(fromB64(text)), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = u[i * 2] | (u[i * 2 + 1] << 8); if (v) { mask[i] = 1; out[i] = (v - 1) / 65534; } }
    return out;
  };
  return { w: rec.w, h: rec.h, top: one(rec.src.top), bot: one(rec.src.bot), mask, mm: rec.mm };
}

/** A grey picture of one side of the part, for the drawing and the dialog: bright is near, black is empty. */
export function partPicture(part, side = 'top') {
  // only the part itself is in the picture: around it the material shows through
  const n = part.w * part.h, src = side === 'top' ? part.top : part.bot;
  const cv = document.createElement('canvas');
  cv.width = part.w; cv.height = part.h;
  const ctx = cv.getContext('2d'), im = ctx.createImageData(part.w, part.h), d = im.data;
  for (let i = 0; i < n; i++) {
    if (!part.mask[i]) continue;
    const g = Math.round(255 * (0.3 + 0.7 * (side === 'top' ? src[i] : 1 - src[i])));
    d[i * 4] = g; d[i * 4 + 1] = g; d[i * 4 + 2] = g; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  return cv.toDataURL('image/png');
}

/**
 * What one side has to be cut down to, as a height map for the relief toolpath.
 *
 * a: { part, pix: [a, b, c, d, e, f] (grid point x, y -> part pixel a*x + c*y + e, b*x + d*y + f),
 *      x0, y0, nx, ny, cell, t (material thickness), Hm (thickness of the part), zoff (material above
 *      the part), face 'A' | 'B', moatW, tabs: [[x, y]], tabW, tabT }
 * Depths are measured down from the face being cut. Inside the outline of the part the cut follows
 * its surface. Around it runs a channel (the moat) down to just past the middle, so the two sides
 * meet. Where a tab is, both sides stop short and a bridge is left between the part and the frame.
 * Returns { data (1 = untouched, 0 = the full thickness), w, h, x0, y0, cell, split, tabsAt } or null.
 */
export function sideHeightmap(a) {
  const { part, nx, ny, cell, t, Hm, zoff, face, x0, y0 } = a;
  const n = nx * ny, dep = new Float32Array(n), mid = new Float32Array(n), inside = new Uint8Array(n);
  const W = part.w, H = part.h, top = part.top, bot = part.bot, mask = part.mask, P = a.pix;
  let any = 0;
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
    const x = x0 + i * cell, y = y0 + j * cell;
    const fx = P[0] * x + P[2] * y + P[4], fy = P[1] * x + P[3] * y + P[5];
    if (fx < -0.5 || fy < -0.5 || fx > W - 0.5 || fy > H - 0.5) continue;
    const xa = Math.max(0, Math.min(W - 1, Math.floor(fx))), ya = Math.max(0, Math.min(H - 1, Math.floor(fy)));
    const xb = Math.min(W - 1, xa + 1), yb = Math.min(H - 1, ya + 1);
    const tx = Math.max(0, Math.min(1, fx - xa)), ty = Math.max(0, Math.min(1, fy - ya));
    let st = 0, sb = 0, wt = 0, q, f;
    q = ya * W + xa; f = (1 - tx) * (1 - ty); if (mask[q]) { st += top[q] * f; sb += bot[q] * f; wt += f; }
    q = ya * W + xb; f = tx * (1 - ty); if (mask[q]) { st += top[q] * f; sb += bot[q] * f; wt += f; }
    q = yb * W + xa; f = (1 - tx) * ty; if (mask[q]) { st += top[q] * f; sb += bot[q] * f; wt += f; }
    q = yb * W + xb; f = tx * ty; if (mask[q]) { st += top[q] * f; sb += bot[q] * f; wt += f; }
    if (wt < 0.5) continue;
    const dA = zoff + (1 - st / wt) * Hm, dB = zoff + (sb / wt) * Hm;
    const mine = face === 'A' ? dA : dB, other = face === 'A' ? dB : dA;
    dep[k] = Math.max(0, Math.min(t, mine));
    mid[k] = (mine + (t - other)) / 2; // the middle of the part here, measured from this face
    inside[k] = 1; any++;
  }
  if (!any) return null;

  // how far every point outside the part is from it (in grid squares), by two sweeps
  const dist = new Float32Array(n);
  for (let k = 0; k < n; k++) dist[k] = inside[k] ? 0 : 1e9;
  const D2 = Math.SQRT2;
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
    let d = dist[k];
    if (!d) continue;
    if (i > 0 && dist[k - 1] + 1 < d) d = dist[k - 1] + 1;
    if (j > 0) {
      if (dist[k - nx] + 1 < d) d = dist[k - nx] + 1;
      if (i > 0 && dist[k - nx - 1] + D2 < d) d = dist[k - nx - 1] + D2;
      if (i < nx - 1 && dist[k - nx + 1] + D2 < d) d = dist[k - nx + 1] + D2;
    }
    dist[k] = d;
  }
  for (let j = ny - 1, k = n - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--, k--) {
    let d = dist[k];
    if (!d) continue;
    if (i < nx - 1 && dist[k + 1] + 1 < d) d = dist[k + 1] + 1;
    if (j < ny - 1) {
      if (dist[k + nx] + 1 < d) d = dist[k + nx] + 1;
      if (i < nx - 1 && dist[k + nx + 1] + D2 < d) d = dist[k + nx + 1] + D2;
      if (i > 0 && dist[k + nx - 1] + D2 < d) d = dist[k + nx - 1] + D2;
    }
    dist[k] = d;
  }

  // the outline of the part, and the level the two sides meet at: the middle of the part along it
  const edge = [];
  let sum = 0;
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
    if (!inside[k]) continue;
    if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1 || !inside[k - 1] || !inside[k + 1] || !inside[k - nx] || !inside[k + nx]) { edge.push(k); sum += mid[k]; }
  }
  const split = edge.length ? sum / edge.length : t / 2;
  const moat = Math.max(0, Math.min(t, split + OVERLAP)), reach = a.moatW / cell;
  for (let k = 0; k < n; k++) if (!inside[k]) dep[k] = dist[k] <= reach ? moat : 0;

  // tabs: at the point of the outline nearest to each marker
  const tabsAt = [];
  for (const [tx, ty] of a.tabs || []) {
    if (!edge.length) break;
    const gi = (tx - x0) / cell, gj = (ty - y0) / cell;
    let best = -1, bd = Infinity;
    for (const k of edge) { const i = k % nx, j = (k - i) / nx, d = (i - gi) * (i - gi) + (j - gj) * (j - gj); if (d < bd) { bd = d; best = k; } }
    const pi = best % nx, pj = (best - pi) / nx;
    // which way is out: towards the empty squares around the point
    let ox = 0, oy = 0;
    for (let dj = -4; dj <= 4; dj++) for (let di = -4; di <= 4; di++) {
      const ii = pi + di, jj = pj + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= ny || !inside[jj * nx + ii]) { ox += di; oy += dj; }
    }
    let L = Math.hypot(ox, oy);
    if (L < 1e-6) { ox = gi - pi; oy = gj - pj; L = Math.hypot(ox, oy); }
    if (L < 1e-6) { ox = 0; oy = 1; L = 1; }
    ox /= L; oy /= L;
    const lim = Math.max(0, Math.min(t, mid[best] - a.tabT / 2)); // the top of the bridge, from this face
    const far = a.moatW + 3 * cell, rad = Math.ceil((far + TAB_IN + a.tabW) / cell) + 2;
    for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
      const ii = pi + di, jj = pj + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
      const dx = di * cell, dy = dj * cell, along = dx * ox + dy * oy, across = dy * ox - dx * oy;
      if (Math.abs(across) > a.tabW / 2 || along < -TAB_IN || along > far) continue;
      const kk = jj * nx + ii;
      if (dep[kk] > lim) dep[kk] = lim;
    }
    tabsAt.push([x0 + pi * cell, y0 + pj * cell, ox, oy, mid[best], far]);
  }

  const data = new Float32Array(n);
  let deepest = 0;
  for (let k = 0; k < n; k++) { data[k] = 1 - dep[k] / t; if (dep[k] > deepest) deepest = dep[k]; }
  return { data, w: nx, h: ny, x0, y0, cell, split, moat, deepest, tabsAt, edge: edge.length, dist, reach };
}

// ---------------------------------------------------------------- the part on the material
const det = (m) => m[0] * m[3] - m[1] * m[2];
export const isPart = (s) => !!s && s.type === 'image' && !!s.part;

/** The two height maps of a part shape, unpacked once and kept while the app is open. */
export function partData(ws, s) {
  const cache = ws._partCache || (ws._partCache = new Map());
  const have = cache.get(s.id), rev = s.part.rev || 0;
  if (have && have.rev === rev) return have.part;
  const part = unpackPart(s.part);
  cache.set(s.id, { rev, part });
  return part;
}

/** The triangles of a part's model, when they are known: kept from when it was opened, or out of the design. */
export function partMeshOf(ws, s) {
  const cache = ws._partMesh || (ws._partMesh = new Map());
  const have = cache.get(s.id), rev = s.part.rev || 0;
  if (have && have.rev === rev) return have.mesh;
  if (!s.part.mesh) return null;
  let mesh = null;
  try { mesh = unpackMesh(s.part.mesh, s.part); } catch { return null; }
  cache.set(s.id, { rev, mesh });
  return mesh;
}

/** How the part sits in the material: its size as drawn, how thick it is, and whether that fits. */
export function partInfo(ws, s) {
  const mm = s.part.mm, k = (Math.sqrt(Math.abs(det(s.m))) * s.w) / mm[0];
  const Hm = mm[2] * k, t = ws.job.t;
  return { k, Hm, t, fits: Hm <= t + 1e-6, zoff: Math.max(0, (t - Hm) / 2), w: mm[0] * k, h: mm[1] * k };
}

export const flipOf = (ws) => (ws.job.flip === 'y' ? 'y' : 'x');
export const pinOf = (ws) => ({ ...DEFAULT_PIN, ...(ws.job.pin || {}) });
export const tabOf = (ws) => ({ ...DEFAULT_TAB, ...(ws.job.tab || {}) });

/** Where a point of side A is once the material is turned over (job coordinates; the same sum takes it back). */
export function mirrorJob(ws, p) {
  const st = ws.stock();
  return flipOf(ws) === 'x' ? [2 * st.x0 + st.w - p[0], p[1]] : [p[0], 2 * st.y0 + st.h - p[1]];
}

const centreOf = (s) => { const b = boundsOf([s]); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; };

/**
 * Every hole for a flip pin, in the drawing (millimetres on the material). A pin that is not on the line
 * the material is turned about gets a twin on the other side of it: turned over, the piece then drops
 * onto the same dowels.
 */
export function pinHoles(ws) {
  const j = ws.job, x = flipOf(ws) === 'x', out = [];
  for (const s of ws.doc.shapes) {
    if (s.role !== 'pin') continue;
    const c = centreOf(s), twin = x ? [j.w - c[0], c[1]] : [c[0], j.h - c[1]];
    out.push({ at: c, id: s.id, twin: false });
    if (Math.hypot(twin[0] - c[0], twin[1] - c[1]) > 0.5) out.push({ at: twin, id: s.id, twin: true });
  }
  return out;
}

/** The tab markers that belong to a part: each one goes to the part it is nearest to. */
export function tabPoints(ws, s) {
  const parts = ws.doc.shapes.filter(isPart), out = [];
  const far = (p, q) => { const b = boundsOf([q]); return Math.hypot(Math.max(b.x0 - p[0], 0, p[0] - b.x1), Math.max(b.y0 - p[1], 0, p[1] - b.y1)); };
  for (const m of ws.doc.shapes) {
    if (m.role !== 'tab') continue;
    const c = centreOf(m);
    let best = null, bd = Infinity;
    for (const q of parts) { const d = far(c, q); if (d < bd) { bd = d; best = q; } }
    if (best && best.id === s.id) out.push(c);
  }
  return out;
}

/** How far from the part the middle of the bit travels: far enough for the widest bit to get right down. */
export function moatWidth(ws) {
  const bits = [ws.bit(), ws.detailBit()].filter(Boolean), r = Math.max(...bits.map((b) => b.dia / 2));
  return r + Math.max(1.5, r * 0.6);
}

/** The height map one side of a part is carved from, laid over where the part is on that side. */
export function partHeightmap(ws, s, face, res = {}) {
  // the channel is as wide as the middle of the bit goes, and half the widest bit more: a flat bit only
  // gets to the bottom where the whole of it fits
  const bits = [ws.bit(), ws.detailBit()].filter(Boolean);
  const part = partData(ws, s), info = partInfo(ws, s), moatW = moatWidth(ws) + Math.max(...bits.map((b) => b.dia / 2));
  const b = boundsOf([s]);
  const so = res.stepover || 0.5, margin = moatW + 1;
  const size = Math.max(b.w, b.h) + 2 * margin;
  // roughing and finishing work from the same fine grid, whatever their passes are apart: a coarse one
  // gives the outline steps, which the wide roughing bit would cut into the part and the frame.
  // The passes are a whole number of squares apart.
  const target = Math.max(0.08, size / 1600, Math.min(0.2, size / 900));
  const cell = so > target ? so / Math.round(so / target) : target;
  // the corners in the drawing, as job coordinates on this face
  const onFace = (p) => (face === 'B' ? mirrorJob(ws, p) : p);
  const p1 = onFace(ws.toJob([b.x0 - margin, b.y1 + margin])), p2 = onFace(ws.toJob([b.x1 + margin, b.y0 - margin]));
  const x0 = Math.min(p1[0], p2[0]), y0 = Math.min(p1[1], p2[1]), x1 = Math.max(p1[0], p2[0]), y1 = Math.max(p1[1], p2[1]);
  const nx = Math.max(2, Math.round((x1 - x0) / cell) + 1), ny = Math.max(2, Math.round((y1 - y0) / cell) + 1);
  // a point of the grid -> a pixel of the part: the same sum everywhere, so three points give it
  const inv = invert(s.m);
  const pixel = (x, y) => { const l = apply(inv, ws.fromJob(onFace([x, y]))); return [(l[0] / s.w) * part.w - 0.5, (l[1] / s.h) * part.h - 0.5]; };
  const o = pixel(0, 0), px = pixel(1, 0), py = pixel(0, 1);
  const pix = [px[0] - o[0], px[1] - o[1], py[0] - o[0], py[1] - o[1], o[0], o[1]];
  const tab = tabOf(ws);
  const tabs = tabPoints(ws, s).map((c) => onFace(ws.toJob(c)));
  return sideHeightmap({ part, pix, x0, y0, nx, ny, cell, t: info.t, Hm: Math.min(info.Hm, info.t), zoff: info.zoff, face, moatW, tabs, tabW: tab.w, tabT: Math.min(tab.t, info.t), });
}

/** Things about the two-sided parts that need a look before carving. */
export function partWarnings(ws) {
  const out = [], u = ws.u, j = ws.job, parts = ws.doc.shapes.filter((s) => isPart(s) && ws.cutOf(s).mode === 'part');
  if (!parts.length) return out;
  const moat = moatWidth(ws) + Math.max(ws.bit().dia, (ws.detailBit() || ws.bit()).dia) / 2;
  const boxes = parts.map((s) => { const b = boundsOf([s]); return { x0: b.x0 - moat, y0: b.y0 - moat, x1: b.x1 + moat, y1: b.y1 + moat }; });
  for (const s of parts) {
    const info = partInfo(ws, s);
    if (!info.fits) out.push(`The part is ${u.show(info.Hm)} ${u.name} thick at this size, and the material is ${u.show(j.t)} ${u.name}. Make the part smaller or use thicker material: as it is, its top and bottom are cut off flat.`);
    if (!tabPoints(ws, s).length) out.push('The part has no tabs: it will come loose while side B is cut. Add a tab from the card of the part.');
  }
  for (const b of boxes) if (b.x0 < -0.01 || b.y0 < -0.01 || b.x1 > j.w + 0.01 || b.y1 > j.h + 0.01) { out.push('The part, with the channel that is cut around it, reaches over the edge of the material.'); break; }
  const holes = pinHoles(ws), pin = pinOf(ws);
  if (holes.length < 2) out.push('Two flip pins are needed to put the material back in the same place after it is turned over. Add them from the card of the part.');
  if (holes.some((hh) => boxes.some((b) => hh.at[0] > b.x0 - pin.dia / 2 && hh.at[0] < b.x1 + pin.dia / 2 && hh.at[1] > b.y0 - pin.dia / 2 && hh.at[1] < b.y1 + pin.dia / 2))) out.push('A flip pin (or its twin across the turning line) is on the part or in the channel around it. Drag it clear.');
  if (holes.some((hh) => hh.at[0] < pin.dia / 2 || hh.at[1] < pin.dia / 2 || hh.at[0] > j.w - pin.dia / 2 || hh.at[1] > j.h - pin.dia / 2)) out.push('A flip pin is off the material, or over its edge.');
  if (ws.bit().dia > pin.dia + 0.01) out.push(`The main bit is wider than the ${u.show(pin.dia)} ${u.name} flip pins: the holes will come out too big for the dowels.`);
  return out;
}

// ---------------------------------------------------------------- the finished piece, for the 3D view
/** The closed lines along which a grid of numbers crosses `level`, as [[x, y], ...] in grid squares. Null if a line runs off the grid. */
function contours(F, nx, ny, level) {
  const next = new Map(), at = new Map();
  const point = (e) => {
    if (at.has(e)) return;
    const k = e >> 1, m = e & 1 ? k + nx : k + 1, a = F[k], b = F[m], f = Math.max(0, Math.min(1, (level - a) / (b - a || 1)));
    const i = k % nx, j = (k - i) / nx;
    at.set(e, e & 1 ? [i, j + f] : [i + f, j]);
  };
  const link = (a, b) => { point(a); point(b); (next.get(a) || next.set(a, []).get(a)).push(b); (next.get(b) || next.set(b, []).get(b)).push(a); };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const k = j * nx + i;
    const c = (F[k] <= level ? 1 : 0) | (F[k + 1] <= level ? 2 : 0) | (F[k + nx + 1] <= level ? 4 : 0) | (F[k + nx] <= level ? 8 : 0);
    if (c === 0 || c === 15) continue;
    const B = 2 * k, L = 2 * k + 1, R = 2 * (k + 1) + 1, T = 2 * (k + nx);
    switch (c) {
      case 1: case 14: link(L, B); break;
      case 2: case 13: link(B, R); break;
      case 3: case 12: link(L, R); break;
      case 4: case 11: link(R, T); break;
      case 6: case 9: link(B, T); break;
      case 7: case 8: link(L, T); break;
      default: link(L, B); link(R, T);
    }
  }
  const loops = [], seen = new Set();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let prev = -1, e = start;
    for (;;) {
      seen.add(e); loop.push(at.get(e));
      const n = next.get(e);
      if (n.length !== 2) return null;
      const to = n[0] !== prev ? n[0] : n[1];
      prev = e; e = to;
      if (e === start) break;
      if (seen.has(e)) return null;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

/** A closed line with the points left out that lie on a straight run (within tol). */
function thin(pts, tol) {
  const out = [pts[0]];
  let a = 0;
  for (let i = 2; i <= pts.length; i++) {
    const p = pts[a], q = pts[i % pts.length], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1;
    let far = 0;
    for (let m = a + 1; m < i; m++) far = Math.max(far, Math.abs((pts[m][0] - p[0]) * dy - (pts[m][1] - p[1]) * dx) / len);
    if (far > tol || i - a > 40) { a = i - 1; out.push(pts[a]); }
  }
  return out;
}
/** A closed line with the small wobble of the grid taken out of it: every point moves towards the middle of its two neighbours. */
function relax(pts, times) {
  let a = pts;
  for (let q = 0; q < times; q++) {
    const n = a.length, b = new Array(n);
    for (let i = 0; i < n; i++) { const p = a[(i + n - 1) % n], c = a[i], d = a[(i + 1) % n]; b[i] = [(p[0] + 2 * c[0] + d[0]) / 4, (p[1] + 2 * c[1] + d[1]) / 4]; }
    a = b;
  }
  return a;
}
const areaOf = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
const within = (p, pts) => { let inn = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inn = !inn; } return inn; };

/**
 * The piece as it is when a side is done, for the 3D view to draw cleanly: the frame with the channel
 * cut out of it along a smooth line, the tabs, the pin holes, and the part itself as the model's own
 * triangles. face 'A': only side A is cut. face 'B': both are, and the piece lies turned over.
 * Everything is in side A's job coordinates. Null when it cannot be drawn this way (the model's
 * triangles are not known, or the channel runs off the material).
 */
export function finishedSpec(ws, face) {
  const parts = ws.doc.shapes.filter((s) => isPart(s) && ws.cutOf(s).mode === 'part');
  if (!parts.length) return null;
  const st = ws.stock(), t = ws.job.t, tab = tabOf(ws), pin = pinOf(ws);
  const spec = { t, stock: st, final: face === 'B', flip: flipOf(ws), floor: 0, holes: [], islands: [], tabs: [], pins: [], parts: [] };
  for (const s of parts) {
    const mesh = partMeshOf(ws, s);
    if (!mesh) return null;
    const hm = partHeightmap(ws, s, 'A');
    if (!hm) return null;
    const raw = contours(hm.dist, hm.w, hm.h, hm.reach);
    if (!raw || !raw.length) return null;
    const loops = raw.map((l) => thin(relax(l.map((p) => [hm.x0 + p[0] * hm.cell, hm.y0 + p[1] * hm.cell]), 6), 0.004)).filter((l) => l.length >= 3);
    loops.sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a)));
    for (let i = 0; i < loops.length; i++) {
      const l = loops[i];
      if (l.some((p) => p[0] < st.x0 + 0.05 || p[1] < st.y0 + 0.05 || p[0] > st.x0 + st.w - 0.05 || p[1] > st.y0 + st.h - 0.05)) return null;
      let depth = 0;
      for (let m = 0; m < i; m++) if (within(l[0], loops[m])) depth++;
      // a line inside the channel's own line goes round a piece of the material left standing in a hole of the part
      (depth % 2 ? spec.islands : spec.holes).push(l);
    }
    spec.floor = Math.max(spec.floor, hm.moat);
    const info = partInfo(ws, s), Hm = Math.min(info.Hm, info.t), tabT = Math.min(tab.t, t);
    for (const [x, y, ox, oy, mid, far] of hm.tabsAt) {
      const top = Math.max(0, Math.min(t, mid - tabT / 2)), under = Math.max(0, Math.min(t, t - mid - tabT / 2));
      spec.tabs.push({ x, y, ox, oy, from: -TAB_IN, to: far, w: tab.w, zTop: -top, zBot: -(t - under) });
    }
    // a pixel of the part -> job coordinates: the same sum everywhere, so three points give it
    const at = (fx, fy) => ws.toJob(apply(s.m, [((fx + 0.5) / s.part.w) * s.w, ((fy + 0.5) / s.part.h) * s.h]));
    const o = at(0, 0), ex = at(1, 0), ey = at(0, 1), pos = new Float32Array(mesh.length);
    const ax = ex[0] - o[0], ay = ex[1] - o[1], bx = ey[0] - o[0], by = ey[1] - o[1];
    for (let i = 0; i < mesh.length; i += 3) {
      const fx = mesh[i], fy = mesh[i + 1];
      pos[i] = o[0] + ax * fx + bx * fy; pos[i + 1] = o[1] + ay * fx + by * fy;
      pos[i + 2] = -(info.zoff + (1 - mesh[i + 2]) * Hm);
    }
    spec.parts.push(pos);
  }
  for (const hh of pinHoles(ws)) {
    const p = ws.toJob(hh.at), r = pin.dia / 2;
    if (p[0] - r < st.x0 + 0.05 || p[1] - r < st.y0 + 0.05 || p[0] + r > st.x0 + st.w - 0.05 || p[1] + r > st.y0 + st.h - 0.05) continue;
    if (spec.holes.some((l) => within(p, l) || l.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < r + 0.05))) continue;
    spec.pins.push({ x: p[0], y: p[1], r });
  }
  return spec;
}

/** A marker for a flip pin, or for a tab, to drag about in the drawing. */
export function makeMarker(ws, role, at) {
  const d = role === 'pin' ? pinOf(ws).dia : tabOf(ws).w;
  const s = makeEllipse(ws.doc.currentLayer, at[0] - d / 2, at[1] - d / 2, d, d);
  s.role = role;
  s.name = role === 'pin' ? 'Flip pin' : 'Tab';
  return s;
}

/** After the dowel or tab size was changed: the markers in the drawing take the new size, where they are. */
export function resizeMarkers(ws) {
  for (const s of ws.doc.shapes) {
    if (s.role !== 'pin' && s.role !== 'tab') continue;
    const c = centreOf(s), d = s.role === 'pin' ? pinOf(ws).dia : tabOf(ws).w;
    s.w = d; s.h = d; s.m = translate(c[0] - d / 2, c[1] - d / 2);
  }
}

/** Two pins to start with: on the turning line near the two ends of the material, or beside the part when it is in the way there. */
export function defaultPins(ws, box) {
  const j = ws.job, x = flipOf(ws) === 'x', pin = pinOf(ws);
  const clear = pin.dia / 2 + 1;
  const hits = (p) => p[0] > box.x0 - clear && p[0] < box.x1 + clear && p[1] > box.y0 - clear && p[1] < box.y1 + clear;
  const twin = (p) => (x ? [j.w - p[0], p[1]] : [p[0], j.h - p[1]]);
  let first = null;
  for (const inset of [Math.max(10, pin.dia * 2), pin.dia / 2 + 3]) {
    // on the turning line near the two ends; or one pin beside the part, or in a corner, whose twin across the line makes the pair
    const tries = x
      ? [[[j.w / 2, inset], [j.w / 2, j.h - inset]], [[inset, j.h / 2]], [[inset, inset]]]
      : [[[inset, j.h / 2], [j.w - inset, j.h / 2]], [[j.w / 2, inset]], [[inset, inset]]];
    for (const pts of tries) {
      first = first || pts;
      if (!pts.some((p) => hits(p) || hits(twin(p)))) return pts.map((p) => makeMarker(ws, 'pin', p));
    }
  }
  return first.map((p) => makeMarker(ws, 'pin', p));
}

/** Put a model on the material as a whole part. raw: { positions, label }. Returns the new shape. */
export async function addPart(ws, raw, { view = 'top', width = 0, res = 0 } = {}) {
  // As fine as about 1.2 million points allow, so the outline and the holes of the part are smooth: a
  // long thin part gets more points along its length than a square one.
  if (!(res > 0)) {
    const look = partFromTriangles(raw.positions, view, 64), long = Math.max(look.w, look.h), short = Math.max(2, Math.min(look.w, look.h));
    res = Math.round(Math.max(700, Math.min(2000, Math.sqrt((1200000 * long) / short))));
  }
  const part = partFromTriangles(raw.positions, view, res), j = ws.job;
  const fit = Math.min(1, (j.w * 0.8) / part.mm[0], (j.h * 0.8) / part.mm[1], j.t / part.mm[2]);
  const w = width > 0 ? width : part.mm[0] * fit, hgt = (w * part.h) / part.w;
  const src = partPicture(part);
  const img = new Image();
  await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('The picture of the part could not be made')); img.src = src; });
  const shape = makeImage(ws.doc.currentLayer, (j.w - w) / 2, (j.h - hgt) / 2, w, hgt, src, part.w, part.h);
  shape.name = raw.label || 'Part';
  shape.part = { view, label: raw.label || '', rev: 1, w: part.w, h: part.h, mm: part.mm.map((v) => +v.toFixed(4)), src: packPart(part) };
  shape.cut = { mode: 'part', depth: j.t, invert: false, finish: 'normal' };
  ws.images.set(shape.id, img);
  (ws._partCache || (ws._partCache = new Map())).set(shape.id, { rev: 1, part });
  // the model's own triangles, for drawing the finished part. They go into the design too unless the
  // model is very big (a phone keeps its designs in a small store).
  const mesh = meshFromTriangles(raw.positions, view, part);
  (ws._partMesh || (ws._partMesh = new Map())).set(shape.id, { rev: 1, mesh });
  if (mesh.length / 9 <= (typeof window !== 'undefined' && window.dabbleNative ? 400000 : 40000)) shape.part.mesh = packMesh(mesh, part);
  const b = { x0: (j.w - w) / 2, y0: (j.h - hgt) / 2, x1: (j.w + w) / 2, y1: (j.h + hgt) / 2 };
  const moat = moatWidth(ws) + ws.bit().dia / 2;
  const box = { x0: b.x0 - moat, y0: b.y0 - moat, x1: b.x1 + moat, y1: b.y1 + moat };
  const cx = j.w / 2, cy = j.h / 2;
  const extras = [[b.x0, cy], [b.x1, cy], [cx, b.y0], [cx, b.y1]].map((p) => makeMarker(ws, 'tab', p));
  if (!ws.doc.shapes.some((s) => s.role === 'pin')) extras.push(...defaultPins(ws, box));
  ws.add([shape, ...extras]);
  ws.select([shape.id]);
  ws.setTool('select');
  return shape;
}

// ---------------------------------------------------------------- the drawing
/** The line the material is turned about, the twin of every pin, and a mark on every pin and tab. */
export function drawPartExtras(ws, ctx) {
  const j = ws.job, x = flipOf(ws) === 'x';
  const marks = ws.doc.shapes.filter((s) => s.role === 'pin' || s.role === 'tab');
  if (!marks.length && !ws.doc.shapes.some(isPart)) return;
  ctx.save();
  // the turning line
  const a = ws.toScreen(x ? [j.w / 2, 0] : [0, j.h / 2]), b = ws.toScreen(x ? [j.w / 2, j.h] : [j.w, j.h / 2]);
  ctx.strokeStyle = '#ec407a'; ctx.lineWidth = 1; ctx.setLineDash([10, 4, 2, 4]);
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '11px "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#ec407a';
  ctx.fillText(t('turn over about this line'), a[0] + 6, a[1] + (x ? 14 : -6));
  const pin = pinOf(ws), r = (pin.dia / 2) * ws.view.scale;
  for (const hole of pinHoles(ws)) {
    const c = ws.toScreen(hole.at);
    ctx.beginPath(); ctx.arc(c[0], c[1], Math.max(3, r), 0, Math.PI * 2);
    if (hole.twin) { ctx.setLineDash([3, 3]); ctx.strokeStyle = '#ec407a'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]); }
    else { ctx.fillStyle = 'rgba(236, 64, 122, 0.3)'; ctx.fill(); ctx.strokeStyle = '#ec407a'; ctx.lineWidth = 1.6; ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(c[0] - 4, c[1]); ctx.lineTo(c[0] + 4, c[1]); ctx.moveTo(c[0], c[1] - 4); ctx.lineTo(c[0], c[1] + 4); ctx.strokeStyle = '#ec407a'; ctx.lineWidth = 1; ctx.stroke();
  }
  for (const s of marks) {
    if (s.role !== 'tab') continue;
    const c = ws.toScreen(centreOf(s)), rr = Math.max(4, (tabOf(ws).w / 2) * ws.view.scale);
    ctx.beginPath(); ctx.arc(c[0], c[1], rr, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 167, 38, 0.35)'; ctx.fill(); ctx.strokeStyle = '#ffa726'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- dialogs
const quiet = (el) => el.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });

function readStl(file) {
  const geo = new STLLoader().parse(file.data);
  const g = geo.index ? geo.toNonIndexed() : geo;
  return { positions: g.attributes.position.array, label: file.name };
}

function fromDesign(ws) {
  const ed = ws.app.editor;
  const nodes = ed.doc.nodes.filter((nd) => !nd.hidden && !nd.hole && getGeometry(nd).attributes.position.count > 0);
  if (!nodes.length) { toast('The 3D design is empty. Add some shapes in the 3D workspace first.', 'warn'); return null; }
  let total = 0;
  const parts = nodes.map((nd) => { const g = bakedWorldGeometry(nd, false); total += g.attributes.position.count * 3; return g.attributes.position.array; });
  const positions = new Float32Array(total);
  let at = 0;
  for (const p of parts) { positions.set(p.subarray(0, p.length), at); at += p.length; }
  return { positions, label: '3D design' };
}

/**
 * A 3D model can be carved two ways, and the app cannot tell which is meant: ask.
 * file: an STL or STEP model that was just imported, or null when the 3D model button was pressed.
 */
export function modelChoiceDialog(ws, file = null) {
  const m = modal({ title: file ? `Carve ${file.name}` : 'Carve a 3D model', width: 640 });
  quiet(m.body);
  const card = (key, title, text, pic, onClick) => {
    const b = h('button', { class: 'vc-card vc-choice', type: 'button' }, h('span', { class: 'vc-choice-pic', html: pic }), h('span', { class: 'vc-card-text' }, h('b', {}, title), h('small', { class: 'vc-note' }, text)));
    b.dataset.key = key;
    b.addEventListener('click', () => { m.close(); onClick(); });
    return b;
  };
  const relief = '<svg viewBox="0 0 64 40" width="96" height="60"><rect x="4" y="22" width="56" height="14" fill="currentColor" opacity="0.35"/><path d="M12 22c6-14 14-16 20-16s14 2 20 16z" fill="currentColor" opacity="0.85"/></svg>';
  const whole = '<svg viewBox="0 0 64 40" width="96" height="60"><rect x="4" y="6" width="56" height="28" fill="none" stroke="currentColor" opacity="0.45" stroke-dasharray="3 3"/><ellipse cx="32" cy="20" rx="20" ry="12" fill="currentColor" opacity="0.85"/><path d="M4 20h8M52 20h8" stroke="currentColor" stroke-width="3"/></svg>';
  m.body.append(
    h('div', { class: 'insp-note' }, 'How is this model going to be carved?'),
    h('div', { class: 'vc-cards vc-choices' },
      card('model-relief', 'A relief, from one side', 'Like a coin or a plaque: the shape seen from above is carved into the face of the material, and the back stays flat. Opens the Depth Map Studio.', relief, () => { ws.modelStudio = ws.openModelStudio(file); }),
      card('model-part', 'A whole part, from both sides', 'The complete shape is cut out of the material: the top is carved, the material is turned over on dowels, and the underside is carved. Tabs hold the part until it is done.', whole, () => { ws.partStudio = partDialog(ws, file); })),
    h('div', { class: 'modal-actions' }, button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() })));
  return m;
}

/** Set up a whole part: which way up it lies, how big it is, and how the material is turned over. */
export function partDialog(ws, file = null) {
  const m = modal({ title: 'A whole part, carved from both sides', width: 760 });
  quiet(m.body);
  const j = ws.job, u = ws.u;
  const o = { view: 'top', width: 0 };
  let raw = null, part = null, reading = '';
  const picA = h('img', { class: 'vc-part-pic', alt: 'The part seen from side A' }), picB = h('img', { class: 'vc-part-pic', alt: 'The part seen from side B' });
  const pics = h('div', { class: 'vc-part-pics' }, h('figure', {}, picA, h('figcaption', {}, 'Side A: carved first')), h('figure', {}, picB, h('figcaption', {}, 'Side B: after turning over')));
  const note = h('div', { class: 'insp-note' }), rows = h('div', {});
  const addBtn = button({ label: 'Add to the material', cls: 'btn-primary', onClick: () => apply2() });
  addBtn.dataset.key = 'part-add';

  const build = () => {
    if (!raw) return;
    try { part = partFromTriangles(raw.positions, o.view, 500); } catch (err) { part = null; toast(err.message || String(err), 'warn'); }
    if (part && !(o.width > 0)) {
      const fit = Math.min(1, (j.w * 0.8) / part.mm[0], (j.h * 0.8) / part.mm[1], j.t / part.mm[2]);
      o.width = +(part.mm[0] * fit).toFixed(2);
    }
    render();
  };
  const render = () => {
    addBtn.classList.toggle('disabled', !part);
    if (!part) {
      pics.style.display = 'none';
      note.textContent = reading ? `Reading ${reading}…` : 'Open an STL or STEP model, or use the shapes of the 3D design.';
      clear(rows);
      return;
    }
    pics.style.display = '';
    picA.src = partPicture(part, 'top');
    picB.src = partPicture(part, 'bottom');
    // side B is seen after the turn, so its picture is mirrored the same way
    picB.style.transform = flipOf(ws) === 'x' ? 'scaleX(-1)' : 'scaleY(-1)';
    const k = o.width / part.mm[0], thick = part.mm[2] * k, fits = thick <= j.t + 1e-6;
    const most = +(part.mm[0] * (j.t / part.mm[2])).toFixed(1);
    clear(note).append(`${raw.label}: ${u.show(o.width)} × ${u.show(part.mm[1] * k)} ${u.name}, ${u.show(thick)} ${u.name} thick. The material is ${u.show(j.t)} ${u.name} thick. `,
      fits ? 'It fits, and sits in the middle of the thickness.' : h('b', { class: 'cnc-warn-text' }, `Too thick for this material: make it ${u.show(most)} ${u.name} wide or less, or change the material.`));
    clear(rows).append(
      selectRow('Faces up on side A', o.view, PART_VIEWS, (v) => { o.view = v; o.width = 0; build(); }, { key: 'part-view', title: 'Which side of the model is carved first. Lay it so that it is as flat as it can be: the thinner it lies, the thinner the material it needs.' }),
      numRow('Width on the material', o.width, (v) => { o.width = v; render(); }, { unit: u.name, k: u.k, dp: u.dp, min: 1, max: 5000, step: u.step, key: 'part-width', title: 'The part keeps its proportions: its thickness follows its width' }),
      selectRow('Turn the material over', flipOf(ws), FLIPS, (v) => { j.flip = v; render(); }, { key: 'part-flip', title: 'How you will turn the piece over between the two sides. The flip pins are placed to suit.' }));
  };
  async function apply2() {
    if (!part) return;
    addBtn.classList.add('disabled');
    try {
      await addPart(ws, raw, { view: o.view, width: o.width });
      m.close();
      toast('Added as a whole part. Side A is carved first; the Side B button above the 3D view shows the other side. Drag the pink flip pins and the orange tabs where you want them.', 'info', 9000);
    } catch (err) { addBtn.classList.remove('disabled'); toast(err.message || String(err), 'warn', 6000); }
  }
  const open = async () => {
    const files = await platform.openDialog({ title: 'Open a 3D model', filters: [{ name: '3D models (STL, STEP)', extensions: MODEL_EXTENSIONS }] });
    if (files.length) load(files[0]);
  };
  const load = (f) => {
    if (isStepName(f.name)) return loadStep(f);
    try { raw = readStl(f); o.width = 0; build(); } catch (err) { toast(`Could not open ${f.name}: ${err.message || err}`, 'warn', 5000); }
    return undefined;
  };
  // a STEP model has to be worked out into triangles first, which can take a while: say so, then read it
  const loadStep = async (f) => {
    const before = part;
    part = null; reading = f.name; render();
    await new Promise((r) => setTimeout(r, 30));
    let positions = null;
    try { positions = await stepTriangles(f.data); } catch (err) { toast(`Could not open ${f.name}: ${err.message || err}`, 'warn', 6000); }
    reading = '';
    if (positions) { raw = { positions, label: f.name }; o.width = 0; build(); } else { part = before; render(); }
  };
  m.body.append(
    h('div', { class: 'lz-row' },
      button({ label: 'Open model', icon: 'import', cls: 'btn-outline', title: 'An STL or STEP file', onClick: open }),
      button({ label: 'Use 3D design', icon: 'cube', cls: 'btn-outline', title: 'Carve the shapes of the 3D workspace', onClick: () => { const r = fromDesign(ws); if (r) { raw = r; o.width = 0; build(); } } })),
    pics, note, rows,
    h('div', { class: 'insp-note' }, 'Side A drills holes for two dowels (the flip pins) through the piece into the board under it, then carves the top half. You turn the piece over onto the dowels, and side B carves the rest. Overhangs that neither side can see from above are left solid.'),
    h('div', { class: 'modal-actions' }, button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }), addBtn));
  m.el.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); });
  m.el.addEventListener('drop', async (e) => { e.preventDefault(); e.stopPropagation(); const f = e.dataTransfer.files[0]; if (f) load({ name: f.name, data: await f.arrayBuffer() }); });
  render();
  if (file) load(file);
  return { load, setRaw: (r) => { raw = r; o.width = 0; build(); }, options: o, apply: apply2, close: () => m.close(), render, getPart: () => part };
}

