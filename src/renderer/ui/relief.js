// Picture relief dialog: choose a picture, set the sizes, get a printable lithophane or relief.
import { h, modal, button, toast } from './dom.js';
import { platform } from '../platform.js';
import { calcInput } from '../core/expr.js';
import { imageToHeights, smoothHeights, reliefNode } from '../core/relief.js';

const PREVIEW = 300;

/** Opens the dialog. `file` ({ name, data }) skips the file picker. Resolves to a node or null. */
export function reliefDialog(app, file = null) {
  return new Promise((resolve) => {
    let result = null, picture = file, heights = null;
    const m = modal({ title: 'Picture relief', width: 640, onClose: () => resolve(result) });
    const canvas = h('canvas', { class: 'relief-preview', width: PREVIEW, height: PREVIEW, 'aria-label': 'Preview: brighter means thicker' });
    const info = h('div', { class: 'insp-note' }, 'Choose a photo or drawing (PNG or JPG).');
    const state = { kind: 'lithophane', width: 100, thin: 0.8, thick: 3, detail: 300, smooth: 1, frame: 0, curve: 0 };

    const num = (key, label, min, max, step) => {
      const input = calcInput(h('input', { class: 'input', type: 'number', min, max, step, value: state[key] }));
      input.addEventListener('change', () => {
        const v = parseFloat(input.value);
        if (isFinite(v)) state[key] = Math.min(max, Math.max(min, v));
        input.value = state[key];
        if (key === 'detail' || key === 'smooth') load(); else draw();
      });
      input.addEventListener('keydown', (e) => e.stopPropagation());
      return h('label', { class: 'field' }, h('span', {}, label), input);
    };
    const kind = h('select', { class: 'select' },
      h('option', { value: 'lithophane' }, 'Lithophane: dark areas are thick (hold it up to a light)'),
      h('option', { value: 'relief' }, 'Relief: bright areas stand up'),
      h('option', { value: 'emboss' }, 'Relief: dark areas stand up'));
    kind.addEventListener('change', () => {
      state.kind = kind.value;
      // a lithophane is thin so light gets through; a relief has more height to show
      Object.assign(state, kind.value === 'lithophane' ? { thin: 0.8, thick: 3 } : { thin: 1.2, thick: 5 });
      for (const [key, input] of Object.entries(fields)) input.querySelector('input').value = state[key];
      draw();
    });
    const fields = {
      width: num('width', 'Width (mm)', 10, 400, 1),
      thin: num('thin', 'Thinnest (mm)', 0.2, 20, 0.1),
      thick: num('thick', 'Thickest (mm)', 0.4, 50, 0.1),
      detail: num('detail', 'Detail (points across)', 40, 500, 10),
      smooth: num('smooth', 'Smoothing', 0, 6, 1),
      frame: num('frame', 'Frame around it (mm)', 0, 30, 0.5),
    };
    const curve = h('select', { class: 'select', title: 'A curved lithophane stands up by itself and wraps round a lamp or candle' },
      ...[[0, 'Flat'], [60, 'Gently curved (60°)'], [120, 'Curved (120°)'], [180, 'Half round (180°)'], [270, 'Three quarters round (270°)'], [340, 'Almost a full tube (340°)']].map(([v, t]) => h('option', { value: v }, t)));
    curve.addEventListener('change', () => { state.curve = +curve.value; draw(); });
    const darkHigh = () => state.kind !== 'relief';

    function draw() {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#20242c'; ctx.fillRect(0, 0, PREVIEW, PREVIEW);
      if (!heights) return;
      const { data, w, h: hh } = heights;
      const k = Math.min(PREVIEW / w, PREVIEW / hh);
      const img = ctx.createImageData(w, hh);
      for (let i = 0; i < w * hh; i++) {
        const v = Math.round(255 * (darkHigh() ? 1 - data[i] : data[i])); // shown as thickness: white is thickest
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
      }
      const tmp = document.createElement('canvas');
      tmp.width = w; tmp.height = hh;
      tmp.getContext('2d').putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(tmp, (PREVIEW - w * k) / 2, (PREVIEW - hh * k) / 2, w * k, hh * k);
      const depth = (state.width * (hh - 1)) / (w - 1);
      info.textContent = `${picture.name} · picture ${state.width} × ${depth.toFixed(1)} mm${state.frame > 0 ? ` plus a ${state.frame} mm frame` : ''}${state.curve ? `, curved through ${state.curve}°` : ''} · about ${((w - 1) * (hh - 1) * (state.curve ? 4 : 2)).toLocaleString()} triangles. In the preview, white is thickest.`;
    }

    async function load() {
      if (!picture) return;
      try {
        heights = smoothHeights(await imageToHeights(picture.data, state.detail), Math.round(state.smooth));
        draw();
      } catch (err) {
        heights = null;
        info.textContent = err.message || String(err);
        draw();
      }
    }

    async function choose() {
      const files = await platform.openDialog({ title: 'Choose a picture', filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
      if (!files.length) return;
      picture = files[0];
      await load();
    }

    const make = () => {
      if (!heights) { toast('Choose a picture first'); return; }
      const thin = Math.min(state.thin, state.thick - 0.1), thick = Math.max(state.thick, thin + 0.1);
      result = reliefNode(heights, { width: state.width, thin, thick, darkHigh: darkHigh(), frame: state.frame, curve: state.curve }, picture.name.replace(/\.[^.]+$/, ''));
      m.close();
    };

    m.body.append(
      h('div', { class: 'relief-main' },
        h('div', {}, canvas, button({ label: 'Choose picture…', icon: 'import', cls: 'btn-outline', onClick: choose })),
        h('div', { class: 'relief-side' }, h('label', { class: 'field' }, h('span', {}, 'Make a'), kind), h('label', { class: 'field' }, h('span', {}, 'Shape'), curve), ...Object.values(fields))),
      info,
      h('div', { class: 'insp-note' }, 'Lithophanes print best standing upright, in white, with thin layers. Stand the shape up with the rotate handles after it is made.'),
      h('div', { class: 'modal-actions' },
        button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
        button({ label: 'Make 3D shape', cls: 'btn-primary', onClick: make })));
    draw();
    if (picture) load();
    // exposed for automated checks
    m.el.__relief = { state, make, load, setPicture: (f) => { picture = f; return load(); } };
  });
}
