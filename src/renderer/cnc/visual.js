// Visual CNC: draw on the left, watch the carved result on the right. Every shape carries its
// own cut (clear it out, or follow its outline) and depth; the toolpaths are worked out from
// those without being shown, and the 3D view is carved again after every change.
import { h, clear, button, icon, toast, modal, popupMenu, confirmDialog } from '../ui/dom.js';
import { platform } from '../platform.js';
import { original } from '../i18n.js';
import { calcInput } from '../core/expr.js';
import { LaserWorkspace } from '../laser/workspace.js';
import { deep, flatten, translate, apply, mul, walkShapes, boundsOf } from '../laser/model.js';
import * as tools from '../laser/tools.js';
import { CncWorkspace } from './workspace.js';
import { PathView3D } from './view3d.js';
import { restGroups } from './cam.js';
import { Simulator } from './sim.js';
import * as two from './twoside.js';
import { isModelName } from '../core/step.js';
import { MATERIALS, MATERIAL_GROUPS, TOOL_TYPES, recommend } from './tooldb.js';
import { toolLabel, toolKey, formatTime, POSTS, expandMoves, measure, isGcodeName } from './gcode.js';
import { numRow, selectRow, checkRow } from './ui.js';
import * as dialogs from './dialogs.js';
import { tileDialog } from '../ui/tiledialog.js';

export const CUT_MODES = [
  ['fill', 'Clear out', 'Remove everything inside the shape, down to the depth (a pocket)'],
  ['outside', 'Outside', 'Cut around the outside of the outline. At full depth this frees the shape as a part'],
  ['inside', 'Inside', 'Cut just inside the outline. At full depth this makes a hole the size of the shape'],
  ['on', 'On the line', 'Run the middle of the bit along the outline'],
  ['none', 'Do not cut', 'Leave this shape out of the job'],
];
// a picture (a height map from a 3D model, say) is carved as a relief or left alone
export const PICTURE_MODES = [
  ['relief', 'Carve as 3D relief', 'Carve the picture as a surface: bright parts stay high, dark parts are cut down to the depth'],
  ['none', 'Do not cut', 'Leave this picture out of the job'],
];
// with a detail bit in the job, which bit cuts a shape
export const BIT_CHOICES = [
  ['auto', 'Automatic'],
  ['main', 'Main bit only'],
  ['detail', 'Detail bit only'],
];
// how smooth a relief is finished: the ridge left between two passes (mm), the closest the passes ever
// get (mm), and for a flat-ended bit the share of its width it moves over
const FINISHES = { draft: { ridge: 0.05, min: 0.2, flat: 0.25 }, normal: { ridge: 0.02, min: 0.12, flat: 0.15 }, fine: { ridge: 0.008, min: 0.08, flat: 0.08 } };
const FINISH_CHOICES = [['draft', 'Draft: quickest, fine lines show'], ['normal', 'Normal'], ['fine', 'Fine: smoothest, takes longest']];
/**
 * How far apart the finishing passes of a relief are, in mm. It follows the shape of the bit's end: a
 * round end can step far and still leave a low ridge, a pointed one has to step by about its tip.
 */
export function reliefStepover(tool, finish = 'normal') {
  const q = FINISHES[finish] || FINISHES.normal, r = tool.dia / 2;
  let s;
  if (tool.type === 'ball') s = Math.sqrt(8 * r * q.ridge);
  else if (tool.type === 'vbit') s = (tool.tip || 0) + 2 * q.ridge * Math.tan((((tool.angle || 60) / 2) * Math.PI) / 180);
  else s = tool.dia * q.flat;
  return +Math.max(q.min, Math.min(tool.dia * 0.5, s)).toFixed(3);
}
// a whole part (both sides of a 3D model) is carved, or left alone
export const PART_MODES = [
  ['part', 'Carve the whole part', 'Carve the top on side A, turn the material over, and carve the underside on side B'],
  ['none', 'Do not cut', 'Leave this part out of the job'],
];
const MODE_ICON = { fill: 'cncPocket', outside: 'cncProfile', inside: 'lrect', on: 'lline', none: 'close', relief: 'cncTexture', part: 'cube' };
const faceOf = (tp) => tp.face || 'A';
const ORDER = { fill: 0, on: 1, inside: 2, outside: 3 }; // parts are cut free last
const FEED_KEYS = ['feed', 'plunge', 'rpm', 'passDepth', 'stepover'];

/** A small side view of a bit's tip, for the bit list. */
function bitPicture(tool) {
  const tip = { end: 'M9 2h10v17H9z', ball: 'M9 2h10v12a5 5 0 0 1-10 0z', drill: 'M9 2h10v13l-5 5-5-5z' }[tool.type]
    || (() => { const rise = Math.min(16, Math.max(3, 5 / Math.tan((((tool.angle || 60) / 2) * Math.PI) / 180))); return `M9 2h10v${(18 - rise).toFixed(1)}L14 20 9 ${(20 - rise).toFixed(1)}z`; })();
  return h('span', { class: 'vc-bit-pic', html: `<svg viewBox="0 0 28 22" width="34" height="27"><path d="${tip}" fill="currentColor" opacity="0.85"/></svg>` });
}

