// Filament painting: a picture printed as thin layers of a few colours, one on top of another.
// A thin layer of plastic lets some of the colour under it show through, so the height of the
// plastic at each point decides the shade seen there. The printer changes filament at set heights.
import { reliefTriangles } from './relief.js';
import { makeShape, makeGroup, uid } from './doc.js';
import { bandNodes } from './colorparts.js';

/**
 * Common filament colours. `td` is how many millimetres of the plastic it takes to hide what is
 * under it: a rough figure, since every maker's plastic differs. Print a test and adjust.
 */
export const FILAMENTS = [
  { name: 'Black', color: '#111111', td: 0.5 },
  { name: 'White', color: '#f4f4f0', td: 4 },
  { name: 'Grey', color: '#8a8f98', td: 1.6 },
  { name: 'Red', color: '#d32f2f', td: 2.6 },
  { name: 'Orange', color: '#f08a24', td: 3.4 },
  { name: 'Yellow', color: '#f6d32d', td: 5 },
  { name: 'Green', color: '#2e9e4f', td: 2.2 },
  { name: 'Blue', color: '#1e5fbf', td: 1.6 },
  { name: 'Brown', color: '#7a4a2a', td: 1.2 },
  { name: 'Beige', color: '#e8c39e', td: 4 },
];

const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const unlin = (c) => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
const rgb = (hex) => { const v = parseInt(String(hex).replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0; return [lin((v >> 16) & 255), lin((v >> 8) & 255), lin(v & 255)]; };

/**
 * The colour seen from above after each layer of a stack is printed.
 * stack: [{ color, td, layers }], the bottom filament first. layer: layer height in mm.
 * Returns { look: [[r, g, b]] (0..255, index = layers printed so far, from 1), brightness: [0..1], total }.
 */
export function stackLook(stack, layer) {
  const look = [], brightness = [];
  // the first filament is the base: with nothing under it, it shows as itself
  let c = rgb(stack[0].color);
  for (const s of stack) {
    const f = rgb(s.color), a = 1 - Math.exp((-3 * layer) / Math.max(0.05, s.td));
    for (let i = 0; i < Math.max(0, Math.round(s.layers)); i++) {
      c = [c[0] + (f[0] - c[0]) * a, c[1] + (f[1] - c[1]) * a, c[2] + (f[2] - c[2]) * a];
      const out = [unlin(c[0]), unlin(c[1]), unlin(c[2])];
      look.push(out);
      brightness.push((0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2]) / 255);
    }
  }
  return { look, brightness, total: look.length };
}

/**
 * How many layers to print at each point of a picture so that what shows there is as bright as
 * the picture is. picture: { data (0..1 brightness), w, h }. The first filament's layers are
 * the base under everything. Returns { layers: Uint16Array, look, base, total, w, h }.
 */
export function paintingPlan(picture, stack, layer) {
  const { look, brightness, total } = stackLook(stack, layer);
  const base = Math.max(1, Math.min(total, Math.round(stack[0].layers)));
  if (total <= base) throw new Error('Add a second filament: one colour cannot make a picture');
  let lo = Infinity, hi = -Infinity;
  for (let k = base; k <= total; k++) { lo = Math.min(lo, brightness[k - 1]); hi = Math.max(hi, brightness[k - 1]); }
  // the picture's own range of brightness is stretched over what the filaments can show
  let pLo = Infinity, pHi = -Infinity;
  for (const v of picture.data) { if (v < pLo) pLo = v; if (v > pHi) pHi = v; }
  if (!(pHi - pLo > 1e-6)) { pLo = 0; pHi = 1; }
  const table = new Uint16Array(256);
  for (let i = 0; i < 256; i++) {
    const want = lo + (hi - lo) * (i / 255);
    let best = base, bd = Infinity;
    for (let k = base; k <= total; k++) { const d = Math.abs(brightness[k - 1] - want); if (d < bd - 1e-9) { bd = d; best = k; } }
    table[i] = best;
  }
  const layers = new Uint16Array(picture.data.length);
  for (let i = 0; i < layers.length; i++) layers[i] = table[Math.max(0, Math.min(255, Math.round(((picture.data[i] - pLo) / (pHi - pLo)) * 255)))];
  return { layers, look, base, total, w: picture.w, h: picture.h };
}

/** The heights at which the printer changes filament: [{ z, name, color }], from the second filament on. */
export function swapHeights(stack, layer) {
  const out = [];
  let n = 0;
  stack.forEach((s, i) => { if (i > 0 && s.layers > 0) out.push({ z: +(n * layer).toFixed(4), name: s.name || '', color: s.color }); n += Math.max(0, Math.round(s.layers)); });
  return out;
}

/**
 * The printable shape of a filament painting: a slab whose top follows the plan, cut into one
 * part for each filament and bundled. Returns a group node (or one mesh when `split` is false).
 */
export function paintingNode(plan, stack, layer, { width = 100, name = 'Filament painting', split = true } = {}) {
  const data = new Float32Array(plan.layers.length);
  const span = plan.total - plan.base;
  for (let i = 0; i < data.length; i++) data[i] = (plan.layers[i] - plan.base) / span;
  const positions = reliefTriangles({ data, w: plan.w, h: plan.h }, { width, thin: plan.base * layer, thick: plan.total * layer, darkHigh: false });
  const whole = makeShape('mesh', { mesh: { id: uid('m'), positions } }, stack[0].color, name);
  if (!split) return whole;
  const bands = [{ from: 0, color: stack[0].color }, ...swapHeights(stack, layer).map((s) => ({ from: s.z, color: s.color }))];
  const parts = bandNodes(whole, bands);
  parts.forEach((p, i) => { const s = stack.filter((x) => x.layers > 0)[i]; if (s && s.name) p.name = `${name} (${s.name})`; });
  const group = makeGroup(parts, 'bundle');
  group.name = name;
  return group;
}
