// Colour for printing: bands of colour by height (a printer with one nozzle changes filament at
// a height), and filament painting (a picture made of thin layers of a few colours).
import { h, modal, button, toast, clear } from './dom.js';
import { platform } from '../platform.js';
import { t } from '../i18n.js';
import { num, work } from './printtools.js';
import { makeGroup } from '../core/doc.js';
import { bandNodes, colorName } from '../core/colorparts.js';
import { imageToHeights, smoothHeights } from '../core/relief.js';
import { FILAMENTS, paintingPlan, paintingNode, swapHeights } from '../core/filamentpaint.js';

const swatch = (state, key, onChange) => {
  const input = h('input', { type: 'color', class: 'color-input', value: state[key] });
  input.addEventListener('input', () => { state[key] = input.value; if (onChange) onChange(); });
  return input;
};
const changesText = (list) => list.map((c) => `${c.z.toFixed(2)} mm (${t(c.name || colorName(c.color)).toLowerCase()})`).join(', ');

// ------------------------------------------------------------------ colour bands by height
/**
 * Cut a shape into bands of colour by height and bundle them. bands: [{ from, color }], `from`
 * in millimetres above the shape's lowest point. Returns the new group. One undo step.
 */
export function applyColorBands(ed, node, bands) {
  const parts = bandNodes(node, bands);
  if (parts.length < 2) throw new Error('Every band starts above the top of the shape: nothing to cut');
  const group = makeGroup(parts, 'bundle');
  group.name = node.name || '';
  ed.replaceNodes([node.id], [group]);
  return group;
}

export function colorBandsDialog(app) {
  const ed = app.editor, nodes = ed.movableNodes().filter((n) => !n.hole);
  if (nodes.length !== 1) { toast('Select one solid shape to colour by height', 'info', 4000); return null; }
  const node = nodes[0], bb = ed.worldBounds([node]), height = bb.max.z - bb.min.z;
  const layer = app.printer().layer;
  const snap = (v) => Math.round(v / layer) * layer;
  const bands = [{ from: 0, color: node.color || '#e53935' }, { from: +snap(height / 2).toFixed(2), color: '#f4f4f0' }];
  const m = modal({ title: 'Colours by height', width: 460 });
  const list = h('div', { class: 'band-list' });
  const draw = () => {
    clear(list);
    bands.forEach((b, i) => {
      list.append(h('div', { class: 'band-row' },
        swatch(b, 'color'),
        i === 0 ? h('span', { class: 'band-from' }, 'From the bottom') : num(b, 'from', 'From (mm)', { min: 0.05, max: Math.max(0.1, height - 0.05), step: layer }),
        i === 0 ? null : button({ icon: 'close', title: 'Remove', cls: 'btn-outline', onClick: () => { bands.splice(i, 1); draw(); } })));
    });
  };
  const run = async () => {
    const made = await work(app, () => applyColorBands(ed, node, bands.map((b, i) => ({ from: i ? b.from : 0, color: b.color }))));
    if (!made) return;
    m.close();
    const sorted = bands.slice(1).sort((a, b) => a.from - b.from).map((b) => ({ z: b.from, color: b.color }));
    toast(`Cut into ${made.children.length} colours. Change filament at ${changesText(sorted)}. Slice in the app to add the stops, or download a 3MF with a part for each colour.`, 'info', 10000);
  };
  draw();
  m.body.append(
    h('div', { class: 'insp-note' }, `The shape is ${height.toFixed(1)} mm high. It is cut into one part for each band, bundled together. A printer with one nozzle prints them by stopping for a new filament at each height; a multi-colour printer takes each part as a colour.`),
    list,
    h('div', { class: 'modal-actions', style: { justifyContent: 'flex-start' } }, button({ label: 'Add a colour', icon: 'plus', cls: 'btn-outline', onClick: () => { const last = bands[bands.length - 1].from; bands.push({ from: +snap(Math.min(height - layer, last + (height - last) / 2)).toFixed(2), color: '#1e5fbf' }); draw(); } })),
    h('div', { class: 'modal-actions' }, button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }), button({ label: 'Cut into colours', cls: 'btn-primary', onClick: run })));
  m.el.__tool = { bands, run, draw };
  return m;
}

// ------------------------------------------------------------------ filament painting
const PREVIEW = 300;

