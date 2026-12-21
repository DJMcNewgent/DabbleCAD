// Slice in the app: the layers of a print drawn one at a time, how long it takes, how much
// plastic it uses, and the G-code to save for the printer.
import { h, modal, button, toast, clear } from './dom.js';
import { platform } from '../platform.js';
import { t } from '../i18n.js';
import { num, choice, tick } from './printtools.js';
import { printNodes } from '../core/printcheck.js';
import { sliceSettings, sliceSolid, writeGcode, formatTime } from '../core/slicer.js';
import { designSolid, colorParts, heightChanges } from '../core/colorparts.js';
import { printerDialog } from './fitdialogs.js';

const COLORS = { skirt: '#868e96', outer: '#e8590c', inner: '#f5a742', solid: '#2f9e44', sparse: '#4c6ef5' };
const KEY = [['outer', 'Outside wall'], ['inner', 'Inside walls'], ['solid', 'Solid top and bottom'], ['sparse', 'Infill'], ['skirt', 'Skirt or brim']];
// the settings that are kept for next time
const KEPT = ['layer', 'walls', 'infill', 'speed', 'nozzleTemp', 'bedTemp', 'edge', 'brim', 'retract', 'center', 'top', 'bottom'];

/** Draw one layer of a slice on a canvas, seen from above. */
export function drawLayer(canvas, slice, index, printer) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  const css = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  ctx.fillStyle = css('--bg-2', '#1c1f27'); ctx.fillRect(0, 0, W, H);
  if (!slice || !slice.layers.length) return;
  const corner = printer.origin !== 'center', bx = corner ? 0 : -printer.bed.x / 2, by = corner ? 0 : -printer.bed.y / 2;
  // the view takes in the whole design with a little room round it
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of slice.layers[0].paths) for (const pt of p.pts) { if (pt[0] < x0) x0 = pt[0]; if (pt[0] > x1) x1 = pt[0]; if (pt[1] < y0) y0 = pt[1]; if (pt[1] > y1) y1 = pt[1]; }
  if (slice.box) {
    const cx = slice.shift[0] + (slice.box.min[0] + slice.box.max[0]) / 2, cy = slice.shift[1] + (slice.box.min[1] + slice.box.max[1]) / 2;
    x0 = Math.min(x0, cx - slice.size[0] / 2); x1 = Math.max(x1, cx + slice.size[0] / 2); y0 = Math.min(y0, cy - slice.size[1] / 2); y1 = Math.max(y1, cy + slice.size[1] / 2);
  }
  if (!isFinite(x0)) { x0 = bx; y0 = by; x1 = bx + printer.bed.x; y1 = by + printer.bed.y; }
  const pad = 4, k = Math.min(W / (x1 - x0 + 2 * pad), H / (y1 - y0 + 2 * pad));
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const X = (x) => W / 2 + (x - mx) * k, Y = (y) => H / 2 - (y - my) * k;
  // the bed
  ctx.strokeStyle = css('--border', '#3a3f4b'); ctx.lineWidth = 1;
  ctx.strokeRect(X(bx), Y(by + printer.bed.y), printer.bed.x * k, printer.bed.y * k);
  const layer = slice.layers[Math.max(0, Math.min(slice.layers.length - 1, index))];
  ctx.lineWidth = Math.max(1, Math.min(slice.settings.width * k * 0.8, 6));
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const type of ['sparse', 'solid', 'inner', 'outer', 'skirt']) {
    ctx.strokeStyle = COLORS[type];
    ctx.beginPath();
    for (const p of layer.paths) {
      if (p.type !== type) continue;
      ctx.moveTo(X(p.pts[0][0]), Y(p.pts[0][1]));
      for (let i = 1; i < p.pts.length; i++) ctx.lineTo(X(p.pts[i][0]), Y(p.pts[i][1]));
      if (p.closed) ctx.closePath();
    }
    ctx.stroke();
  }
}

/** The colour changes a design's colours ask for, when they lie in layers. Never throws. */
export function designChanges(nodes) {
  try {
    const parts = colorParts(nodes);
    return { colors: parts.length, ...heightChanges(parts) };
  } catch { return { colors: 1, stacked: true, changes: [] }; }
}

