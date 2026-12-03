// True-shape nesting: parts are packed by their real outlines, not their bounding boxes, so
// one part can sit in the hollow of another. Each part is tried at 0, 90, 180 and 270 degrees
// and dropped into the first free place nearest the front left of the sheet.
import { h, modal, button, toast } from '../ui/dom.js';
import { flatten, boundsOf, mul, translate } from './model.js';

const ROT = { 0: [1, 0, 0, 1, 0, 0], 90: [0, 1, -1, 0, 0, 0], 180: [-1, 0, 0, -1, 0, 0], 270: [0, -1, 1, 0, 0, 0] };

/** A part at one rotation, drawn onto a grid: the cells it covers, and the cells it needs kept clear. */
function rasterise(shape, angle, cell, grow) {
  const turned = { ...shape, m: mul(ROT[angle], shape.m) };
  const b = boundsOf([turned]);
  if (!b || !(b.w >= 0) || !(b.h >= 0)) return null;
  const nx = Math.max(1, Math.ceil(b.w / cell - 1e-6)), ny = Math.max(1, Math.ceil(b.h / cell - 1e-6));
  const mask = new Uint8Array(nx * ny);
  const polys = flatten(turned).filter((p) => p.pts.length > 1);
  // inside closed outlines (even-odd, so a hole stays a hole and another part may use it)
  const closed = polys.filter((p) => p.closed);
  for (let j = 0; j < ny; j++) {
    const y = b.y0 + (j + 0.5) * cell, xs = [];
    for (const p of closed) for (let i = 0, k = p.pts.length - 1; i < p.pts.length; k = i++) {
      const a = p.pts[i], c = p.pts[k];
      if ((a[1] > y) !== (c[1] > y)) xs.push(a[0] + ((y - a[1]) * (c[0] - a[0])) / (c[1] - a[1]));
    }
    xs.sort((p, q) => p - q);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(0, Math.ceil((xs[q] - b.x0) / cell - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[q + 1] - b.x0) / cell - 0.5));
      for (let i = i0; i <= i1; i++) mask[j * nx + i] = 1;
    }
  }
  // and along every line, so thin parts and open lines count too
  for (const p of polys) {
    const n = p.closed ? p.pts.length : p.pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = p.pts[i], c = p.pts[(i + 1) % p.pts.length];
      const steps = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / (cell * 0.5)));
      for (let s = 0; s <= steps; s++) {
        const x = a[0] + ((c[0] - a[0]) * s) / steps, y = a[1] + ((c[1] - a[1]) * s) / steps;
        const ci = Math.min(nx - 1, Math.max(0, Math.floor((x - b.x0) / cell))), cj = Math.min(ny - 1, Math.max(0, Math.floor((y - b.y0) / cell)));
        mask[cj * nx + ci] = 1;
      }
    }
  }
  const own = [], keep = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (mask[j * nx + i]) own.push(i, j);
  // the part plus the gap around it: nothing else may be inside this
  const seen = new Set();
  for (let q = 0; q < own.length; q += 2) for (let dj = -grow; dj <= grow; dj++) for (let di = -grow; di <= grow; di++) {
    if (di * di + dj * dj > grow * grow + 0.5) continue;
    const key = (own[q + 1] + dj) * 100003 + own[q] + di;
    if (!seen.has(key)) { seen.add(key); keep.push(own[q] + di, own[q + 1] + dj); }
  }
  return { angle, nx, ny, own, keep, bounds: b, matrix: turned.m, area: own.length / 2 };
}

/**
 * Pack shapes onto a sheet. Returns { placed: [{ shape, m }], missed: [shape] }; nothing is changed.
 * width / height: the sheet. gap: clear space between parts. margin: clear space at the sheet's edge.
 */