/** A picture as thin layers of a few filaments. `file` ({ name, data }) skips the file picker. */
export function filamentPaintingDialog(app, file = null) {
  const ed = app.editor;
  let picture = file, heights = null, plan = null;
  const state = { width: 100, layer: Math.min(0.12, app.printer().layer), detail: 200, smooth: 1 };
  const pick = (name, layers) => ({ ...FILAMENTS.find((f) => f.name === name), layers });
  const stack = [pick('Black', 5), pick('Grey', 4), pick('White', 10)];
  const m = modal({ title: 'Filament painting', width: 700 });
  const canvas = h('canvas', { class: 'relief-preview', width: PREVIEW, height: PREVIEW, 'aria-label': 'Preview of the printed colours' });
  const info = h('div', { class: 'insp-note' }, 'Choose a photo or drawing (PNG or JPG).');
  const rows = h('div', { class: 'band-list' });

  function draw() {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#20242c'; ctx.fillRect(0, 0, PREVIEW, PREVIEW);
    plan = null;
    if (!heights) return;
    try { plan = paintingPlan(heights, stack, state.layer); } catch (err) { info.textContent = err.message || String(err); return; }
    const { w, h: hh } = plan;
    const img = ctx.createImageData(w, hh);
    for (let i = 0; i < w * hh; i++) { const c = plan.look[plan.layers[i] - 1]; img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = 255; }
    const tmp = document.createElement('canvas');
    tmp.width = w; tmp.height = hh;
    tmp.getContext('2d').putImageData(img, 0, 0);
    const k = Math.min(PREVIEW / w, PREVIEW / hh);
    ctx.drawImage(tmp, (PREVIEW - w * k) / 2, (PREVIEW - hh * k) / 2, w * k, hh * k);
    const swaps = swapHeights(stack, state.layer);
    info.textContent = `${picture.name} · ${state.width} × ${((state.width * (hh - 1)) / (w - 1)).toFixed(1)} mm, ${(plan.total * state.layer).toFixed(2)} mm thick, ${plan.total} layers of ${state.layer} mm. Change filament at ${changesText(swaps)}. The preview is a guess at the printed colours.`;
  }

  function drawRows() {
    clear(rows);
    stack.forEach((s, i) => {
      const sel = h('select', { class: 'select', 'aria-label': 'Filament' }, ...FILAMENTS.map((f) => h('option', { value: f.name }, f.name)), h('option', { value: '' }, 'My own'));
      sel.value = FILAMENTS.some((f) => f.name === s.name && f.color === s.color) ? s.name : '';
      sel.addEventListener('change', () => { const f = FILAMENTS.find((x) => x.name === sel.value); if (f) Object.assign(s, f); drawRows(); draw(); });
      rows.append(h('div', { class: 'band-row' },
        swatch(s, 'color', () => { s.name = colorName(s.color); draw(); }), sel,
        num(s, 'layers', i === 0 ? 'Base layers' : 'Number of layers', { min: 1, max: 60, step: 1 }, draw),
        num(s, 'td', 'Hides in (mm)', { min: 0.1, max: 20, step: 0.1, title: 'How many millimetres of this plastic it takes to hide what is under it. Dark, solid colours hide quickly; white and yellow let a lot through.' }, draw),
        stack.length > 2 ? button({ icon: 'close', title: 'Remove', cls: 'btn-outline', onClick: () => { stack.splice(i, 1); drawRows(); draw(); } }) : null));
    });
  }

  async function load() {
    if (!picture) return;
    try { heights = smoothHeights(await imageToHeights(picture.data, state.detail), Math.round(state.smooth)); } catch (err) { heights = null; info.textContent = err.message || String(err); }
    draw();
  }
  async function choose() {
    const files = await platform.openDialog({ title: 'Choose a picture', filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    if (!files.length) return;
    picture = files[0];
    await load();
  }
  const make = async () => {
    if (!plan) { toast('Choose a picture first'); return null; }
    const node = await work(app, () => paintingNode(plan, stack, state.layer, { width: state.width, name: picture.name.replace(/\.[^.]+$/, '') }));
    if (!node) return null;
    m.close();
    ed.addAtViewCenter(node);
    app.fit();
    toast(`Made a filament painting in ${stack.length} colours. Print it flat with ${state.layer} mm layers and full infill, and change filament at ${changesText(swapHeights(stack, state.layer))}. Slice in the app to add the stops.`, 'info', 12000);
    return node;
  };

  drawRows();
  m.body.append(
    h('div', { class: 'relief-main' },
      h('div', {}, canvas, button({ label: 'Choose picture…', icon: 'import', cls: 'btn-outline', onClick: choose })),
      h('div', { class: 'relief-side' },
        h('div', { class: 'row' }, num(state, 'width', 'Width (mm)', { min: 20, max: 400, step: 1 }, draw), num(state, 'layer', 'Layer height (mm)', { min: 0.04, max: 0.3, step: 0.02 }, draw)),
        h('div', { class: 'row' }, num(state, 'detail', 'Detail (points across)', { min: 40, max: 400, step: 10 }, load), num(state, 'smooth', 'Smoothing', { min: 0, max: 6, step: 1 }, load)),
        h('div', { class: 'insp-note' }, 'The filaments, from the plate up. Put the darkest first and the lightest last.'),
        rows,
        h('div', { class: 'modal-actions', style: { justifyContent: 'flex-start' } }, button({ label: 'Add a filament', icon: 'plus', cls: 'btn-outline', onClick: () => { stack.splice(stack.length - 1, 0, { ...FILAMENTS.find((f) => f.name === 'Red'), layers: 4 }); drawRows(); draw(); } })))),
    info,
    h('div', { class: 'insp-note' }, 'Thin layers let the colour under them show through, so the height of the plastic at each point sets the shade. How much shows through differs from one maker\'s plastic to the next: print a small one first.'),
    h('div', { class: 'modal-actions' }, button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }), button({ label: 'Make 3D shape', cls: 'btn-primary', onClick: make })));
  draw();
  if (picture) load();
  m.el.__tool = { state, stack, make, load, plan: () => plan, setPicture: (f) => { picture = f; return load(); }, canvas };
  return m;
}
