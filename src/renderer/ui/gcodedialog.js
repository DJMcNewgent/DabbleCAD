// A G-code file brought in through Import, or dropped on the window: show what it does and ask
// what to do with it. It can be run as it is, or its lines can be put into the drawing.
import { h, modal, button } from './dom.js';
import { formatTime, gcodeLines } from '../cnc/gcode.js';

const MAX_TRAVEL = 60000; // moves between the lines are left out of the picture of a very long file

function drawPreview(canvas, parsed, res) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, pad = 24;
  const css = getComputedStyle(document.documentElement);
  const colour = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  ctx.clearRect(0, 0, W, H);
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const grow = (x, y) => { if (x < b.x0) b.x0 = x; if (y < b.y0) b.y0 = y; if (x > b.x1) b.x1 = x; if (y > b.y1) b.y1 = y; };
  for (const l of res.lines) for (const [x, y] of l.pts) grow(x, y);
  const travel = parsed.moves.length <= MAX_TRAVEL;
  if (travel || !res.lines.length) for (const m of parsed.moves) grow(m.x, m.y);
  if (b.x0 === Infinity) return;
  const k = Math.min((W - pad * 2) / Math.max(b.x1 - b.x0, 0.01), (H - pad * 2) / Math.max(b.y1 - b.y0, 0.01));
  const X = (x) => W / 2 + (x - (b.x0 + b.x1) / 2) * k, Y = (y) => H / 2 - (y - (b.y0 + b.y1) / 2) * k;
  if (travel) {
    ctx.strokeStyle = colour('--muted', '#888'); ctx.globalAlpha = 0.45; ctx.lineWidth = 1; ctx.setLineDash([5, 5]);
    ctx.beginPath();
    let px = 0, py = 0;
    for (const m of parsed.moves) { if (m.rapid) { ctx.moveTo(X(px), Y(py)); ctx.lineTo(X(m.x), Y(m.y)); } px = m.x; py = m.y; }
    ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = colour('--accent', '#2f7de1'); ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  for (const l of res.lines) {
    l.pts.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
    if (l.closed) ctx.closePath();
  }
  ctx.stroke();
}

/**
 * `run` is the way to use the file as it is: { label, note, action }. `onDraw(res)` is given the
 * lines of the file (see gcodeLines) when the person chooses to put them into the drawing.
 */
export function gcodeFileDialog({ name, parsed, run, onDraw }) {
  const res = gcodeLines(parsed), st = parsed.stats;
  const m = modal({ title: 'G-code file', width: 540 });
  const size = res.bounds || (isFinite(st.min[0]) ? { w: st.max[0] - st.min[0], h: st.max[1] - st.min[1] } : { w: 0, h: 0 });
  const canvas = h('canvas', { class: 'gcode-preview', width: 984, height: 480 });
  const draw = button({ label: 'Add its lines to the drawing', icon: 'pencil', cls: 'btn-outline', onClick: () => { m.close(); onDraw(res); } });
  const cannot = !res.lines.length ? 'This file has no cutting moves, so there are no lines to add to the drawing.'
    : res.tooMany ? 'This file has too many lines to add to the drawing: it looks like an engraving. It can still be run as it is.' : '';
  if (cannot) draw.disabled = true;
  m.body.append(
    h('p', { class: 'modal-text' }, `${name} · ${size.w.toFixed(1)} × ${size.h.toFixed(1)} mm · ${st.lines.toLocaleString()} lines of G-code · about ${formatTime(st.time)}`),
    canvas,
    h('ul', { class: 'cm-checklist gcode-choices' },
      h('li', {}, run.note),
      h('li', {}, cannot || 'Add its lines to the drawing to change them and cut them with your own settings. The lines are where the middle of the bit or the beam moves, not the outline of the part.')),
    h('div', { class: 'modal-actions' },
      button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
      draw,
      button({ label: run.label, icon: 'play', cls: 'btn-primary', onClick: () => { m.close(); run.action(); } })),
  );
  drawPreview(canvas, parsed, res);
  return m;
}
