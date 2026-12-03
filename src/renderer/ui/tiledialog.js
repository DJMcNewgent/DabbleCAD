// Save a job that is bigger than the machine as several G-code files, one for each tile,
// together in a .zip with a note that says where each one goes.
import { zipSync, strToU8 } from 'three/examples/jsm/libs/fflate.module.js';
import { h, clear, modal, button, toast } from './dom.js';
import { platform } from '../platform.js';

/** The .zip for a set of tiles: [{ tile, text }] plus the wording for the note. */
export function tilesZip(tiles, { base = 'job', ext = 'gcode', intro = [], where = () => '' } = {}) {
  const files = {};
  const lines = [...intro, '', 'Cut the tiles in this order:', ''];
  tiles.forEach((t, i) => {
    const name = `${base} tile ${t.tile.label}.${ext}`;
    files[name] = strToU8(t.text);
    lines.push(`${i + 1}. ${name}`, `   ${where(t.tile)}`, '');
  });
  files['READ ME FIRST.txt'] = strToU8(lines.join('\r\n'));
  return { data: zipSync(files), names: Object.keys(files) };
}

/**
 * kind: 'cnc' (asks how far the machine can travel) or 'laser' (tiles are the size of the bed).
 * The workspace provides tileGcode(options) -> [{ tile, text }] and tileNote() -> { intro, where, ext }.
 */
export function tileDialog(ws, kind = 'cnc') {
  const m = modal({ title: 'Save G-code as tiles', width: 520 });
  m.body.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  const u = ws.u || { name: 'mm', k: 1, show: (v) => String(+v.toFixed(2)) };
  const st = ws._tile || (ws._tile = { tileW: Math.min(300, ws.machine.bedW), tileH: Math.min(300, ws.machine.bedH), overlap: 10 });
  const info = h('div', { class: 'insp-note' });
  const save = button({ label: 'Save tiles…', icon: 'export', cls: 'btn-primary', onClick: async () => {
    const tiles = ws.tileGcode(options());
    if (!tiles.length) return;
    const note = ws.tileNote();
    const zip = tilesZip(tiles, { base: ws.app._fileBase(), ...note });
    m.close();
    const path = await platform.saveDialog({ title: 'Save tiles', defaultName: `${ws.app._fileBase()} tiles.zip`, filters: [{ name: 'ZIP archive', extensions: ['zip'] }], data: zip.data });
    if (path) toast(`Saved ${tiles.length} tile${tiles.length === 1 ? '' : 's'} to ${path}`);
  } });
  const options = () => (kind === 'laser' ? { overlap: st.overlap } : { tileW: st.tileW, tileH: st.tileH, overlap: st.overlap });
  const field = (label, key, min, max) => {
    const input = h('input', { class: 'input', type: 'number', min: +(min * u.k).toFixed(3), step: u.k === 1 ? 5 : 0.25, value: u.show(st[key]) });
    input.addEventListener('change', () => { const v = parseFloat(input.value) / u.k; if (isFinite(v)) st[key] = Math.min(max, Math.max(min, v)); input.value = u.show(st[key]); update(); });
    return h('label', { class: 'field' }, h('span', {}, `${label} (${u.name})`), input);
  };
  function update() {
    let tiles = [];
    try { tiles = ws.tileGcode(options()); } catch (err) { console.error(err); }
    clear(info).append(tiles.length
      ? `${tiles.length} tile${tiles.length === 1 ? '' : 's'}: ${tiles.map((t) => t.tile.label).join(', ')}. Letters run left to right, numbers from the front. Tiles with nothing to cut are left out.`
      : 'There is nothing to cut yet.');
    save.classList.toggle('disabled', !tiles.length);
  }
  m.body.append(
    h('div', { class: 'insp-note' }, kind === 'laser'
      ? 'For a design bigger than the laser bed. It is divided into pieces the size of the bed; after each one you slide the material along and run the next.'
      : 'For a piece bigger than the machine can reach. The job is divided into tiles; after each one you slide the material along, set X and Y zero at the next tile\'s corner, and run the next file.'),
    kind === 'laser' ? null : h('div', { class: 'row' }, field('Machine travel in X', 'tileW', 20, 5000), field('Machine travel in Y', 'tileH', 20, 5000)),
    field('Overlap between tiles', 'overlap', 0, 200),
    info,
    h('div', { class: 'insp-note' }, 'A cut that crosses from one tile to the next stops at the edge and is carried on by the next file, so line the material up carefully: mark the tile corners on it first. The .zip includes a note listing where each tile starts.'),
    h('div', { class: 'modal-actions' }, button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }), save));
  update();
  return m;
}