export function sliceDialog(app, { selectedOnly = false } = {}) {
  const ed = app.editor;
  const nodes = printNodes(ed, selectedOnly);
  if (!nodes.length) { toast(selectedOnly ? 'Select at least one solid shape to slice' : 'There is nothing to slice yet'); return null; }
  let printer = app.printer();
  const state = sliceSettings(printer, app.settings.slice || {});
  const colour = designChanges(nodes);
  state.changes = colour.stacked ? colour.changes : [];
  let slice = null, result = null, busy = false, stop = false;
  const m = modal({ title: 'Slice for printing', width: 860, cls: 'slice-modal', onClose: () => { stop = true; } });
  const canvas = h('canvas', { class: 'slice-canvas', width: 520, height: 520 });
  const slider = h('input', { type: 'range', min: 1, max: 1, value: 1, class: 'slice-slider', 'aria-label': 'Layer' });
  const layerLabel = h('span', { class: 'slice-layer' }, '');
  const stats = h('div', { class: 'slice-stats' });
  const notes = h('div', { class: 'insp-note' });
  const progress = h('div', { class: 'update-bar', style: { display: 'none' } }, h('i'));
  const show = () => {
    if (!slice) return;
    const i = +slider.value - 1, layer = slice.layers[i];
    drawLayer(canvas, slice, i, printer);
    layerLabel.textContent = `Layer ${i + 1} of ${slice.layers.length} · ${layer.z.toFixed(2)} mm`;
  };
  slider.addEventListener('input', show);
  slider.addEventListener('keydown', (e) => e.stopPropagation());

  async function run() {
    if (busy) return null;
    busy = true; stop = false;
    printer = app.printer();
    progress.style.display = ''; progress.firstChild.style.width = '0%';
    stats.textContent = 'Slicing…';
    let solid = null;
    try {
      solid = designSolid(nodes);
      const bb = solid.boundingBox();
      const made = await sliceSolid(solid, printer, { ...state }, { onProgress: (f) => { progress.firstChild.style.width = Math.round(f * 100) + '%'; return !stop; } });
      if (!made) return null;
      made.box = { min: [...bb.min], max: [...bb.max] };
      slice = made;
      result = writeGcode(slice, printer, { title: ed.doc.name || 'design' });
      slider.max = slice.layers.length; slider.value = Math.min(+slider.value || 1, slice.layers.length);
      if (+slider.value === 1 && slice.layers.length > 3) slider.value = Math.min(slice.layers.length, Math.max(2, state.bottom + 2));
      clear(stats);
      stats.append(
        h('div', {}, h('b', {}, formatTime(result.seconds)), h('small', {}, 'about, to print')),
        h('div', {}, h('b', {}, `${result.grams < 10 ? result.grams.toFixed(1) : result.grams.toFixed(0)} g`), h('small', {}, `${(result.filamentMm / 1000).toFixed(2)} m of ${printer.material}`)),
        h('div', {}, h('b', {}, String(result.layers)), h('small', {}, `layers, ${slice.size[2].toFixed(1)} mm high`)));
      const lines = [...slice.warnings];
      if (result.changes.length) lines.push(`The printer stops for a new colour at these heights: ${result.changes.map((c) => `${c.z.toFixed(2)} mm (${t(c.name)})`).join(', ')}.`);
      else if (colour.colors > 1 && !colour.stacked) lines.push('The colours of this design share layers, which takes a multi-colour printer. This G-code prints everything in one colour: for colours, download a 3MF with a part for each colour.');
      // a line each, so that each is found in the list of texts by itself
      clear(notes);
      for (const line of lines) notes.append(h('div', {}, line));
      show();
      // keep the choices for next time
      const kept = {}; for (const key of KEPT) kept[key] = state[key];
      app.patchSettings({ slice: kept });
      return result;
    } catch (err) {
      stats.textContent = '';
      notes.textContent = err.message || String(err);
      toast(err.message || String(err), 'warn', 6000);
      return null;
    } finally {
      if (solid) { try { solid.delete(); } catch { /* freed */ } }
      progress.style.display = 'none';
      busy = false;
    }
  }

  async function save() {
    if (!result) return null;
    const base = (ed.doc.name || 'design').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'design';
    const path = await platform.saveDialog({ title: 'Save G-code', defaultName: `${base}.gcode`, filters: [{ name: 'G-code', extensions: ['gcode'] }], data: result.gcode });
    if (path) toast('Saved the G-code to ' + path);
    return path;
  }

  const again = () => run();
  const key = h('div', { class: 'slice-key' }, ...KEY.map(([type, label]) => h('span', {}, h('i', { style: { background: COLORS[type] } }), label)));
  const side = h('div', { class: 'slice-side' },
    stats, progress,
    h('div', { class: 'row' }, num(state, 'layer', 'Layer height (mm)', { min: 0.04, max: 1, step: 0.02 }, again), num(state, 'walls', 'Walls', { min: 1, max: 10, step: 1 }, again)),
    h('div', { class: 'row' }, num(state, 'infill', 'Infill (%)', { min: 0, max: 100, step: 5 }, again), num(state, 'speed', 'Speed (mm/s)', { min: 5, max: 500, step: 5 }, again)),
    h('div', { class: 'row' }, num(state, 'nozzleTemp', 'Nozzle (°C)', { min: 150, max: 320, step: 5 }, again), num(state, 'bedTemp', 'Bed (°C)', { min: 0, max: 130, step: 5 }, again)),
    h('div', { class: 'row' },
      choice(state, 'edge', 'Round the first layer', [['skirt', 'A skirt: a line round it'], ['brim', 'A brim: holds it down'], ['none', 'Nothing']], again),
      num(state, 'retract', 'Pull back (mm)', { min: 0, max: 10, step: 0.1, title: 'How far the plastic is pulled back before a move across a gap. About 0.8 for a direct drive, 5 for a long tube.' }, again)),
    tick(state, 'center', 'Middle of the bed', again),
    notes,
    h('div', { class: 'insp-note' }, `For ${printer.bed.x} × ${printer.bed.y} mm, a ${printer.nozzle} mm nozzle and ${printer.material}. `, h('a', { href: '#', onClick: (e) => { e.preventDefault(); printerDialog(app, { onDone: again }); } }, 'Change my printer…')),
    h('div', { class: 'insp-note' }, 'This is a basic slicer: walls, infill, solid tops and bottoms, a skirt or brim. It makes no supports, and its G-code is plain Marlin style, as most hobby printers read (not Bambu Lab printers). Look through the layers before you print, and watch the first layer.'));
  m.body.append(
    h('div', { class: 'slice-grid' },
      h('div', { class: 'slice-view' }, canvas, h('div', { class: 'slice-bar' }, slider, layerLabel), key),
      side),
    h('div', { class: 'modal-actions' },
      button({ label: 'Close', cls: 'btn-outline', onClick: () => m.close() }),
      button({ label: 'Save G-code', icon: 'export', cls: 'btn-primary', onClick: save })));
  const done = run();
  m.el.__tool = { state, run, save, done, slice: () => slice, result: () => result, canvas, slider, show };
  return m;
}
