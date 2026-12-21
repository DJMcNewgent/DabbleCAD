// Print check dialog: runs the analysis, shows the findings, points at them in the view and
// offers the obvious fixes.
import * as THREE from 'three';
import { h, modal, button, toast, clear } from './dom.js';
import { isDesktop } from '../platform.js';
import { analyzePrint, printNodes } from '../core/printcheck.js';
import { printerDialog, splitNodesToFit, roofSidewaysHoles } from './fitdialogs.js';
import { arrangeDialog } from './printtools.js';

const MARK = { ok: '✓', warn: '!', error: '✕' };

/** Colour the model where the print check found a problem, or look at the place. The dialog closes first. */
export async function showFinding(app, item, selectedOnly = false) {
  const ed = app.editor, mp = app.meshPanel, pr = app.printer();
  const nodes = printNodes(ed, selectedOnly).filter((n) => !n.locked);
  if (item.show === 'gap') {
    const ids = (item.ids || []).filter((id) => ed.node(id));
    ed.select(ids);
    const o = mp._overlay(ids);
    const at = new THREE.Vector3(...item.at);
    mp._marker(o, item.at, Math.max(0.6, app.viewport.unitsPerPixel(at) * 7));
    app.fit();
    toast('The red dot marks the gap. Press Esc to clear it.', 'info', 6000);
    return;
  }
  if (!nodes.length) { toast('The shapes are locked', 'warn'); return; }
  ed.select(nodes.map((n) => n.id));
  if (item.show === 'thin') {
    const min = Math.round(pr.nozzle * 2 * 100) / 100;
    await mp.showThickness(nodes, min);
    toast(`Red is thinner than ${min} mm; the red dot is the thinnest place. Press Esc to clear the colours.`, 'info', 7000);
  } else if (item.show === 'overhang') {
    await mp.showOverhangs(nodes, 45);
    toast('Red faces need support. Press Esc to clear the colours.', 'info', 6000);
  }
}