export function nestShapes(shapes, { width, height, gap = 5, margin = 5, rotate = true, cell = 0 } = {}) {
  const W = width - 2 * margin, H = height - 2 * margin;
  const size = cell > 0 ? cell : Math.max(0.5, Math.max(W, H) / 320);
  const gx = Math.max(1, Math.floor(W / size + 1e-6)), gy = Math.max(1, Math.floor(H / size + 1e-6));
  const used = new Uint8Array(gx * gy);
  const grow = Math.ceil(gap / size - 1e-6);
  const angles = rotate ? [0, 90, 180, 270] : [0];
  const parts = shapes.map((shape) => ({ shape, options: angles.map((a) => rasterise(shape, a, size, grow)).filter(Boolean) })).filter((p) => p.options.length);
  parts.sort((a, b) => b.options[0].area - a.options[0].area || b.options[0].ny - a.options[0].ny);
  const placed = [], missed = [];
  for (const part of parts) {
    let best = null;
    for (const o of part.options) {
      if (o.nx > gx || o.ny > gy) continue;
      // rows count from the front of the sheet (the bottom of the drawing), columns from the left
      search: for (let row = 0; row + o.ny <= gy; row++) {
        if (best && row > best.row) break;
        for (let col = 0; col + o.nx <= gx; col++) {
          if (best && row === best.row && col >= best.col) break;
          const top = gy - row - o.ny; // grid row of the part's top edge
          let ok = true;
          for (let q = 0; q < o.keep.length; q += 2) {
            const i = col + o.keep[q], j = top + o.keep[q + 1];
            if (i < 0 || j < 0 || i >= gx || j >= gy) continue;
            if (used[j * gx + i]) { ok = false; break; }
          }
          if (ok) { best = { o, row, col, top }; break search; }
        }
      }
    }
    if (!best) { missed.push(part.shape); continue; }
    const { o, col, top } = best;
    for (let q = 0; q < o.own.length; q += 2) used[(top + o.own[q + 1]) * gx + col + o.own[q]] = 1;
    const x = margin + col * size, y = margin + top * size;
    placed.push({ shape: part.shape, angle: o.angle, m: mul(translate(x - o.bounds.x0, y - o.bounds.y0), o.matrix) });
  }
  return { placed, missed, cell: size };
}

/** Nest the selected shapes (or everything, with nothing selected) on the workspace's sheet. */
export function nestOnSheet(ws, { gap = 5, margin = 5, rotate = true } = {}) {
  const pool = ws.movable().length ? ws.movable() : ws.doc.shapes.filter((s) => !s.locked);
  const shapes = pool.filter((s) => s.type !== 'image');
  if (!shapes.length) return { placed: 0, missed: 0 };
  const r = nestShapes(shapes, { width: ws.machine.bedW, height: ws.machine.bedH, gap, margin, rotate });
  for (const p of r.placed) p.shape.m = p.m;
  if (r.placed.length) ws.commit();
  return { placed: r.placed.length, missed: r.missed.length };
}

/** Ask for the gap, then nest. `units` converts what is typed: { name, k (shown = mm * k) }. */
export function nestDialog(ws, units = { name: 'mm', k: 1 }) {
  const count = (ws.movable().length ? ws.movable() : ws.doc.shapes).filter((s) => s.type !== 'image' && !s.locked).length;
  if (!count) { toast('Draw or import some parts first', 'warn'); return null; }
  const m = modal({ title: 'Fit parts onto the sheet', width: 440 });
  const show = (mm) => String(+(mm * units.k).toFixed(3));
  const gap = h('input', { class: 'input', type: 'number', min: 0, step: 0.5, value: show(ws._nestGap ?? 5) });
  const edge = h('input', { class: 'input', type: 'number', min: 0, step: 0.5, value: show(ws._nestMargin ?? 5) });
  const turn = h('input', { type: 'checkbox', checked: ws._nestRotate !== false });
  for (const el of [gap, edge]) el.addEventListener('keydown', (e) => e.stopPropagation());
  const go = () => {
    const g = Math.max(0, parseFloat(gap.value) / units.k || 0), e = Math.max(0, parseFloat(edge.value) / units.k || 0);
    Object.assign(ws, { _nestGap: g, _nestMargin: e, _nestRotate: turn.checked });
    m.close();
    const r = nestOnSheet(ws, { gap: g, margin: e, rotate: turn.checked });
    toast(r.missed ? `${r.placed} placed. ${r.missed} did not fit on the sheet.` : `Arranged ${r.placed} part${r.placed === 1 ? '' : 's'}`, r.missed ? 'warn' : 'info', 4000);
  };
  m.body.append(
    h('div', { class: 'insp-note' }, `${ws.movable().length ? 'The selected parts are' : 'Every part is'} packed by ${count === 1 ? 'its' : 'their'} real outline, starting at the front left corner, so small parts can sit in the hollows of big ones.`),
    h('label', { class: 'field' }, h('span', {}, `Gap between parts (${units.name})`), gap),
    h('label', { class: 'field' }, h('span', {}, `Gap at the edge of the sheet (${units.name})`), edge),
    h('label', { class: 'check', title: 'Turning parts usually packs them tighter. Untick it when the grain or the pattern of the material matters.' }, turn, 'Parts may be turned by 90°'),
    h('div', { class: 'modal-actions' }, button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }), button({ label: 'Arrange', cls: 'btn-primary', onClick: go })));
  return m;
}