export class VisualCncWorkspace extends CncWorkspace {
  // ---------------------------------------------------------------- layout
  _build() {
    this._initCnc();
    this.mode = 'design';
    const tb = (ic, title, onClick, label) => button({ icon: ic, title, onClick, label });
    const menuBtn = (label, ic, items) => { const b = button({ icon: ic, label, title: label, onClick: () => popupMenu(items(), b) }); return b; };
    const chip = (title, onClick) => { const b = h('button', { class: 'vc-chip', type: 'button', title }); b.addEventListener('click', onClick); return b; };
    this.matBtn = chip('The material you are cutting, and its size', () => materialDialog(this));
    this.bitBtn = chip('The bit in the machine, and a second bit for fine detail if you want one', () => bitDialog(this));
    this.cutBtn = chip('Speeds and how much is cut in each pass', () => cutSettingsDialog(this));
    this.estimate = h('span', { class: 'vc-estimate' });
    this.modeSeg = h('div'); // the parent expects one; this tab has no Machine screen of its own
    this.toolbar = h('div', { class: 'toolbar laser-toolbar vc-toolbar', role: 'toolbar', 'aria-label': 'Visual CNC tools' },
      this.matBtn, this.bitBtn, this.cutBtn, h('span', { class: 'sep' }),
      tb('import', 'Import SVG, DXF, pictures, an STL or STEP model, or a G-code file (Ctrl+I)', () => this.importDialog(), 'Import'),
      tb('cncTexture', 'Carve a 3D model: as a relief from one side, or as a whole part from both sides', () => two.modelChoiceDialog(this), '3D model'),
      tb('cube', 'Bring the outline of the 3D design into the drawing', () => tools.from3D(this), 'From 3D'),
      menuBtn('Shapes', 'star', () => dialogs.SHAPES.map(([id, label]) => ({ label, onClick: () => dialogs.insertShape(this, id) }))),
      h('span', { class: 'sep' }),
      tb('undo', 'Undo (Ctrl+Z)', () => this.undo()), tb('redo', 'Redo (Ctrl+Y)', () => this.redo()),
      tb('duplicate', 'Duplicate (Ctrl+D)', () => this.duplicate()), tb('trash', 'Delete (Del)', () => this.remove()),
      menuBtn('Arrange', 'align', () => [
        { label: 'Align left', onClick: () => this.align('x', 0) }, { label: 'Align centres (vertical axis)', onClick: () => this.align('x', 0.5) }, { label: 'Align right', onClick: () => this.align('x', 1) },
        { label: 'Align top', onClick: () => this.align('y', 0) }, { label: 'Align centres (horizontal axis)', onClick: () => this.align('y', 0.5) }, { label: 'Align bottom', onClick: () => this.align('y', 1) },
        'sep',
        { label: 'Move to the centre of the material', shortcut: 'P', onClick: () => this.moveToBed(4) },
        { label: 'Fit parts onto the material (nest)', onClick: () => dialogs.nestSelection(this) },
        'sep',
        { label: 'Group', shortcut: 'Ctrl+G', onClick: () => this.group() }, { label: 'Ungroup', shortcut: 'Ctrl+U', onClick: () => this.ungroup() },
        { label: 'Weld (union)', shortcut: 'Ctrl+W', onClick: () => tools.boolean(this, 'union') },
        { label: 'Subtract (first minus the rest)', onClick: () => tools.boolean(this, 'subtract') },
        { label: 'Round corners…', onClick: () => dialogs.roundCornersDialog(this) },
        { label: 'Offset shapes…', onClick: () => tools.offsetDialog(this) },
        'sep',
        { label: 'Flip horizontal', onClick: () => this.flip('x') }, { label: 'Flip vertical', onClick: () => this.flip('y') },
        { label: 'Rotate 90° clockwise', shortcut: '.', onClick: () => this.rotate(90) },
        { label: 'Bring to front', shortcut: 'PgUp', onClick: () => this.order(1) }, { label: 'Send to back', shortcut: 'PgDn', onClick: () => this.order(-1) },
      ]),
      h('span', { class: 'spacer' }), this.estimate,
      menuBtn('More', 'list', () => [
        { label: 'Save G-code…', icon: 'export', shortcut: 'Ctrl+Shift+S', onClick: () => this.saveGcode() },
        { label: 'Save G-code as tiles (piece bigger than the machine)…', onClick: () => tileDialog(this, 'cnc') },
        { label: 'Edit as toolpaths in the CNC tab…', icon: 'cncMachine', onClick: () => this.openInCnc() },
        { label: 'Export drawing as SVG…', onClick: () => tools.exportVector(this, 'svg') },
        'sep',
        { label: 'Bits…', onClick: () => dialogs.settingsDialog(this, 'bits') },
        { label: 'Machine and G-code settings…', icon: 'settings', onClick: () => dialogs.settingsDialog(this) },
      ]),
      button({ label: 'Carve…', icon: 'play', cls: 'btn-primary vc-carve', title: 'Check the job over, then send it to the machine or save its G-code', onClick: () => carveDialog(this) }));

    this.propBar = h('div', { class: 'laser-props' });
    this.toolBtns = {};
    const toolBtn = (id, ic, title) => { const b = button({ icon: ic, title, onClick: () => this.setTool(id) }); this.toolBtns[id] = b; return b; };
    this.toolCol = h('div', { class: 'laser-tools' },
      toolBtn('select', 'select', 'Select (Esc)'), toolBtn('node', 'lnode', 'Edit nodes (`)'),
      toolBtn('line', 'lline', 'Draw lines and curves (Ctrl+L). Click for corners, drag for curves, double-click to finish.'),
      toolBtn('rect', 'lrect', 'Rectangle (Ctrl+R). Shift for a square.'), toolBtn('ellipse', 'lellipse', 'Circle or ellipse (Ctrl+E). Shift for a circle.'),
      toolBtn('polygon', 'lpolygon', 'Polygon'), toolBtn('text', 'ltext', 'Text (Ctrl+T)'),
      toolBtn('measure', 'ruler', 'Measure (Alt+M)'));

    this.canvas = h('canvas', { class: 'laser-canvas', 'aria-label': 'Material drawing area' });
    this.ctx = this.canvas.getContext('2d');
    this.coords = h('div', { class: 'laser-coords' });
    this.cutPanel = h('div', { class: 'vc-cut', role: 'group', 'aria-label': 'How the selected shape is cut' });
    // millimetres or inches, always at hand
    this.unitSeg = h('div', { class: 'segmented vc-units', role: 'group', 'aria-label': 'Units' });
    for (const [id, label, tip] of [['mm', 'mm', 'Show every size in millimetres'], ['in', 'in', 'Show every size in inches']]) {
      const b = button({ label, title: tip, onClick: () => { if (this.job.units === id) return; this.job.units = id; this.commit(); } });
      b.dataset.units = id;
      this.unitSeg.append(b);
    }
    this.wrap = h('div', { class: 'laser-canvas-wrap vc-wrap' }, this.canvas, this.coords, this.unitSeg, this.cutPanel);
    this.previewEl = h('div', { class: 'vc-preview' });
    // not shown in this tab, but the shared editor and the CNC code expect them to exist
    this.jobPanel = h('div'); this.tpPanel = h('div'); this.outPanel = h('div');
    this.layerList = h('div'); this.layerEditor = h('div'); this.palette = h('div');
    this.side = this.cutPanel;
    for (const el of [this.cutPanel]) {
      el.addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') e.stopPropagation(); });
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); this._panelDown = true; });
      el.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    }
    const up = () => { if (this._panelDown) setTimeout(() => { this._panelDown = false; if (this._panelPending) { this._panelPending = false; this._renderVisual(); } }, 60); };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    this.statusBar = h('div', { class: 'laser-status' });
    this.designRoot = h('div', { class: 'cnc-design' }, this.propBar, h('div', { class: 'laser-main vc-main' }, this.toolCol, this.wrap, this.previewEl));
    this.machineRoot = h('div');
    this.machinePanel = { setActive() {}, view: null, key() {}, loadProgram: (program) => this._toMachine(program) };
    this.root.append(this.toolbar, this.designRoot, h('div', { class: 'laser-bottom' }, this.statusBar));

    const cv = this.canvas;
    cv.addEventListener('pointerdown', (e) => this._down(e));
    cv.addEventListener('pointermove', (e) => this._move(e));
    cv.addEventListener('pointerup', (e) => this._up(e));
    cv.addEventListener('pointercancel', (e) => this._up(e));
    cv.addEventListener('dblclick', (e) => this._dblclick(e));
    cv.addEventListener('wheel', (e) => this._wheel(e), { passive: false });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setMode() {}
  _syncMode() {}
  openPreview() {}
  closePreview() {}

  setActive(on) {
    super.setActive(on);
    if (!on) return;
    this._ensurePreview();
    this.preview.view.resize();
    this._compute();
  }

  /** The 3D view is made the first time the tab is opened, and then stays up to date. */
  _ensurePreview() {
    if (this.preview) return;
    const bar = h('div', { class: 'cnc-preview-bar' });
    const host = h('div', { class: 'cnc-preview-view' });
    this.previewEl.append(bar, host);
    const view = new PathView3D(host, { antialias: this.app.settings.antialias !== false });
    view.setPathVisible(false);
    const slider = h('input', { type: 'range', min: 0, max: 1000, value: 1000, class: 'cnc-scrub', title: 'Drag to step through the job', 'aria-label': 'Step through the job' });
    const info = h('span', { class: 'cnc-preview-info' });
    const paths = h('input', { type: 'checkbox' });
    paths.addEventListener('change', () => view.setPathVisible(paths.checked));
    slider.addEventListener('input', () => this._scrub(+slider.value / 1000));
    // a whole part is carved from both sides: each side is a job of its own
    this.faceSeg = h('div', { class: 'segmented vc-faces', role: 'tablist', 'aria-label': 'Side of the material' });
    for (const [id, label, tip] of [['A', 'Side A', 'The first side: the flip pin holes, the top of the part, and every other cut'], ['B', 'Side B', 'The material turned over: the underside of the part']]) {
      const b = button({ label, title: tip, onClick: () => this.setFace(id) });
      b.dataset.face = id;
      this.faceSeg.append(b);
    }
    this.faceSeg.style.display = 'none';
    bar.append(this.faceSeg, button({ icon: 'play', title: 'Watch the job being cut from the start', onClick: () => this._play() }), slider,
      h('label', { class: 'check', title: 'Show the route the bit takes' }, paths, 'Path'),
      button({ label: 'Top', cls: 'btn-ghost', onClick: () => view.view('top') }), button({ label: '3D', cls: 'btn-ghost', onClick: () => view.view('iso') }));
    this.previewEl.append(info);
    this.preview = { open: true, view, slider, info };
    this._startPreview(true);
  }

  // ---------------------------------------------------------------- the cut on each shape
  /** The bit every cut in this job is made with. */
  bit() {
    const b = this.job.bit;
    if (b && b.dia > 0) return b;
    const ends = this.bits().filter((x) => x.type === 'end');
    return [...(ends.length ? ends : this.bits().filter((x) => x.type !== 'knife'))].sort((p, q) => Math.abs(p.dia - 3.175) - Math.abs(q.dia - 3.175))[0];
  }

  _closed(s) { return flatten(s).some((p) => p.closed && p.shape.type !== 'image'); }

  /** How a top-level shape is cut: { mode, depth (mm, never more than the material), tabs }. */
  cutOf(s) {
    const t = this.job.t;
    // a flip pin or a tab is a marker, not something to cut round
    if (s.role) return { mode: 'none', depth: 0, tabs: false, bit: 'auto', role: s.role };
    if (two.isPart(s)) {
      const c = s.cut || {};
      return { mode: c.mode === 'none' ? 'none' : 'part', depth: t, tabs: false, invert: false, bit: 'auto', finish: FINISHES[c.finish] ? c.finish : 'normal' };
    }
    if (s.type === 'image') {
      const c = s.cut || {};
      return { mode: c.mode === 'relief' ? 'relief' : 'none', depth: Math.min(t, Math.max(0, isFinite(c.depth) ? c.depth : this.defaultDepth())), tabs: false, invert: !!c.invert, bit: 'auto', finish: FINISHES[c.finish] ? c.finish : 'normal' };
    }
    const c = s.cut || {}, closed = this._closed(s);
    let mode = CUT_MODES.some((m) => m[0] === c.mode) ? c.mode : closed ? 'fill' : 'on';
    if (!closed && mode !== 'none') mode = 'on'; // an open line has no inside or outside
    const depth = Math.min(t, Math.max(0, isFinite(c.depth) ? c.depth : this.defaultDepth()));
    return { mode, depth, tabs: c.tabs !== false, bit: this.detailBit() && BIT_CHOICES.some((b) => b[0] === c.bit) ? c.bit : 'auto' };
  }

  /** The second, finer bit of a two-bit job, or null. */
  detailBit() {
    const d = this.job.detailBit;
    return d && d.dia > 0 && toolKey(d) !== toolKey(this.bit()) ? d : null;
  }

  /** The bits this job uses, in the order they go in the machine. */
  jobBits() {
    const seen = new Map();
    const face = this.face || 'A';
    for (const tp of this.doc.toolpaths) { if (faceOf(tp) !== face) continue; const c = this.computed.get(tp.id); if (c) for (const sec of c.sections) if (sec.paths.length && !seen.has(toolKey(sec.tool))) seen.set(toolKey(sec.tool), sec.tool); }
    return [...seen.values()];
  }

  defaultDepth() { const d = this.job.defaultDepth; return Math.min(this.job.t, d > 0 ? d : Math.min(3, this.job.t / 2)); }

  /** Change the cut of the selected shapes. `live` leaves the undo history alone (while a slider is dragged). */
  setCut(patch, live = false) {
    let any = false;
    for (const s of this.selected()) {
      const pic = s.type === 'image', p = { ...patch };
      // a picture is carved as a relief or not at all; a drawn shape is never a relief
      if (s.role) continue;
      if ('mode' in p && (pic ? !(two.isPart(s) ? PART_MODES : PICTURE_MODES).some((m) => m[0] === p.mode) : p.mode === 'relief' || p.mode === 'part')) delete p.mode;
      if (pic) { delete p.tabs; delete p.bit; if ('finish' in p && !FINISHES[p.finish]) delete p.finish; } else { delete p.invert; delete p.finish; }
      if (!Object.keys(p).length) continue;
      const now = this.cutOf(s);
      s.cut = pic ? { mode: now.mode, depth: now.depth, invert: now.invert, finish: now.finish, ...p } : { mode: now.mode, depth: now.depth, tabs: now.tabs, bit: now.bit, ...p };
      if ('depth' in p) s.cut.depth = Math.min(this.job.t, Math.max(0, +p.depth || 0));
      any = true;
    }
    if (!any) return;
    if (live) { this._scheduleCompute(); this.redraw(); } else this.commit();
  }

  /** The feeds and depths in use: the suggested ones, or the user's own. */
  feeds() {
    const rec = recommend(this.bit(), this.job.material, { strength: this.cfg.strength, maxFeed: this.cfg.maxFeed, maxRpm: this.cfg.maxRpm });
    const cs = this.job.cutSettings || {};
    if (cs.auto !== false) return { ...rec, auto: true };
    const out = { auto: false };
    for (const k of FEED_KEYS) out[k] = cs[k] > 0 ? cs[k] : rec[k];
    return out;
  }

  /** Turn the cuts on the shapes into toolpaths: shapes cut the same way share one. */
  _derive() {
    const j = this.job, bit = this.bit(), feeds = this.feeds();
    const detail = this.detailBit(), u = this.u;
    // the detail bit clears what the main bit leaves when it is the finer of two straight bits
    const canRest = !!detail && bit.type !== 'vbit' && detail.type !== 'vbit' && detail.type !== 'drill' && detail.dia < bit.dia - 1e-6;
    const groups = new Map();
    const want = (which, c, s, extra = {}) => {
      const through = c.depth >= j.t - 1e-6;
      const tabs = c.mode !== 'fill' && through && c.tabs;
      const key = [which, c.mode, c.depth.toFixed(3), tabs ? 1 : 0, extra.rest ? 'rest' : extra.shared ? 'shared' : ''].join('|');
      if (!groups.has(key)) groups.set(key, { which, mode: c.mode, depth: c.depth, through, tabs, ids: [], ...extra });
      groups.get(key).ids.push(s.id);
    };
    const reliefs = [], parts = [];
    for (const s of this.doc.shapes) {
      const c = this.cutOf(s);
      if (c.mode === 'none' || !(c.depth > 0.001)) continue;
      if (c.mode === 'part') { parts.push([s, c]); continue; }
      if (c.mode === 'relief') { reliefs.push([s, c]); continue; }
      if (!detail || c.bit === 'main') want('main', c, s);
      else if (c.bit === 'detail') want('detail', c, s);
      else if (c.mode === 'fill' && canRest) { want('main', c, s, { shared: true }); want('detail', c, s, { rest: true }); }
      else want('main', c, s);
    }
    const rank = { main: 0, detail: 1 }; // one bit change: everything the main bit cuts, then the detail bit
    const cuts = [...groups.entries()].sort((a, b) => rank[a[1].which] - rank[b[1].which] || ORDER[a[1].mode] - ORDER[b[1].mode] || a[1].depth - b[1].depth).map(([key, g]) => {
      const tool = g.which === 'detail' ? detail : bit;
      const type = g.mode === 'fill' ? (tool.type === 'vbit' ? 'vcarve' : 'pocket') : 'profile';
      const tp = this.newToolpath(type, g.ids);
      tp.id = 'v:' + key;
      tp.tool = deep(tool);
      tp.name = `${CUT_MODES.find((m) => m[0] === g.mode)[1]}, ${u.show(g.depth)} ${u.name}` + (detail ? (g.rest ? ' (detail bit: corners and narrow places)' : g.which === 'detail' ? ' (detail bit)' : '') : '');
      tp.depth = g.depth;
      if (g.rest) tp.restOf = bit.dia;       // only what a bit this wide cannot reach
      if (g.rest || g.shared) tp.shared = true; // the two bits cover the shape between them
      if (type === 'vcarve') { tp.flatDepth = g.depth; tp.clearTool = null; }
      if (type === 'profile') { tp.side = g.mode; tp.through = g.through; tp.tabs = { count: g.tabs ? 4 : 0, width: Math.max(6, tool.dia * 1.5), height: Math.min(2, j.t / 3) }; }
      // your own speeds are for the main bit; the detail bit keeps the suggested ones
      tp.auto = feeds.auto || g.which === 'detail';
      if (!tp.auto) for (const k of FEED_KEYS) tp[k] = feeds[k];
      return tp;
    });
    // a relief is roughed out with the main bit, then finished: with the detail bit when there is one
    const rough = [], finish = [];
    for (const [s, c] of reliefs) {
      const mk = (mode, tool, label) => {
        const tp = this.newToolpath('relief', [s.id]);
        tp.id = `v:relief|${mode}|${s.id}`;
        tp.tool = deep(tool); tp.mode = mode; tp.depth = c.depth; tp.invert = c.invert; tp.angle = 0;
        tp.name = `3D relief, ${label}, ${u.show(c.depth)} ${u.name}`;
        const own = !feeds.auto && tool === bit, rec = recommend(tool, j.material, { strength: this.cfg.strength, maxFeed: this.cfg.maxFeed, maxRpm: this.cfg.maxRpm });
        tp.auto = false;
        for (const k of FEED_KEYS) tp[k] = own ? feeds[k] : rec[k];
        return tp;
      };
      const fine = detail || bit, passDepth = feeds.passDepth;
      if (c.depth > passDepth + 1e-6 || detail) {
        const r = mk('rough', bit, 'roughing');
        r.allowance = +Math.min(0.5, c.depth * 0.2).toFixed(2);
        r.stepover = +(bit.dia * 0.4).toFixed(2);
        rough.push(r);
      }
      const f = mk('finish', fine, detail ? 'finishing (detail bit)' : 'finishing');
      f.stepover = reliefStepover(fine, c.finish);
      (detail ? finish : rough).push(f);
    }
    // a whole part: each side is roughed out and finished like a relief, from that side's own height map
    const sideB = [], pins = [];
    const lim = { strength: this.cfg.strength, maxFeed: this.cfg.maxFeed, maxRpm: this.cfg.maxRpm };
    for (const [s, c] of parts) for (const face of ['A', 'B']) {
      const mk = (mode, tool, label) => {
        const tp = this.newToolpath('relief', [s.id]);
        tp.id = `v:part|${face}|${mode}|${s.id}`;
        tp.face = face; tp.whole = true;
        tp.tool = deep(tool); tp.mode = mode; tp.depth = j.t; tp.invert = false; tp.angle = 0;
        tp.name = `Whole part, side ${face}, ${label}`;
        const own = !feeds.auto && tool === bit, rec = recommend(tool, j.material, lim);
        tp.auto = false;
        for (const k of FEED_KEYS) tp[k] = own ? feeds[k] : rec[k];
        return tp;
      };
      const fine = detail || bit;
      const r = mk('rough', bit, 'roughing');
      r.allowance = 0.5;
      r.stepover = +(bit.dia * 0.4).toFixed(2);
      const f = mk('finish', fine, detail ? 'finishing (detail bit)' : 'finishing');
      f.stepover = reliefStepover(fine, c.finish);
      if (face === 'A') { rough.push(r); (detail ? finish : rough).push(f); } else sideB.push(r, f);
    }
    // the holes for the dowels the material is turned over on: first of all, while nothing has moved
    const holes = parts.length ? two.pinHoles(this) : [];
    if (holes.length) {
      const pin = two.pinOf(this), narrow = pin.dia - bit.dia < 0.2;
      const tp = this.newToolpath(narrow ? 'drill' : 'pocket', []);
      tp.id = 'v:pins'; tp.pins = true; tp.intoBed = true; tp.through = false;
      tp.tool = deep(bit);
      tp.name = `Holes for ${holes.length} flip pin${holes.length === 1 ? '' : 's'}`;
      tp.depth = +(j.t + pin.into).toFixed(3);
      tp.auto = feeds.auto;
      if (!tp.auto) for (const k of FEED_KEYS) tp[k] = feeds[k];
      pins.push(tp);
    }
    const mainCuts = cuts.filter((tp) => toolKey(tp.tool) === toolKey(bit)), detailCuts = cuts.filter((tp) => toolKey(tp.tool) !== toolKey(bit));
    this.doc.toolpaths = [...pins, ...rough, ...mainCuts, ...finish, ...detailCuts, ...sideB];
    if (!parts.length) this.face = 'A';
  }

  /**
   * A whole part is looked at closely, walls and all, and on the usual grid a slanting wall shows as
   * steps. Its grid is as fine as about a million squares allow (a third of that on a phone or
   * tablet): 0.1 mm on a small piece of material.
   */
  _simRes(stock) {
    const base = super._simRes(stock);
    if (!this.hasPart() || this.app.settings.smoke) return base;
    const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const cell = Math.max(0.08, Math.sqrt((stock.w * stock.h) / (touch ? 300000 : 1000000)));
    return Math.max(base, Math.min(2400, Math.round(Math.max(stock.w, stock.h) / cell)));
  }

  /** Is a whole part (carved from both sides) in the job? */
  hasPart() { return this.doc.shapes.some((s) => two.isPart(s) && this.cutOf(s).mode === 'part'); }

  /** Show, and work on, one side of the material: 'A' or 'B'. */
  setFace(face) {
    const next = face === 'B' && this.hasPart() ? 'B' : 'A';
    if (next === (this.face || 'A')) return;
    this.face = next;
    this._jobTime = null;
    this._compute();
    if (this.preview) this._startPreview();
    this._renderVisual();
    this._renderStatus();
    this.redraw();
  }

  /** The job of one side: everything that is switched on for it, in cutting order. */
  program(face = this.face || 'A') {
    CncWorkspace.prototype._compute.call(this);
    const sections = [], warnings = [];
    for (const tp of this.doc.toolpaths) {
      if (!tp.enabled || faceOf(tp) !== face) continue;
      const c = this.computed.get(tp.id);
      if (!c) continue;
      sections.push(...c.sections);
      for (const w of c.warnings) warnings.push(`${tp.name}: ${w}`);
    }
    const j = this.job, u = this.u, part = this.hasPart();
    const zero = { bl: 'front left corner', br: 'front right corner', tl: 'back left corner', tr: 'back right corner', c: 'centre' }[j.xyZero];
    const notes = [`Material ${u.show(j.w)} x ${u.show(j.h)} x ${u.show(j.t)} ${u.name}`, `XY zero: ${zero}. Z zero: ${j.zZero === 'bed' ? 'machine bed' : 'top of the material'}`];
    if (part) notes.push(face === 'A' ? 'Side A of a part carved from both sides. Run this first.' : `Side B: the material is turned over ${two.flipOf(this) === 'x' ? 'left to right' : 'front to back'} onto the flip pins. XY zero stays where it was.`);
    return { name: (this.app.editor.doc.name || 'Job') + (part ? ` - side ${face}` : ''), sections, warnings, notes };
  }

  _gcodeBase() { return this.app._fileBase() + (this.hasPart() ? ` - side ${this.face || 'A'}` : ''); }

  _keyFor(tp, res) {
    const key = super._keyFor(tp, res);
    if (tp.pins) return key + '|' + JSON.stringify([two.pinOf(this), two.pinHoles(this).map((p) => p.at)]);
    if (!tp.whole) return key;
    const s = this.doc.shapes.find((x) => x.id === tp.shapes[0]);
    return key + '|' + JSON.stringify([two.flipOf(this), two.tabOf(this), two.moatWidth(this), s ? two.tabPoints(this, s) : null]);
  }

  /** A detail-bit pocket works on what the main bit could not reach, not on the whole shape. */
  geomFor(tp, res) {
    if (tp.pins) {
      const r = two.pinOf(this).dia / 2;
      return { heightmap: null, groups: two.pinHoles(this).map((hole) => { const c = this.toJob(hole.at), pts = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); } return [{ closed: true, pts }]; }) };
    }
    if (tp.whole) {
      const s = this.doc.shapes.find((x) => x.id === tp.shapes[0]);
      return { groups: [], heightmap: s && two.isPart(s) ? two.partHeightmap(this, s, faceOf(tp), res) : null };
    }
    const g = super.geomFor(tp, res);
    if (tp.restOf > 0 && g.groups.length) g.groups = restGroups(g.groups, tp.restOf / 2, tp.tool.dia / 2);
    return g;
  }

  _compute() {
    this._derive();
    const changed = super._compute();
    // a different piece of material is a different picture even when no cut changed
    const stockKey = JSON.stringify([this.stock(), this.job.material]);
    if (stockKey !== this._stockKey) { this._stockKey = stockKey; if (!changed && this.preview) this._startPreview(); }
    // one estimate for the whole job, travel between cuts included, so every place that shows it agrees
    if (changed || this._jobTime == null) {
      const face = this.face || 'A';
      const sections = this.doc.toolpaths.filter((tp) => faceOf(tp) === face).flatMap((tp) => (this.computed.get(tp.id) || { sections: [] }).sections);
      this._jobTime = sections.length ? measure(expandMoves({ sections }, this.outOpts()), this.outOpts()).time : 0;
    }
    this._renderEstimate();
    this._renderStatus();
    return changed;
  }

  load(doc) {
    this.face = 'A'; this._under = null; this._partCache = null; this._partMesh = null;
    super.load(doc);
    if (this.preview) { this._stockKey = null; this._compute(); this._startPreview(true); }
  }

  /** Total cutting time and anything that needs a look, from the worked-out toolpaths. */
  summary() {
    const warnings = [], face = this.face || 'A', mine = this.doc.toolpaths.filter((tp) => faceOf(tp) === face);
    for (const tp of mine) { const c = this.computed.get(tp.id); if (c) warnings.push(...c.warnings); }
    warnings.push(...two.partWarnings(this));
    return { time: this._jobTime || 0, warnings: [...new Set(warnings)], cuts: mine.length };
  }

  /**
   * With a whole part in the job, the 3D view shows the other side of the material as well, as it is
   * when that side's job is done: the part is seen whole. That side is worked out in the background.
   */
  _startPreview(resetView = false) {
    if (this.preview) { this.preview.finKey = null; this.preview.infoBase = null; }
    super._startPreview(resetView);
    const pv = this.preview;
    pv.infoBase = original(pv.info);
    cancelAnimationFrame(this._underRaf);
    if (this.faceSeg) {
      const part = this.hasPart();
      this.faceSeg.style.display = part ? '' : 'none';
      for (const b of this.faceSeg.children) b.classList.toggle('active', b.dataset.face === (this.face || 'A'));
    }
    // a carved form is lit from its own shape: the wall smoothing that suits outlines makes it ragged
    pv.sim.soft = this.hasPart();
    if (pv.sim.soft) pv.view.setSurface(pv.sim);
    // side A is the material with only side A carved: nothing can be cut underneath it yet. Side B is
    // the piece turned over, with side A already done below: the finished part.
    if (!this.hasPart() || (this.face || 'A') === 'A') { this._under = null; pv.view.setUnder(null); return; }
    const other = 'A', stock = this.stock(), flip = two.flipOf(this);
    const key = JSON.stringify([other, flip, stock, pv.sim.nx, pv.sim.ny]) + this.doc.toolpaths.filter((tp) => faceOf(tp) === other).map((tp) => (this.computed.get(tp.id) || {}).key).join('#');
    if (this._under && this._under.key === key && this._under.ready) { pv.view.setUnder(this._under.sim, flip); pv.view.setSurface(pv.sim); return; }
    const prog = this.program(other), events = expandMoves(prog, this.outOpts());
    const sim = new Simulator(stock, Math.max(stock.w, stock.h) / pv.sim.cell);
    sim.soft = true;
    const u = this._under = { key, sim, ready: false };
    pv.view.setUnder(null);
    const per = Math.max(4000, Math.ceil(events.length / 16));
    const step = () => {
      if (this._under !== u) return;
      sim.run(events, prog.sections, Math.min(events.length, sim.done + per));
      if (sim.done < events.length) { this._underRaf = requestAnimationFrame(step); return; }
      u.ready = true;
      if (this.preview) { this.preview.view.setUnder(sim, flip); this.preview.view.setSurface(this.preview.sim); }
    };
    step();
  }

  /**
   * When a side of a whole part has been carved to the end, the 3D view draws the finished piece from
   * the design itself: the part as its model and the frame along smooth lines. While the job is played
   * or the slider is part-way, it shows the simulated cutting.
   */
  _previewShown(pv) {
    const done = pv.sim.done >= pv.events.length;
    let on = false;
    if (done && this.hasPart()) {
      const key = this.face || 'A';
      if (pv.finKey !== key) {
        pv.finKey = key;
        let spec = null;
        // (anything else that is cut in the same job is only in the simulation)
        if (this.doc.toolpaths.every((tp) => !tp.enabled || /^v:(part|pins)/.test(tp.id))) { try { spec = two.finishedSpec(this, key); } catch (err) { console.warn(err); } }
        pv.view.setFinished(spec);
        pv.finOk = !!spec;
      }
      on = !!pv.finOk;
    }
    pv.view.showFinished(on);
    if (pv.infoBase != null) { const text = pv.infoBase + (on ? ' · the finished piece, drawn from the model' : ''); if (original(pv.info) !== text) pv.info.textContent = text; }
  }

  // ---------------------------------------------------------------- panels
  _renderLayers() {
    if (this._visTimer) return;
    this._visTimer = setTimeout(() => { this._visTimer = null; if (!this.active) return; if (this._panelDown) { this._panelPending = true; return; } this._renderVisual(); }, 0);
  }

  _renderEstimate() {
    if (!this.estimate) return;
    const s = this.summary();
    clear(this.estimate).append(s.cuts ? `About ${formatTime(s.time)}` : 'Nothing to cut yet');
    if (s.warnings.length) this.estimate.append(h('span', { class: 'cnc-warn', title: s.warnings.join('\n') }, '!'));
  }

  _renderVisual() {
    const j = this.job, u = this.u, mat = MATERIALS[j.material] || MATERIALS.softwood, bit = this.bit(), feeds = this.feeds();
    clear(this.matBtn).append(h('span', { class: 'vc-swatch', style: { background: mat.color } }), h('span', { class: 'vc-chip-text' }, h('b', {}, mat.name), h('small', {}, `${u.show(j.w)} × ${u.show(j.h)} × ${u.show(j.t)} ${u.name}`)));
    const fine = this.detailBit();
    clear(this.bitBtn).append(bitPicture(bit), h('span', { class: 'vc-chip-text' }, h('b', {}, fine ? 'Bits' : 'Bit'), h('small', {}, toolLabel(bit, j.units) + (fine ? ' + ' + toolLabel(fine, j.units) : ''))));
    clear(this.cutBtn).append(icon('stats', 18), h('span', { class: 'vc-chip-text' }, h('b', {}, feeds.auto ? 'Automatic speeds' : 'Your own speeds'), h('small', {}, `${u.feed(feeds.feed)} ${u.feedName} · ${u.show(feeds.passDepth)} ${u.name} a pass`)));
    this._renderEstimate();

    // the card over the drawing: how the selected shapes are cut
    const p = clear(this.cutPanel);
    const sel = this.selected(), pics = sel.length > 0 && sel.every((s) => s.type === 'image');
    if (sel.length && sel.every((s) => s.role)) { p.classList.remove('empty'); return this._markerCard(p, sel); }
    if (sel.length === 1 && two.isPart(sel[0])) { p.classList.remove('empty'); return this._partCard(p, sel[0]); }
    const list = pics ? sel : sel.filter((s) => s.type !== 'image');
    if (!list.length) {
      p.classList.add('empty');
      p.append(h('div', { class: 'vc-cut-hint' }, this.doc.shapes.length ? 'Select a shape to choose how deep it is cut.' : 'Draw a shape with the tools on the left, import a drawing, or bring in a 3D model. The 3D view shows what will be carved.'));
      return;
    }
    p.classList.remove('empty');
    const cut = this.cutOf(list[0]), closed = list.some((s) => this._closed(s));
    const modes = h('div', { class: 'vc-modes', role: 'radiogroup', 'aria-label': 'Kind of cut' });
    for (const [id, label, tip] of pics ? PICTURE_MODES : CUT_MODES) {
      if (!pics && !closed && id !== 'on' && id !== 'none') continue;
      const b = h('button', { class: 'vc-mode' + (cut.mode === id ? ' on' : ''), type: 'button', title: tip, role: 'radio', 'aria-checked': cut.mode === id ? 'true' : 'false' }, icon(MODE_ICON[id], 18), h('span', {}, label));
      b.dataset.mode = id;
      b.addEventListener('click', () => this.setCut({ mode: id }));
      modes.append(b);
    }
    p.append(h('div', { class: 'vc-cut-title' }, pics ? (list.length === 1 ? 'Picture' : `${list.length} pictures`) : list.length === 1 ? 'Cut' : `Cut (${list.length} shapes)`), modes);
    if (cut.mode === 'none') return;

    const step = u.inch ? 0.005 * 25.4 : 0.1;
    const range = h('input', { type: 'range', min: 0, max: j.t, step, value: cut.depth, 'aria-label': 'Depth of cut' });
    const num = calcInput(h('input', { class: 'input', type: 'number', value: u.show(cut.depth), 'aria-label': `Depth of cut in ${u.name}` }));
    num.dataset.key = 'vc-depth';
    const fill = h('i', {});
    const gauge = h('div', { class: 'vc-gauge', title: 'The material from the side: the dark part is cut away' }, fill);
    const passes = h('div', { class: 'insp-note' });
    const show = (d) => {
      fill.style.height = Math.round((d / j.t) * 100) + '%';
      const n = d > 0 ? Math.max(1, Math.ceil(d / feeds.passDepth - 1e-6)) : 0;
      passes.textContent = !n ? 'Depth 0: this shape is not cut.' : d >= j.t - 1e-6 ? `All the way through, in ${n} pass${n === 1 ? '' : 'es'}.` : `${n} pass${n === 1 ? '' : 'es'} of up to ${u.show(feeds.passDepth)} ${u.name}.`;
    };
    range.addEventListener('input', () => { const d = +range.value; num.value = u.show(d); show(d); this.setCut({ depth: d }, true); });
    range.addEventListener('change', () => this.setCut({ depth: +range.value }));
    num.addEventListener('change', () => { const v = parseFloat(num.value); if (isFinite(v)) this.setCut({ depth: v / u.k }); else num.value = u.show(cut.depth); });
    show(cut.depth);
    p.append(h('div', { class: 'vc-depth' }, gauge, h('div', { class: 'vc-depth-main' },
      h('div', { class: 'vc-depth-row' }, h('span', {}, 'Depth'), num, h('em', {}, u.name)), range,
      h('div', { class: 'vc-depth-row' }, button({ label: 'Half', cls: 'btn-ghost', onClick: () => this.setCut({ depth: j.t / 2 }) }), button({ label: 'All the way through', cls: 'btn-ghost', onClick: () => this.setCut({ depth: j.t }) })))), passes);
    const fineBit = this.detailBit();
    if (pics) {
      const last = fineBit || bit, step = reliefStepover(last, cut.finish);
      const advice = last.type === 'ball' ? '' : last.type === 'vbit'
        ? ' A pointed bit has to pass very close together, so this takes long and fine lines can still show. A ball-nose bit (a tapered one for small detail) gives a smoother surface in less time.'
        : ' A flat-ended bit leaves small steps on slopes. A ball-nose bit gives a smooth surface.';
      p.append(checkRow('Dark is high', cut.invert, (v) => this.setCut({ invert: v }), 'Normally the bright parts of the picture stay high and the dark parts are cut deep. Tick this to swap them.'),
        selectRow('Surface', cut.finish, FINISH_CHOICES, (v) => this.setCut({ finish: v }), { key: 'vc-finish', title: 'How close together the finishing passes are: closer is smoother and takes longer' }),
        h('div', { class: 'insp-note' }, (fineBit ? `Roughed out with the ${toolLabel(bit, j.units)}, then finished with the ${toolLabel(fineBit, j.units)}` : `Finished with the ${toolLabel(bit, j.units)}`) + `, passes ${u.show(step)} ${u.name} apart.` + advice
          + (fineBit ? '' : ' Add a detail bit (the Bit button) to rough with a big bit and finish with a fine one.')));
      const one = sel.length === 1 ? sel[0] : null;
      if (one && (one.model || (this._modelRaw && this._modelRaw.has(one.id)))) {
        const b = button({ label: 'Edit model settings…', icon: 'cncTexture', cls: 'btn-outline', title: 'Open the Depth Map Studio again: levels, smoothing, background, size, and for a 3D model the side it is seen from', onClick: () => this.editModel(one) });
        b.dataset.key = 'vc-edit-model';
        p.append(b);
      }
      return;
    }
    if (fineBit) {
      const names = { auto: cut.mode === 'fill' ? 'Automatic: main bit, then the detail bit where it does not fit' : 'Automatic: main bit', main: `Main bit only: ${toolLabel(bit, j.units)}`, detail: `Detail bit only: ${toolLabel(fineBit, j.units)}` };
      p.append(selectRow('Bit', cut.bit, BIT_CHOICES.map(([id]) => [id, names[id]]), (v) => this.setCut({ bit: v }), { key: 'vc-bit', title: 'Which of the two bits cuts this shape' }));
    }
    if (cut.mode !== 'fill' && cut.depth >= j.t - 1e-6) p.append(checkRow('Leave tabs', cut.tabs, (v) => this.setCut({ tabs: v }), 'Four small bridges are left at the bottom of the cut so the piece cannot come loose and catch the bit. Snap them off afterwards.'));
    if (cut.mode === 'fill' && (cut.bit === 'detail' && fineBit ? fineBit : bit).type === 'vbit') p.append(h('div', { class: 'insp-note' }, 'With a V-bit, a cleared shape is V-carved: sharp corners, sloping walls.'));
  }

  /** The card of a whole part: its size in the material, the turn, the tabs and the flip pins. */
  _partCard(p, s) {
    const j = this.job, u = this.u, cut = this.cutOf(s), info = two.partInfo(this, s);
    const show1 = (mm) => u.show(Math.round(mm * 10) / 10);
    const modes = h('div', { class: 'vc-modes', role: 'radiogroup', 'aria-label': 'Kind of cut' });
    for (const [id, label, tip] of PART_MODES) {
      const b = h('button', { class: 'vc-mode' + (cut.mode === id ? ' on' : ''), type: 'button', title: tip, role: 'radio', 'aria-checked': cut.mode === id ? 'true' : 'false' }, icon(MODE_ICON[id], 18), h('span', {}, label));
      b.dataset.mode = id;
      b.addEventListener('click', () => this.setCut({ mode: id }));
      modes.append(b);
    }
    p.append(h('div', { class: 'vc-cut-title' }, 'Whole part'), modes);
    if (cut.mode === 'none') return;
    const len = { unit: u.name, k: u.k, dp: u.dp, step: u.inch ? 0.01 : 0.5 };
    const tab = two.tabOf(this), pin = two.pinOf(this), tabs = two.tabPoints(this, s).length, holes = two.pinHoles(this).length;
    const setJob = (key, field) => (v) => { j[key] = { ...(key === 'pin' ? pin : tab), [field]: v }; two.resizeMarkers(this); this.commit(); };
    const addMarker = (role) => {
      const b = boundsOf([s]);
      const at = role === 'tab' ? [b.x1, b.y0 + b.h * (0.2 + 0.15 * (tabs % 4))] : [Math.min(j.w - pin.dia, b.x1 + 14 + pin.dia), Math.max(pin.dia, b.y0 - 6)];
      const m = two.makeMarker(this, role, at);
      this.doc.shapes.push(m);
      this.sel = [m.id];
      this.commit();
    };
    const fineBit = this.detailBit(), bit = this.bit();
    const addTab = button({ label: 'Add a tab', icon: 'plus', cls: 'btn-outline', title: 'Puts an orange dot beside the part. Drag it to where the bridge should be: it goes to the nearest point of the outline.', onClick: () => addMarker('tab') });
    addTab.dataset.key = 'vc-add-tab';
    const addPin = button({ label: 'Add a flip pin', icon: 'plus', cls: 'btn-outline', title: 'Puts a pink circle on the material. Drag it clear of the part.', onClick: () => addMarker('pin') });
    addPin.dataset.key = 'vc-add-pin';
    p.append(
      h('div', { class: 'insp-note' }, `${show1(info.w)} × ${show1(info.h)} ${u.name}, ${show1(info.Hm)} ${u.name} thick, in ${u.show(j.t)} ${u.name} material. `
        + (info.fits ? (info.zoff > 0.05 ? `${show1(info.zoff)} ${u.name} is cut away above and below it.` : 'It uses the whole thickness.') : 'It is too thick for this material: make it smaller.')
        + (info.fits && info.zoff > Math.max(3, info.Hm * 0.25) ? ` Material nearer ${show1(Math.ceil(info.Hm + 1))} ${u.name} thick would be much quicker to carve, and the part would not sit at the bottom of a deep pit.` : '')),
      selectRow('Surface', cut.finish, FINISH_CHOICES, (v) => this.setCut({ finish: v }), { key: 'vc-finish', title: 'How close together the finishing passes are: closer is smoother and takes longer' }),
      h('div', { class: 'insp-note' }, (fineBit ? `Each side is roughed out with the ${toolLabel(bit, j.units)}, then finished with the ${toolLabel(fineBit, j.units)}.` : `Each side is roughed out and finished with the ${toolLabel(bit, j.units)}.`) + (((fineBit || bit).type === 'ball') ? '' : ' A flat bit leaves sloping and rounded faces in small steps, to sand off afterwards: choose a ball-nose bit as the detail bit for a smooth surface.')
        + (two.partMeshOf(this, s) ? '' : ' Bring the model in again to see the finished piece drawn smooth in the 3D view.')),
      selectRow('Turn the material over', two.flipOf(this), two.FLIPS, (v) => { j.flip = v; this.commit(); }, { key: 'vc-flip', title: 'How you turn the piece over between side A and side B. The pink line in the drawing is the line it turns about.' }),
      h('div', { class: 'le-sub' }, `Tabs (${tabs})`),
      h('div', { class: 'insp-note' }, 'Small bridges that hold the part in the material until both sides are cut. Each orange dot is one: drag it, delete it, or add more. Cut them through and sand them off afterwards.'),
      numRow('Tab width', tab.w, setJob('tab', 'w'), { ...len, min: 2, max: 60, key: 'vc-tab-w' }),
      numRow('Tab thickness', tab.t, setJob('tab', 't'), { ...len, min: 0.5, max: j.t, key: 'vc-tab-t' }),
      addTab,
      h('div', { class: 'le-sub' }, `Flip pins (${holes} hole${holes === 1 ? '' : 's'})`),
      h('div', { class: 'insp-note' }, 'Side A drills a hole for each pin, through the material and into the board under it. Push dowels in, and after the turn the piece drops back onto them in the same place. A pin away from the pink line gets a twin across it (the dashed circle).'),
      numRow('Dowel diameter', pin.dia, setJob('pin', 'dia'), { ...len, min: 1, max: 30, key: 'vc-pin-dia' }),
      numRow('Depth into the board below', pin.into, setJob('pin', 'into'), { ...len, min: 0, max: 40, key: 'vc-pin-into' }),
      addPin,
      ...two.partWarnings(this).map((w) => h('div', { class: 'cnc-note-warn' }, w)),
      h('div', { class: 'insp-note' }, 'Side A and Side B, above the 3D view, switch between the two jobs. Carve… and Save G-code work on the side that is showing.'));
  }

  /** The card of flip pins or tabs that are selected. */
  _markerCard(p, sel) {
    const pinSel = sel.every((s) => s.role === 'pin'), tabSel = sel.every((s) => s.role === 'tab');
    p.append(h('div', { class: 'vc-cut-title' }, pinSel ? (sel.length === 1 ? 'Flip pin' : `${sel.length} flip pins`) : tabSel ? (sel.length === 1 ? 'Tab' : `${sel.length} tabs`) : 'Flip pins and tabs'),
      h('div', { class: 'insp-note' }, pinSel
        ? 'A hole for a dowel, drilled on side A through the material and into the board under it. Drag it to a place clear of the part. Its twin across the pink line (the dashed circle) is drilled too, so the turned piece fits the same dowels.'
        : tabSel ? 'A small bridge that holds the part in the material. Drag it: it goes to the point of the part\'s outline nearest to the dot.'
          : 'Drag these where you want them.'),
      h('div', { class: 'insp-note' }, 'Delete removes it, Duplicate makes another. Sizes are set on the card of the part.'));
  }

  /** A flip pin or a tab is picked anywhere on its dot (and a little round it), and before the part it lies on. */
  hit(pt) {
    const reach = 9 / this.view.scale;
    let best = null, bd = Infinity;
    for (const s of this.doc.shapes) {
      if (!s.role || this.layerLocked(s)) continue;
      const b = boundsOf([s]), d = Math.hypot(pt[0] - (b.x0 + b.x1) / 2, pt[1] - (b.y0 + b.y1) / 2);
      if (d <= Math.max(reach, Math.max(b.w, b.h) / 2 + 3 / this.view.scale) && d < bd) { bd = d; best = s; }
    }
    return best || super.hit(pt);
  }

  _drawNodes(ctx, C) {
    two.drawPartExtras(this, ctx);
    super._drawNodes(ctx, C);
  }

  /** A 3D model that is imported can be a relief or a whole part: ask which. */
  _importModel(files) {
    const isModel = (f) => isModelName(f.name);
    const model = files.find(isModel);
    if (model) this.modelChoice = two.modelChoiceDialog(this, model);
    return files.filter((f) => !isModel(f));
  }

  _renderStatus() {
    if (this.unitSeg) for (const b of this.unitSeg.children) b.classList.toggle('active', b.dataset.units === (this.job.units === 'in' ? 'in' : 'mm'));
    const n = this.doc.shapes.filter((x) => !x.role).length, j = this.job, u = this.u, s = this.summary();
    this.statusBar.textContent = (this.hasPart() ? `Side ${this.face || 'A'} · ` : '') + `${n} shape${n === 1 ? '' : 's'} · ${s.cuts} cut${s.cuts === 1 ? '' : 's'} · ${toolLabel(this.bit(), j.units)} in ${(MATERIALS[j.material] || MATERIALS.softwood).name} · material ${u.show(j.w)} × ${u.show(j.h)} × ${u.show(j.t)} ${u.name}`;
  }

  // ---------------------------------------------------------------- drawing
  _drawToolpaths() {}

  /** Shapes are shaded by how deep they are cut: the darker, the deeper. */
  _drawShape(ctx, s, selected, C, parent) {
    if (!parent) this._cutNow = this.cutOf(s);
    const cut = this._cutNow;
    if (s.type !== 'group' && s.type !== 'image' && cut && cut.mode !== 'none' && cut.depth > 0.001) {
      const f = Math.min(1, cut.depth / this.job.t), light = document.documentElement.dataset.theme === 'light';
      const from = light ? [201, 206, 214] : [174, 182, 194], to = light ? [29, 33, 40] : [5, 6, 10];
      const shade = `rgb(${from.map((v, i) => Math.round(v + (to[i] - v) * f)).join(',')})`;
      ctx.beginPath();
      for (const p of flatten(s, parent || undefined)) {
        for (let i = 0; i < p.pts.length; i++) { const q = this.toScreen(p.pts[i]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
        if (p.closed) ctx.closePath();
      }
      if (cut.mode === 'fill') { ctx.fillStyle = shade; ctx.fill('evenodd'); }
      else { ctx.strokeStyle = shade; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, this.bit().dia * this.view.scale); ctx.stroke(); }
    }
    super._drawShape(ctx, s, selected, C, parent);
  }

  themeChanged() { if (this.preview) this.preview.view.setTheme(); this.redraw(); }

  importData(files) {
    const g = files.find((f) => isGcodeName(f.name));
    if (g) this.openGcodeFile(g);
    const rest = this._importModel(files.filter((f) => !isGcodeName(f.name)));
    return rest.length ? tools.importFiles(this, rest) : undefined;
  }
  /** A G-code file is run from the Machine screen of the CNC tab. */
  _openProgram(program) { this._toMachine(program); }
  _gcodeRun(program) {
    return { label: 'Open it in the CNC tab', note: 'Open it in the CNC tab to look at the path on its Machine screen and run the file as it is.', action: () => this._openProgram(program) };
  }

  /** A height map from the Depth Map Studio arrives ready to carve, in the middle of the material. */
  prepareHeightMap(shape) {
    const j = this.job, k = Math.min(1, (j.w * 0.9) / shape.w, (j.h * 0.9) / shape.h);
    if (k < 1) { shape.w *= k; shape.h *= k; }
    // the material lies from (0, 0) to (width, height) in the drawing
    shape.m = translate((j.w - shape.w) / 2, (j.h - shape.h) / 2);
    shape.cut = { mode: 'relief', depth: +Math.min(j.t * 0.6, Math.max(this.defaultDepth(), 5)).toFixed(2), invert: false, finish: 'normal' };
  }

  /** The model a height picture was made from, kept while the app is open so its view can still be changed. */
  keepModelSource(id, raw) { (this._modelRaw || (this._modelRaw = new Map())).set(id, raw); }

  /** Open the Depth Map Studio again on a height picture, with the settings it was made with. */
  editModel(shape) {
    const raw = this._modelRaw ? this._modelRaw.get(shape.id) : null;
    if (!raw && !(shape.model && shape.model.data)) return toast('The settings of this picture were not kept. Open the model again with the 3D model button.', 'warn', 6000);
    this.modelStudio = this.openModelStudio(null, { edit: { shape, raw } });
    return this.modelStudio;
  }

  /** The Depth Map Studio hands back a height picture that was edited: it takes the place of the old one, where it lies. */
  updateHeightMap(id, { src, img, pw, ph, widthMM, model }) {
    let s = null;
    walkShapes(this.doc.shapes, (x) => { if (x.id === id) s = x; });
    if (!s) return false;
    const before = apply(s.m, [s.w / 2, s.h / 2]);
    const w = widthMM > 0 && Math.abs(widthMM - s.w) > 0.005 ? widthMM : s.w;
    s.src = src; s.pw = pw; s.ph = ph; s.model = model; s.rev = (s.rev || 0) + 1;
    s.w = w; s.h = (w * ph) / pw;
    const after = apply(s.m, [s.w / 2, s.h / 2]);
    s.m = mul(translate(before[0] - after[0], before[1] - after[1]), s.m);
    img._rev = s.rev;
    this.images.set(id, img);
    this.commit();
    return true;
  }
  heightMapNote() { return 'Added as a 3D relief. Select it to set how deep it is carved.'; }

  // ---------------------------------------------------------------- output
  gcode(silent = false) {
    this._compute();
    return super.gcode(silent);
  }

  /** A job with two bits is saved as one file for each bit, in the order they are used. */
  saveGcode() { return super.saveGcode(true); }

  /** The Machine screen traces a job from here round a box: the two sides of a whole part are not drawings it could follow. */
  traceLines() { return null; }

  /** Hand the job to the Machine screen of the CNC tab, which owns the connection to the router. */
  _toMachine(program) {
    const cnc = this.app.cnc;
    cnc.machinePanel.loadProgram(program);
    this.app.setViewMode('cnc');
    cnc.setMode('machine');
  }

  /** Copy the drawing and its worked-out toolpaths into the CNC tab, for the settings this tab does not show. */
  async openInCnc() {
    const cnc = this.app.cnc;
    if (this.hasPart()) return toast('A whole part is carved from both sides, which the CNC tab cannot do. Carve it from here.', 'warn', 6000);
    const has = cnc.doc.shapes.length || cnc.doc.toolpaths.length;
    if (has && !(await confirmDialog('Replace the CNC drawing?', 'The CNC tab already has a drawing. It will be replaced by this one, with a toolpath for each kind of cut. You can undo this from Version history.', 'Replace'))) return;
    this._derive();
    const copy = deep(this.doc);
    copy.toolpaths.forEach((tp, i) => { tp.id = 'tp' + Date.now().toString(36) + i; });
    cnc.load(copy);
    this.app._markDirty();
    this.app.setViewMode('cnc');
    toast('Copied to the CNC tab. Changes made there stay there.');
  }

  // ---------------------------------------------------------------- menus and keys
  _contextMenu(e) {
    const raw = this.toBed(e), s = this.hit(raw);
    if (s && !this.sel.includes(s.id)) this.select([s.id]);
    const n = this.sel.length, cut = n ? this.cutOf(this.selected()[0]) : null;
    popupMenu([
      ...CUT_MODES.map(([id, label]) => ({ label, icon: MODE_ICON[id], disabled: !n, checked: !!cut && cut.mode === id, onClick: () => this.setCut({ mode: id }) })), 'sep',
      { label: 'Cut all the way through', disabled: !n, onClick: () => this.setCut({ depth: this.job.t }) }, 'sep',
      { label: 'Copy', shortcut: 'Ctrl+C', disabled: !n, onClick: () => this.copy() }, { label: 'Paste', shortcut: 'Ctrl+V', disabled: !this.clipboard, onClick: () => this.paste() },
      { label: 'Duplicate', shortcut: 'Ctrl+D', disabled: !n, onClick: () => this.duplicate() }, { label: 'Delete', shortcut: 'Del', disabled: !n, onClick: () => this.remove() }, 'sep',
      { label: 'Edit nodes', disabled: n !== 1, onClick: () => this.setTool('node') },
      { label: 'Zoom to the material', onClick: () => this.zoomToBed() }, { label: 'Select all', shortcut: 'Ctrl+A', onClick: () => this.selectAll() },
    ], { x: e.clientX, y: e.clientY });
  }

  _key(e) {
    if (!this.active) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    if (document.querySelector('.modal-backdrop') || this.app.dashboard.isOpen) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && k === 's') { e.preventDefault(); e.stopPropagation(); this.saveGcode(); return; }
    // the drawing keys of the shared editor; the CNC tab's own handling is for its preview and Machine screen
    LaserWorkspace.prototype._key.call(this, e);
  }
}

