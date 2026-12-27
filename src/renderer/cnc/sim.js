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

  reset() { this.H.fill(0); this.inS.fill(NaN); this.outS.fill(NaN); this.pos = null; this.done = 0; this.dirty = true; this.blade = [1, 0]; }

  /** What the simulation needs to know about a bit. */
  _kernel(tool) {
    const key = [tool.type, tool.dia, tool.angle || 0, tool.tip || 0, tool.offset || 0].join('|');
    let k = this.kernels.get(key);
    if (k) return k;
    const cell = this.cell, r = tool.dia / 2;
    k = { tool, r };
    k.flat = toolProfile(tool, r * 0.999) === 0; // a straight-sided bit: its walls are upright
    // a bit thinner than the grid still has to show: it is drawn no narrower than a grid square
    k.cut = Math.max(r, cell * 0.71);
    k.reach = k.cut + 2.8 * cell; // how far from the bit's centre a grid point is still looked at (mm)
    this.kernels.set(key, k);
    return k;
  }

  /**
   * Drag the bit along a straight move from (ax, ay, az) to (bx, by, bz). Every grid point near it is
   * judged by how far it really is from the line the bit's centre follows, not from a few places along
   * it: a pointed bit cuts a clean groove however coarse the grid is.
   */
  _sweep(k, ax, ay, az, bx, by, bz) {
    const { nx, ny, H, cell, stock, inS, inX, inY } = this;
    const R = k.reach, x0 = stock.x0, y0 = stock.y0;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + R - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by) - R - y0) / cell)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by) + R - y0) / cell));
    if (i0 > i1 || j0 > j1) return;
    const ux = bx - ax, uy = by - ay, L2 = ux * ux + uy * uy, dz = bz - az;
    const floor = -stock.t, flat = k.flat, tool = k.tool, scale = flat ? 1 : k.r / k.cut, inside = k.r - 1.5 * cell;
    for (let j = j0; j <= j1; j++) {
      const gy = y0 + j * cell;
      for (let i = i0; i <= i1; i++) {
        const gx = x0 + i * cell;
        let t = L2 > 1e-18 ? ((gx - ax) * ux + (gy - ay) * uy) / L2 : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const dx = gx - (ax + ux * t), dy = gy - (ay + uy * t), d = Math.sqrt(dx * dx + dy * dy);
        if (d > R) continue;
        const z = az + dz * t;
        if (!(z < 0)) continue;
        const idx = j * nx + i, zf = z > floor ? z : floor;
        if (flat) {
          const rc = k.cut;
          if (d < inside) { // well inside the bit: cut, and nowhere near its edge
            if (zf < H[idx] - EPS) { H[idx] = zf; inS[idx] = Infinity; if (!(this.outZ[idx] < zf - EPS)) this.outS[idx] = NaN; } else if (zf <= H[idx] + EPS) inS[idx] = Infinity;
            continue;
          }
          if (d > rc) { if (H[idx] > zf + EPS) this._miss(idx, d - rc, dx, dy, d, zf); continue; }
          if (zf > H[idx] + EPS) continue;
          const lower = zf < H[idx] - EPS, s = rc - d;
          if (lower) { H[idx] = zf; if (!(this.outZ[idx] < zf - EPS)) this.outS[idx] = NaN; }
          // how far inside the edge of the bit: of all the passes at this depth, the one that reaches furthest counts
          if (lower || !(inS[idx] >= s)) { inS[idx] = s; const f = d > 1e-9 ? s / d : 0; inX[idx] = dx * f; inY[idx] = dy * f; }
          continue;
        }
        if (d <= k.cut) {
          const v = Math.max(floor, z + toolProfile(tool, Math.min(k.r, d * scale)));
          if (v < H[idx] - EPS) { H[idx] = v; inS[idx] = NaN; if (!(this.outZ[idx] < v - EPS)) this.outS[idx] = NaN; }
        }
        // (a pointed or round bit cuts the top surface as far out as it is deep)
        if (H[idx] > TOP + 5e-4) this._miss(idx, d - Math.min(k.r, rimRadius(tool, -z)), dx, dy, d, TOP);
      }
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
    o.x = 0; o.y = 0; o.kind = 0; // kind: 1 = the foot of a wall, 2 = the top of one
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
    if (higher && a <= lim) { o.x = this.inX[k]; o.y = this.inY[k]; o.kind = 1; best = a; }
    if (lower && b <= lim && b < best) { o.x = this.outX[k]; o.y = this.outY[k]; o.kind = 2; }
    // the outline of the stock stays where it is
    if (i === 0 || i === nx - 1) o.x = 0;
    if (j === 0 || j === ny - 1) o.y = 0;
    return o;
  }

  /**
   * Where every grid point is drawn: fills px, py (mm) for all of them. The top of each wall goes onto
   * the edge the bit cut, and the foot of the wall goes straight under a point of that top edge, so each
   * panel of the wall is flat and upright (a twisted panel catches the light like a row of teeth).
   */
  layout(px, py) {
    const { nx, ny, cell, stock, H } = this, n = nx * ny, o = { x: 0, y: 0, kind: 0 };
    if (!this._kind || this._kind.length !== n) { this._kind = new Uint8Array(n); this._under = new Int32Array(n); }
    const kind = this._kind;
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      this.offsetAt(i, j, o);
      px[k] = stock.x0 + i * cell + o.x; py[k] = stock.y0 + j * cell + o.y; kind[k] = o.kind;
    }
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      if (kind[k] !== 1) continue;
      let best = -1, bd = Infinity;
      for (let q = 0; q < 12; q += 2) {
        const ii = i + NEIGHBOURS[q], jj = j + NEIGHBOURS[q + 1];
        if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const m = jj * nx + ii;
        if (kind[m] !== 2 || !(H[m] > H[k] + EPS)) continue;
        // measured from the point's own place in the grid: where its own record would put it can be wrong,
        // because the pass that reached furthest over it is not always the one that cut the wall
        const gx = stock.x0 + i * cell, gy = stock.y0 + j * cell;
        const d = (px[m] - gx) * (px[m] - gx) + (py[m] - gy) * (py[m] - gy);
        if (d < bd) { bd = d; best = m; }
      }
      if (best >= 0 && bd <= cell * cell * 4) { kind[k] = 3; this._under[k] = best; }
    }
    // (set in a second sweep, so a foot is never matched to another foot that has already moved)
    for (let k = 0; k < n; k++) if (kind[k] === 3) { const m = this._under[k]; px[k] = px[m]; py[k] = py[m]; }
    return kind;
  }

  /** Carry out events[from..to). `sections` gives the bit for each section. */
  run(events, sections, to = events.length) {
    for (; this.done < to && this.done < events.length; this.done++) {
      const e = events[this.done];
      if (e.t !== 'move') continue;
      const p = [e.x ?? (this.pos ? this.pos[0] : NaN), e.y ?? (this.pos ? this.pos[1] : NaN), e.z];
      if (!e.rapid && this.pos && isFinite(this.pos[0]) && (p[2] < 0 || this.pos[2] < 0)) {
        this._cut(this._kernel(sections[e.s].tool), this.pos, p);
        this.dirty = true;
      }
      this.pos = p;
    }
    return this.done;
  }

  /** A cutting move from a to p. A bit cuts where it is; a drag knife cuts where the tip of its blade is dragged to. */
  _cut(k, a, p) {
    if (k.tool.type !== 'knife') return this._line(k, a, p);
    // The blade (this.blade is the way it points, from its tip to the centre of the holder) turns only
    // while its tip is in the material, and then towards wherever the holder pulls it.
    const d = k.tool.offset || 0, u = this.blade;
    const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
    const n = Math.max(1, Math.ceil(len / Math.max(d / 8, this.cell / 2, 0.02)));
    let tx = a[0] - d * u[0], ty = a[1] - d * u[1], tz = a[2];
    for (let s = 1; s <= n; s++) {
      const f = s / n, cx = a[0] + (p[0] - a[0]) * f, cy = a[1] + (p[1] - a[1]) * f, cz = a[2] + (p[2] - a[2]) * f;
      if (cz < 0 || tz < 0) { const vx = cx - tx, vy = cy - ty, l = Math.hypot(vx, vy); if (l > 1e-9) { u[0] = vx / l; u[1] = vy / l; } }
      const nx = cx - d * u[0], ny = cy - d * u[1];
      if (cz < 0 || tz < 0) this._sweep(k, tx, ty, tz, nx, ny, cz);
      tx = nx; ty = ny; tz = cz;
    }
  }

  /** Cut along a straight move from a to p, in short pieces so each looks at few grid points. */
  _line(k, a, p) {
    if (!(a[2] < 0 || p[2] < 0)) return;
    const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
    const n = Math.max(1, Math.ceil(len / (this.cell * 8)));
    for (let s = 0; s < n; s++) {
      const t0 = s / n, t1 = (s + 1) / n;
      this._sweep(k, a[0] + (p[0] - a[0]) * t0, a[1] + (p[1] - a[1]) * t0, a[2] + (p[2] - a[2]) * t0, a[0] + (p[0] - a[0]) * t1, a[1] + (p[1] - a[1]) * t1, a[2] + (p[2] - a[2]) * t1);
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
    if (!e.rapid && (q[2] < 0 || a[2] < 0)) {
      // the move is not finished: the blade is put back where it was, and only shown turned (bladeShown)
      const blade = [...this.blade];
      this._cut(this._kernel(sections[e.s].tool), a, q);
      this.bladeShown = this.blade; this.blade = blade;
      this.dirty = true;
    } else this.bladeShown = this.blade;
    return q;
  }
}