export function printCheckDialog(app, { selectedOnly = false } = {}) {
  const ed = app.editor;
  const m = modal({ title: 'Print check', width: 620 });
  const list = h('div', { class: 'pc-list' });
  const summary = h('div', { class: 'insp-note' });
  const printerLine = h('span', {});
  let last = null;

  const fixes = {
    drop: (item, result) => ({ label: 'Rest on plate', run: () => {
      const nodes = printNodes(ed, selectedOnly).filter((n) => !n.locked);
      if (!nodes.length) { toast('The shapes are locked', 'warn'); return; }
      ed.select(nodes.map((n) => n.id));
      ed.applyWorld(nodes, ed.startMatrices(nodes), new THREE.Matrix4().makeTranslation(0, 0, -result.summary.minZ));
      ed.sync(); ed.commit(); ed.emit('selection');
      run();
    } }),
    split: (item) => ({ label: 'Split to fit', title: 'Cuts the part into pieces that fit the bed, with pegs across each cut. Undo brings it back.', run: async () => {
      try {
        const res = await ed._busy(() => splitNodesToFit(app, item.ids));
        toast(`Split into ${res.pieces} pieces with ${res.pegs} peg${res.pegs === 1 ? '' : 's'}. Undo (Ctrl+Z) brings the whole part back.`, 'info', 7000);
        run();
      } catch (err) { toast(err.message || String(err), 'warn', 6000); }
    } }),
    roof: (item) => ({ label: 'Give them a roof', title: 'Turns each sideways round hole into a teardrop hole of the same size', run: async () => {
      const n = await ed._busy(() => roofSidewaysHoles(ed, item.holes));
      toast(n ? `Changed ${n} hole${n === 1 ? '' : 's'} to teardrop holes` : 'Nothing was changed', 'info', 5000);
      run();
    } }),
    arrange: () => ({ label: 'Arrange…', run: () => { m.close(); arrangeDialog(app); } }),
  };

  async function run() {
    clear(list);
    list.append(h('div', { class: 'insp-note' }, 'Checking…'));
    const pr = app.printer();
    printerLine.textContent = `${pr.bed.x} × ${pr.bed.y} × ${pr.bed.z} mm bed, ${pr.nozzle} mm nozzle, ${pr.material}, ${pr.infill}% infill`;
    const result = await ed._busy(() => analyzePrint(ed, { selectedOnly, printer: pr }));
    last = result;
    clear(list);
    for (const item of result.items) {
      const btns = [];
      if (item.show) btns.push(button({ label: 'Show', cls: 'btn-outline', title: 'Close this and show it on the model', onClick: () => { m.close(); showFinding(app, item, selectedOnly); } }));
      const fix = item.fix && fixes[item.fix] ? fixes[item.fix](item, result) : null;
      if (fix) btns.push(button({ label: fix.label, title: fix.title || '', cls: 'btn-outline', onClick: fix.run }));
      list.append(h('div', { class: 'pc-item pc-' + item.level },
        h('span', { class: 'pc-mark', 'aria-hidden': 'true' }, MARK[item.level]),
        h('div', { class: 'pc-text' }, h('b', {}, item.title), item.detail ? h('small', {}, item.detail) : null),
        btns.length ? h('div', { class: 'pc-btns' }, ...btns) : null));
    }
    const s = result.summary;
    // a piece each, so that each is found in the list of texts by itself
    const pieces = !s ? [] : [
      `${Math.round(s.triangles).toLocaleString()} triangles`,
      s.volumeCm3 !== null ? `${s.volumeCm3.toFixed(1)} cm³` : null,
      s.grams !== null ? `About ${s.grams < 10 ? s.grams.toFixed(1) : s.grams.toFixed(0)} g of ${s.material}, which is ${s.metres.toFixed(1)} m of filament, with ${s.walls} wall${s.walls === 1 ? '' : 's'} and ${s.infill}% infill` : null,
      s.grams !== null ? `${s.solidGrams.toFixed(0)} g if it were solid` : null,
    ].filter(Boolean);
    clear(summary);
    pieces.forEach((piece, i) => summary.append(i ? ' · ' : '', h('span', {}, piece)));
    const errors = result.items.filter((i) => i.level === 'error').length, warns = result.items.filter((i) => i.level === 'warn').length;
    verdict.textContent = errors ? `${errors} problem${errors > 1 ? 's' : ''} to fix before printing` : warns ? `Printable, with ${warns} thing${warns > 1 ? 's' : ''} to keep in mind` : 'Ready to print';
    verdict.className = 'pc-verdict pc-' + (errors ? 'error' : warns ? 'warn' : 'ok');
  }

  const verdict = h('div', { class: 'pc-verdict' });
  m.body.append(
    verdict, list, summary,
    h('div', { class: 'field pc-bed' }, h('span', {}, 'My printer'), h('div', { class: 'pc-bed-inputs' }, printerLine, button({ label: 'Change…', cls: 'btn-outline', onClick: () => printerDialog(app, { onDone: run }) }))),
    h('div', { class: 'insp-note' }, 'This is a quick geometric check, not a slicer. Thin-wall, overhang and plastic figures are estimates.'),
    h('div', { class: 'modal-actions' },
      button({ label: 'Check again', cls: 'btn-outline', onClick: () => run() }),
      button({ label: 'Slice…', icon: 'stats', cls: 'btn-outline', title: 'See the layers, the print time and the plastic, and save G-code', onClick: () => { m.close(); app.slice(selectedOnly); } }),
      isDesktop ? button({ label: 'Open in slicer', icon: 'export', cls: 'btn-outline', onClick: () => { m.close(); app.openInSlicer(selectedOnly); } }) : null,
      button({ label: 'Export STL', icon: 'export', cls: 'btn-primary', onClick: () => { m.close(); app.exportAs('stl', selectedOnly); } })));
  const done = run();
  return { rerun: run, close: m.close, el: m.el, done, result: () => last };
}