// ---------------------------------------------------------------- dialogs
const quiet = (el) => el.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
const limits = (ws) => ({ strength: ws.cfg.strength, maxFeed: ws.cfg.maxFeed, maxRpm: ws.cfg.maxRpm });

/** What a material and a bit mean in practice, as one line. */
export function effectLine(ws, bit, materialKey) {
  const u = ws.u, r = recommend(bit, materialKey, limits(ws));
  return `${u.feed(r.feed)} ${u.feedName} · ${u.show(r.passDepth)} ${u.name} a pass · ${r.rpm.toLocaleString()} RPM`;
}

/** Choose the material and its size; add, change or remove materials of your own. */
export function materialDialog(ws) {
  const m = modal({ title: 'Material', width: 720 });
  quiet(m.body);
  const j = ws.job;
  const body = h('div', {});
  m.body.append(body);
  const custom = () => deep(ws.cfg.materials || {});

  const editor = (key) => {
    const src = key ? custom()[key] : { name: '', color: '#cdb893', feed: 1200, doc: 0.4, rpm: 16000, plunge: 0.3, note: '' };
    const draft = { ...src };
    const u = ws.u;
    const name = h('input', { class: 'input', type: 'text', value: draft.name, placeholder: 'For example: Red oak offcuts', maxLength: 40 });
    name.addEventListener('input', () => { draft.name = name.value; });
    const color = h('input', { type: 'color', value: draft.color });
    color.addEventListener('input', () => { draft.color = color.value; });
    clear(body).append(h('div', { class: 'le-sub' }, key ? 'Change your material' : 'A material of your own'),
      h('label', { class: 'le-row' }, h('span', {}, 'Name'), name),
      h('label', { class: 'le-row' }, h('span', {}, 'Colour in the 3D view'), color),
      numRow('Feed rate with a 6 mm bit', draft.feed, (v) => { draft.feed = v; }, { unit: u.feedName, k: u.k, dp: u.inch ? 1 : 0, min: 20, max: 20000, step: 50, title: 'How fast a 6 mm (1/4 inch) two-flute bit moves through it. Other bits are scaled from this.' }),
      numRow('Depth of each pass', draft.doc * 100, (v) => { draft.doc = v / 100; }, { unit: '% of the bit width', min: 1, max: 300, step: 5, dp: 0, title: 'A 6 mm bit at 50% cuts 3 mm deeper on each pass' }),
      numRow('Spindle speed', draft.rpm, (v) => { draft.rpm = v; }, { unit: 'RPM', min: 1000, max: 60000, step: 500, dp: 0 }),
      numRow('Plunge rate', draft.plunge * 100, (v) => { draft.plunge = v / 100; }, { unit: '% of the feed rate', min: 5, max: 100, step: 5, dp: 0 }),
      h('div', { class: 'insp-note' }, 'Not sure? Start from the nearest standard material, cut a test piece, and raise the feed rate until the cut sounds and looks right.'),
      h('div', { class: 'modal-actions' },
        button({ label: 'Go back', cls: 'btn-outline', onClick: list }),
        button({ label: key ? 'Save' : 'Add material', cls: 'btn-primary', onClick: () => {
          if (!draft.name.trim()) { toast('Give the material a name', 'warn'); return; }
          const all = custom(), id = key || 'my' + Date.now().toString(36);
          all[id] = { ...draft, name: draft.name.trim() };
          ws.saveCfg({ materials: all });
          j.material = id;
          ws.commit();
          list();
        } })));
    setTimeout(() => name.focus(), 30);
  };

  function list() {
    const u = ws.u, bit = ws.bit();
    const set = (k) => (v) => { j[k] = v; ws._syncMachine(); ws.commit(); if (k !== 't') ws.zoomToBed(); list(); };
    const len = { unit: u.name, k: u.k, dp: u.dp, step: u.step };
    const grid = h('div', { class: 'vc-cards' });
    for (const group of MATERIAL_GROUPS) {
      const entries = Object.entries(MATERIALS).filter(([, mat]) => (mat.group || 'Other') === group);
      if (!entries.length) continue;
      grid.append(h('div', { class: 'vc-card-group' }, group));
      for (const [key, mat] of entries) {
        const card = h('button', { class: 'vc-card' + (j.material === key ? ' on' : ''), type: 'button', title: mat.note || mat.name },
          h('span', { class: 'vc-swatch big', style: { background: mat.color } }),
          h('span', { class: 'vc-card-text' }, h('b', {}, mat.name), h('small', {}, effectLine(ws, bit, key)), mat.note ? h('small', { class: 'vc-note' }, mat.note) : null));
        card.dataset.material = key;
        card.addEventListener('click', () => { j.material = key; ws.commit(); list(); });
        if (mat.custom) {
          const tools2 = h('span', { class: 'vc-card-tools' },
            button({ icon: 'pencil', cls: 'btn-ghost', title: 'Change this material', onClick: (e) => { e.stopPropagation(); editor(key); } }),
            button({ icon: 'trash', cls: 'btn-ghost', title: 'Remove this material', onClick: (e) => { e.stopPropagation(); const all = custom(); delete all[key]; if (j.material === key) j.material = 'softwood'; ws.saveCfg({ materials: all }); ws.commit(); list(); } }));
          card.append(tools2);
        }
        grid.append(card);
      }
    }
    clear(body).append(
      h('div', { class: 'le-sub' }, 'Size of the piece'),
      h('div', { class: 'vc-size' },
        numRow('Width (X)', j.w, set('w'), { ...len, min: 5, max: 5000 }), numRow('Height (Y)', j.h, set('h'), { ...len, min: 5, max: 5000 }),
        numRow('Thickness', j.t, set('t'), { ...len, min: 0.1, max: 500, step: u.inch ? 0.01 : 0.1 }),
        selectRow('Units', j.units, [['mm', 'Millimetres'], ['in', 'Inches']], (v) => { j.units = v; ws.commit(); list(); })),
      h('div', { class: 'le-sub' }, 'What it is made of'),
      h('div', { class: 'insp-note' }, `Each material shows the speed and depth it is cut at with the bit you have chosen (${toolLabel(bit, j.units)}). Harder materials are cut slower and shallower, so they take longer.`),
      grid,
      h('div', { class: 'modal-actions' },
        button({ label: 'Add a material of your own', icon: 'plus', cls: 'btn-outline', onClick: () => editor(null) }),
        button({ label: 'Done', cls: 'btn-primary', onClick: () => m.close() })));
  }
  list();
  return m;
}

