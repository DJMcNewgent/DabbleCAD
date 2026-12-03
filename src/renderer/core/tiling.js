// Tiling: a job that is bigger than the machine is cut in several goes. The job is divided
// into overlapping rectangles (tiles); each tile gets its own program, with coordinates that
// start again from the tile's own corner, and the material is moved between them.

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * The tiles that cover an area. area: { x0, y0, x1, y1 }. Neighbours share `overlap`.
 * Returns [{ col, row, label ('A1': column letter, row number), x0, y0, x1, y1 }], row by row.
 */
export function tileGrid(area, tileW, tileH, overlap = 0) {
  const w = area.x1 - area.x0, h = area.y1 - area.y0;
  const ov = Math.max(0, Math.min(overlap, tileW / 2, tileH / 2));
  const count = (size, tile) => (size <= tile + 1e-6 ? 1 : Math.ceil((size - ov) / (tile - ov) - 1e-9));
  const cols = count(w, tileW), rows = count(h, tileH);
  const tiles = [];
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const x0 = area.x0 + col * (tileW - ov), y0 = area.y0 + row * (tileH - ov);
    tiles.push({ col, row, label: (LETTERS[col] || 'Z' + col) + (row + 1), x0, y0, x1: Math.min(area.x1, x0 + tileW), y1: Math.min(area.y1, y0 + tileH) });
  }
  return tiles;
}

/** The part of the line a -> b inside a rectangle, as [t0, t1] along it (0 = a, 1 = b), or null. */
export function clipSegment(a, b, r) {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const edges = [[-dx, a[0] - r.x0], [dx, r.x1 - a[0]], [-dy, a[1] - r.y0], [dy, r.y1 - a[1]]];
  for (const [p, q] of edges) {
    if (Math.abs(p) < 1e-12) { if (q < -1e-9) return null; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return t1 - t0 < 0 ? null : [t0, t1];
}

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const inside = (p, r) => p[0] >= r.x0 - 1e-9 && p[0] <= r.x1 + 1e-9 && p[1] >= r.y0 - 1e-9 && p[1] <= r.y1 + 1e-9;

/**
 * The part of a CNC program that falls inside a tile, moved so the tile's corner (x0, y0) is X0 Y0.
 * program: { sections: [{ ..., paths: [{ pts: [[x, y, z, rapid?]], link, dwell }] }] }.
 * A cut that crosses the edge of the tile stops there; the neighbouring tile carries it on.
 */
export function tileCncProgram(program, tile) {
  const shift = (p) => { const q = [p[0] - tile.x0, p[1] - tile.y0, p[2]]; if (p[3]) q.push(p[3]); return q; };
  const sections = [];
  for (const sec of program.sections) {
    const paths = [];
    let prevWhole = false; // was the path before this one kept in one piece?
    for (const path of sec.paths) {
      const pts = path.pts || [];
      const pieces = [];
      let piece = null, whole = true;
      const end = () => { if (piece && piece.length) pieces.push(piece); piece = null; };
      if (pts.length === 1) { if (inside(pts[0], tile)) pieces.push([pts[0]]); else whole = false; }
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const c = clipSegment(a, b, tile);
        if (!c) { whole = false; end(); continue; }
        const [t0, t1] = c;
        const p0 = t0 > 1e-9 ? lerp3(a, b, t0) : a, p1 = t1 < 1 - 1e-9 ? lerp3(a, b, t1) : b;
        if (t0 > 1e-9 || !piece) { if (t0 > 1e-9) whole = false; end(); piece = [p0.slice(0, 3)]; }
        // a rapid inside a path (a lift between two parts of it) stays a rapid
        const q = p1.slice(0, 3);
        if (b[3] && t1 >= 1 - 1e-9) q.push(b[3]);
        piece.push(q);
        if (t1 < 1 - 1e-9) { whole = false; end(); }
      }
      end();
      whole = whole && pieces.length === 1;
      // "link" means carrying straight on from the path before without lifting: only safe when both are untouched
      for (const pc of pieces) paths.push({ pts: pc.map(shift), link: !!path.link && whole && prevWhole, dwell: path.dwell });
      prevWhole = whole;
    }
    if (paths.length) sections.push({ ...sec, paths });
  }
  return { ...program, sections };
}

/**
 * The part of a laser job inside a tile, moved so the tile's corner lands on the corner of the bed.
 * plan.moves: [{ x, y, rapid } | { x, y, s, f } | markers without x]. Returns a plan of the same kind.
 */
export function tileLaserPlan(plan, tile, rapidRate = 6000) {
  const moves = [];
  let pos = null, out = null, needRapid = true;
  const rect = tile;
  for (const mv of plan.moves) {
    if (mv.x == null) { if (!mv.dwell || (pos && inside(pos, rect))) moves.push({ ...mv }); continue; }
    const to = [mv.x, mv.y];
    if (mv.rapid || !pos) { pos = to; needRapid = true; continue; }
    const c = clipSegment(pos, to, rect);
    if (c) {
      const [t0, t1] = c;
      const a = [pos[0] + (to[0] - pos[0]) * t0, pos[1] + (to[1] - pos[1]) * t0], b = [pos[0] + (to[0] - pos[0]) * t1, pos[1] + (to[1] - pos[1]) * t1];
      if (needRapid || !out || Math.hypot(out[0] - a[0], out[1] - a[1]) > 1e-6) moves.push({ x: a[0] - rect.x0, y: a[1] - rect.y0, rapid: true, layer: mv.layer });
      moves.push({ ...mv, x: b[0] - rect.x0, y: b[1] - rect.y0, over: undefined });
      out = b;
      needRapid = t1 < 1 - 1e-9;
    } else needRapid = true;
    pos = to;
  }
  // the same figures the full plan carries, for this tile alone
  let cut = 0, rapid = 0, time = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, p = null;
  for (const mv of moves) {
    if (mv.dwell) time += mv.dwell;
    if (mv.x == null) continue;
    if (p) {
      const d = Math.hypot(mv.x - p.x, mv.y - p.y);
      if (mv.rapid) { rapid += d; time += d / (rapidRate / 60); } else { cut += d; time += d / (mv.f / 60); }
      if (!mv.rapid && mv.s > 0) for (const q of [p, mv]) { if (q.x < x0) x0 = q.x; if (q.y < y0) y0 = q.y; if (q.x > x1) x1 = q.x; if (q.y > y1) y1 = q.y; }
    }
    p = mv;
  }
  const bounds = x0 === Infinity ? null : { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  return { moves, warnings: [], bounds, stats: { cut, rapid, time, count: moves.length } };
}
