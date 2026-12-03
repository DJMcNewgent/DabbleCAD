// Material removal simulation. The top of the stock is a grid of heights; every cutting move
// presses the shape of the bit into it.
//
// A grid point is either cut or not, which on its own draws slanted and curved walls as stairs. So
// beside each height the grid also remembers where the edge of the bit really passed: for a point
// that was cut, how far it is inside that edge (`in`), and for a point that was just missed, how far
// outside (`out`). The 3D view slides those points onto the edge, and the walls come out smooth.
import { toolProfile } from './cam.js';

const EPS = 1e-4;
const TOP = -2e-3; // a near miss by a pointed or round bit is measured against the top surface
const DEG = Math.PI / 180;

/** How far from its centre a bit `depth` deep cuts the top surface. */
export function rimRadius(tool, depth) {
  const r = tool.dia / 2;
  if (!(depth > 0)) return 0;
  if (tool.type === 'ball') return depth >= r ? r : Math.sqrt(r * r - (r - depth) * (r - depth));
  if (tool.type === 'vbit') return Math.min(r, (tool.tip || 0) / 2 + depth * Math.tan(((tool.angle || 60) / 2) * DEG));
  if (tool.type === 'drill') return Math.min(r, depth * Math.tan(59 * DEG));
  return r;
}

const NEIGHBOURS = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, -1];

export class Simulator {
  /** stock: { x0, y0, w, h, t } in job coordinates (x0, y0 = lower-left corner). */
  constructor(stock, maxCells = 420) {
    this.stock = stock;
    this.cell = Math.max(stock.w, stock.h) / maxCells;
    this.nx = Math.max(2, Math.round(stock.w / this.cell) + 1);
    this.ny = Math.max(2, Math.round(stock.h / this.cell) + 1);
    const n = this.nx * this.ny;
    this.H = new Float32Array(n);
    // where the true edge of the cut is from a grid point (mm): see the note at the top
    this.inS = new Float32Array(n); this.inX = new Float32Array(n); this.inY = new Float32Array(n);
    this.outS = new Float32Array(n); this.outX = new Float32Array(n); this.outY = new Float32Array(n); this.outZ = new Float32Array(n);
    this.kernels = new Map();
    this.reset();
  }

  reset() { this.H.fill(0); this.inS.fill(NaN); this.outS.fill(NaN); this.pos = null; this.done = 0; this.dirty = true; }