/** Choose the bit, seeing what each one does in the chosen material. */
export function bitDialog(ws) {
  const m = modal({ title: 'Bit', width: 720 });
  quiet(m.body);
  const j = ws.job, body = h('div', {});
  let kind = 'all', slot = 'main';
  m.body.append(body);
  const render = () => {
    const u = ws.u, main = ws.bit(), fine = ws.detailBit(), cur = slot === 'main' ? main : fine, mat = MATERIALS[j.material] || MATERIALS.softwood;
    const slots = h('div', { class: 'vc-bit-slots', role: 'tablist' });
    for (const [id, title, bitNow, note] of [['main', 'Main bit', main, 'Does most of the cutting'], ['detail', 'Detail bit', fine, 'Optional: a finer bit for corners, narrow places and fine shapes']]) {
      const b = h('button', { class: 'vc-bit-slot' + (slot === id ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': slot === id ? 'true' : 'false', title: note },
        bitNow ? bitPicture(bitNow) : null, h('span', { class: 'vc-card-text' }, h('b', {}, title), h('small', {}, bitNow ? toolLabel(bitNow, j.units) : 'None')));
      b.dataset.slot = id;
      b.addEventListener('click', () => { slot = id; render(); });
      slots.append(b);
    }
    const seg = h('div', { class: 'segmented' });
    for (const [id, label] of [['all', 'All'], ...TOOL_TYPES.filter((t) => t[0] !== 'knife')]) { const b = button({ label: label.replace(/ \(.*/, ''), cls: kind === id ? 'active' : '', onClick: () => { kind = id; render(); } }); seg.append(b); }
    const grid = h('div', { class: 'vc-cards' });
    for (const bit of ws.bits().filter((b) => b.type !== 'knife' && (kind === 'all' || b.type === kind))) {
      const does = { end: `Flat bottoms and square walls. Inside corners come out rounded to ${u.show(bit.dia / 2)} ${u.name}.`, ball: 'Rounded grooves and smooth 3D surfaces.', vbit: 'Sharp V grooves: lettering, signs and chamfers. The deeper it goes, the wider the cut.', drill: 'Round holes straight down. Not for sideways cuts.' }[bit.type] || '';
      const card = h('button', { class: 'vc-card' + (cur && toolKey(bit) === toolKey(cur) ? ' on' : ''), type: 'button', title: does },
        bitPicture(bit),
        h('span', { class: 'vc-card-text' }, h('b', {}, toolLabel(bit, j.units)), h('small', {}, effectLine(ws, bit, j.material)), h('small', { class: 'vc-note' }, does)));
      card.dataset.bit = bit.name || '';
      card.addEventListener('click', () => {
        if (slot === 'main') j.bit = deep(bit);
        else if (toolKey(bit) === toolKey(main)) { toast('That is the main bit already. Pick a different one for detail.'); return; }
        else j.detailBit = deep(bit);
        ws.commit(); render();
      });
      grid.append(card);
    }
    clear(body).append(
      slots,
      h('div', { class: 'insp-note' }, slot === 'main'
        ? `Pick the bit that does the cutting. The numbers are what it is cut with in ${mat.name}: a thin bit reaches finer detail but has to go slower and take more passes.`
        : 'A second, finer bit. The main bit clears what it can, then the job stops for you to change to this one, which finishes the inside corners and the places the main bit is too wide for. You can also give single shapes to it. Saving G-code makes one file for each bit.'),
      seg, grid,
      h('div', { class: 'modal-actions' },
        slot === 'detail' && fine ? button({ label: 'No detail bit', cls: 'btn-outline', onClick: () => { j.detailBit = null; ws.commit(); render(); } }) : null,
        button({ label: 'Add or change bits…', icon: 'pencil', cls: 'btn-outline', onClick: () => { m.close(); dialogs.settingsDialog(ws, 'bits'); } }),
        button({ label: 'Done', cls: 'btn-primary', onClick: () => m.close() })));
  };
  render();
  return m;
}

/** Speeds and pass depth: suggested from the material and bit, or typed in. */
export function cutSettingsDialog(ws) {
  const m = modal({ title: 'Cut settings', width: 520 });
  quiet(m.body);
  const j = ws.job, body = h('div', {});
  m.body.append(body);
  const render = () => {
    const u = ws.u, f = ws.feeds(), mat = MATERIALS[j.material] || MATERIALS.softwood;
    const cs = j.cutSettings || (j.cutSettings = { auto: true });
    const set = (k) => (v) => { cs[k] = v; ws.commit(); render(); };
    const feed = (label, k, title) => numRow(label, f[k], set(k), { unit: u.feedName, k: u.k, dp: u.inch ? 1 : 0, min: 1, max: 100000, step: u.inch ? 1 : 50, disabled: f.auto, title });
    clear(body).append(
      checkRow(`Automatic for ${toolLabel(ws.bit(), j.units)} in ${mat.name}`, f.auto, (v) => { cs.auto = v; if (!v) for (const k of FEED_KEYS) cs[k] = f[k]; ws.commit(); render(); }, 'Suggested from the material, the bit and how sturdy your machine is. Turn it off to type your own.'),
      feed('Feed rate', 'feed', 'How fast the bit moves sideways through the material'),
      feed('Plunge rate', 'plunge', 'How fast the bit goes down into the material'),
      numRow('Spindle speed', f.rpm, set('rpm'), { unit: 'RPM', min: 0, max: 100000, step: 500, dp: 0, disabled: f.auto }),
      numRow('Depth of each pass', f.passDepth, set('passDepth'), { unit: u.name, k: u.k, dp: u.dp, min: 0.02, max: 200, step: u.inch ? 0.005 : 0.1, disabled: f.auto, title: 'A deep cut is made in several passes of this depth' }),
      numRow('Stepover', f.stepover, set('stepover'), { unit: u.name, k: u.k, dp: u.dp, min: 0.02, max: 200, step: u.inch ? 0.005 : 0.1, disabled: f.auto, title: 'When clearing out a shape, how far apart the passes are' }),
      h('div', { class: 'le-sub' }, 'New shapes'),
      numRow('Depth a new shape starts at', ws.defaultDepth(), (v) => { j.defaultDepth = v; ws.commit(); render(); }, { unit: u.name, k: u.k, dp: u.dp, min: 0.05, max: j.t, step: u.inch ? 0.01 : 0.5 }),
      h('div', { class: 'insp-note' }, 'These are starting points. How sturdy the machine is (set under More → Machine and G-code settings) scales the automatic values.'),
      h('div', { class: 'modal-actions' }, button({ label: 'Done', cls: 'btn-primary', onClick: () => m.close() })));
  };
  render();
  return m;
}

/** A last look before cutting: what will happen, what to check, then send or save. */
export function carveDialog(ws) {
  const out = ws.gcode(true);
  if (!out) { toast('There is nothing to cut yet. Draw a shape and give it a depth.', 'warn', 4500); return null; }
  const part = ws.hasPart(), face = ws.face || 'A';
  const m = modal({ title: part ? `Carve side ${face}` : 'Carve', width: 560 });
  quiet(m.body);
  const j = ws.job, u = ws.u, s = ws.summary(), mat = MATERIALS[j.material] || MATERIALS.softwood;
  const bits = ws.jobBits();
  const pin = two.pinOf(ws), holes = two.pinHoles(ws).length, turn = two.flipOf(ws) === 'x' ? 'left to right, like a page' : 'front to back';
  const checks = [
    ...(part && face === 'A' ? [`${holes} dowels of ${u.show(pin.dia)} ${u.name} are at hand, and the board under the piece may be drilled ${u.show(pin.into)} ${u.name} deep: this side drills the holes for them`] : []),
    ...(part && face === 'B' ? [`Side A is carved, dowels are in the holes in the board, and the piece is turned over ${turn}, pushed down onto them`] : []),
    `${mat.name}, ${u.show(j.w)} × ${u.show(j.h)} × ${u.show(j.t)} ${u.name}, is clamped down and cannot move`,
    `The ${toolLabel(bits[0] || ws.bit(), j.units)} is in the machine and tight`,
    `X and Y zero are set at the ${{ bl: 'front left corner', br: 'front right corner', tl: 'back left corner', tr: 'back right corner', c: 'centre' }[j.xyZero]} of the piece, and Z zero on ${j.zZero === 'bed' ? 'the machine bed' : 'its top'}`,
    'Clamps are out of the way of every cut, and I can reach the stop button',
  ];
  const boxes = checks.map((text) => { const cb = h('input', { type: 'checkbox' }); cb.addEventListener('change', sync); return { cb, row: h('label', { class: 'check vc-check' }, cb, text) }; });
  const send = button({ label: 'Send to the machine', icon: 'cncMachine', cls: 'btn-primary', title: 'Opens the Machine screen of the CNC tab with this job loaded', onClick: () => { m.close(); ws.sendToMachine(); } });
  function sync() { send.classList.toggle('disabled', !boxes.every((b) => b.cb.checked)); }
  m.body.append(
    h('div', { class: 'vc-carve-sum' }, h('b', {}, `About ${formatTime(s.time)}`), h('span', {}, `${s.cuts} cut${s.cuts === 1 ? '' : 's'} · deepest ${u.show(-out.stats.deepest)} ${u.name} · ${out.text.split('\n').length.toLocaleString()} lines of G-code for ${POSTS[ws.cfg.post].name.replace(/ \(.*/, '')}`)),
    ...s.warnings.map((w) => h('div', { class: 'cnc-note-warn' }, w)),
    part ? h('div', { class: 'insp-note vc-part-steps' }, face === 'A'
      ? 'This is side A of a part carved from both sides. When it is done, leave X and Y zero alone, push dowels into the holes, turn the piece over onto them, then choose Side B above the 3D view and carve that.'
      : 'This is side B: the underside of the part. X and Y zero are the same as for side A; set Z zero on the new top. When it is done the part hangs in the material by its tabs: cut them and sand them off.') : null,
    bits.length > 1 ? h('div', { class: 'insp-note vc-two-bits' }, `This job uses ${bits.length} bits, in this order: ${bits.map((b) => toolLabel(b, j.units)).join(', then ')}. Sent to the machine, it stops for each change so you can swap the bit and set Z zero again. Save G-code makes one file for each bit.`) : null,
    h('div', { class: 'le-sub' }, 'Before you start'), ...boxes.map((b) => b.row),
    h('div', { class: 'insp-note' }, 'Run a new job high above the material first and watch it. Never leave a running machine alone.'),
    h('div', { class: 'modal-actions' },
      button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
      button({ label: 'Save G-code…', icon: 'export', cls: 'btn-outline', onClick: () => { m.close(); ws.saveGcode(); } }), send));
  sync();
  void platform;
  return m;
}