  _kernel(tool) {
    const key = [tool.type, tool.dia, tool.angle || 0, tool.tip || 0].join('|');
    let k = this.kernels.get(key);
    if (k) return k;
    const r = tool.dia / 2, n = Math.ceil(r / this.cell) + 2;
    const flat = toolProfile(tool, r * 0.999) === 0; // a straight-sided bit: its walls are upright
    const list = [], rim = [];
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      // a cell is cut when its centre is under the bit (half a cell of slack so thin bits still show)
      const d = Math.max(0, Math.hypot(i, j) * this.cell - this.cell * 0.5);
      const f = toolProfile(tool, d);
      if (isFinite(f) && f < this.stock.t + 1) list.push(i, j, f, flat && Math.abs(Math.hypot(i, j) * this.cell - r) > 2.8 * this.cell ? 0 : 1);
      else if (Math.hypot(i, j) * this.cell - r <= 2.8 * this.cell) rim.push(i, j);
    }
    k = new Float32Array(list);
    k.rim = new Float32Array(rim); // the points just outside the bit
    k.flat = flat;
    k.r = r;
    k.tool = tool;
    k.reach = n + 1; // how many cells the bit reaches from its centre
    this.kernels.set(key, k);
    return k;
  }

  _stamp(k, x, y, z) {
    const { nx, ny, H, cell, stock } = this;
    const ci = Math.round((x - stock.x0) / cell), cj = Math.round((y - stock.y0) / cell);
    if (ci < -k.reach || cj < -k.reach || ci > nx + k.reach || cj > ny + k.reach) return;
    const floor = -stock.t, { inS, inX, inY } = this;
    const flat = k.flat, r = k.r, re = flat ? r : rimRadius(k.tool, -z);
    for (let q = 0; q < k.length; q += 4) {
      const i = ci + k[q], j = cj + k[q + 1];
      if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
      const v = Math.max(floor, z + k[q + 2]), idx = j * nx + i;
      if (v > H[idx] + EPS) continue;
      const lower = v < H[idx] - EPS;
      if (lower) {
        H[idx] = v;
        // a near miss by a cut that is no deeper than this point now is, says nothing any more
        if (!(this.outZ[idx] < v - EPS)) this.outS[idx] = NaN;
      }
      if (!k[q + 3]) { if (lower || !(inS[idx] === Infinity)) inS[idx] = Infinity; continue; } // well inside the bit
      const dx = stock.x0 + i * cell - x, dy = stock.y0 + j * cell - y, d = Math.hypot(dx, dy);
      if (!flat) {
        if (lower) inS[idx] = NaN;
        if (H[idx] > TOP + 5e-4) this._miss(idx, d - re, dx, dy, d, TOP);
        continue;
      }
      // how far inside the edge of the bit: of all the passes at this depth, the one that reaches furthest counts
      const s = r - d;
      if (lower || !(inS[idx] >= s)) { inS[idx] = s; const f = d > 1e-9 ? s / d : 0; inX[idx] = dx * f; inY[idx] = dy * f; }
    }
    const rim = k.rim;
    for (let q = 0; q < rim.length; q += 2) {
      const i = ci + rim[q], j = cj + rim[q + 1];
      if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
      const idx = j * nx + i;
      if (flat ? !(H[idx] > z + EPS) : !(H[idx] > TOP + 5e-4)) continue;
      const dx = stock.x0 + i * cell - x, dy = stock.y0 + j * cell - y, d = Math.hypot(dx, dy);
      this._miss(idx, d - re, dx, dy, d, flat ? Math.max(floor, z) : TOP);
    }
  }

  /** Note that a cut reaching down to `zo` passed `s` mm from this point (dx, dy: from the bit's centre to the point). */
  _miss(idx, s, dx, dy, d, zo) {
    const lim = this.cell * 2;
    if (!(s < lim && s > -lim) || d < 1e-9 || !(zo < this.H[idx] - EPS)) return;
    if (this.outS[idx] <= s && this.outZ[idx] < this.H[idx] - EPS) return; // a nearer one is already noted
    this.outS[idx] = s; this.outZ[idx] = zo;
    this.outX[idx] = (-dx / d) * s; this.outY[idx] = (-dy / d) * s;
  }

  /**
   * Where a grid point is drawn (mm from its own place in the grid): a point at the foot or the top of
   * a wall slides onto the edge the bit really cut; every other point stays where it is.
   */
  offsetAt(i, j, o) {
    const { nx, ny, H } = this, k = j * nx + i, z = H[k];
    o.x = 0; o.y = 0;
    const a = Math.abs(this.inS[k]), b = this.outZ[k] < z - EPS ? Math.abs(this.outS[k]) : NaN, lim = this.cell * 2;
    if (!(a <= lim) && !(b <= lim)) return o;
    // the points this one shares a triangle with
    let higher = false, lower = false;
    for (let q = 0; q < 12; q += 2) {
      const ii = i + NEIGHBOURS[q], jj = j + NEIGHBOURS[q + 1];
      if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
      const hn = H[jj * nx + ii];
      if (hn > z + EPS) higher = true; else if (hn < z - EPS) lower = true;
    }
    let best = Infinity;
    if (higher && a <= lim) { o.x = this.inX[k]; o.y = this.inY[k]; best = a; }
    if (lower && b <= lim && b < best) { o.x = this.outX[k]; o.y = this.outY[k]; }
    // the outline of the stock stays where it is
    if (i === 0 || i === nx - 1) o.x = 0;
    if (j === 0 || j === ny - 1) o.y = 0;
    return o;
  }

  /** Carry out events[from..to). `sections` gives the bit for each section. */
  run(events, sections, to = events.length) {
    for (; this.done < to && this.done < events.length; this.done++) {
      const e = events[this.done];
      if (e.t !== 'move') continue;
      const p = [e.x ?? (this.pos ? this.pos[0] : NaN), e.y ?? (this.pos ? this.pos[1] : NaN), e.z];
      if (!e.rapid && this.pos && isFinite(this.pos[0]) && (p[2] < 0 || this.pos[2] < 0)) {
        this._line(this._kernel(sections[e.s].tool), this.pos, p);
        this.dirty = true;
      }
      this.pos = p;
    }
    return this.done;
  }

  /** Press the bit in along a straight move from a to p. */
  _line(k, a, p) {
    const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len / (this.cell * 0.7)));
    for (let s = len < 1e-9 ? steps : 0; s <= steps; s++) {
      const t = s / steps;
      const z = a[2] + (p[2] - a[2]) * t;
      if (z < 0) this._stamp(k, a[0] + (p[0] - a[0]) * t, a[1] + (p[1] - a[1]) * t, z);
    }
  }

  /**
   * Cut the first part (t: 0 to 1) of the next event without counting it as done, so the bit can be
   * shown part-way along a move. Returns where the bit is then, or null.
   */
  partial(events, sections, t) {
    const e = events[this.done], a = this.pos;
    if (!e || e.t !== 'move' || !a) return null;
    const b = [e.x ?? a[0], e.y ?? a[1], e.z];
    if (!isFinite(a[0]) || !isFinite(b[0])) return null;
    const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    if (!e.rapid && (q[2] < 0 || a[2] < 0)) { this._line(this._kernel(sections[e.s].tool), a, q); this.dirty = true; }
    return q;
  }
}
