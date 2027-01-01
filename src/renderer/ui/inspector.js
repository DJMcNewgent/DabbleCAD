// Shape inspector: Solid / Hole, colour, shape parameters, numeric position / size / rotation.
import { h, clear, button, icon, toast } from './dom.js';
import { stats as geoStats, EDGE_SETS, MAX_ROUND_SEGS, autoSegments, autoRadius, isSized, axisScale, paramScale, paramUneven } from '../core/geometry.js';

/** A small 'Auto' tick box for a label row. */
function autoBox(on, onChange, title) {
  const cb = h('input', { type: 'checkbox' });
  cb.checked = on;
  cb.addEventListener('change', () => onChange(cb.checked));
  return h('span', { class: 'param-auto', title }, cb, 'Auto');
}
/** A size that follows a named value says so: a small mark by its name, and the sum as the box's tip. */
function showLink(row, num, node, key) {
  const formula = node.links && node.links[key];
  if (!formula) return row;
  num.classList.add('linked');
  num.title = `= ${formula}. This size follows a named value. Type a number to set it by hand.`;
  const label = row.querySelector('label');
  if (label) label.append(h('span', { class: 'param-link', title: `= ${formula}` }, 'ƒ'));
  return row;
}
const AUTO_TIP = 'Use just enough segments for a curve that prints smooth (within 0.01 mm), based on its size';
import { KINDS, kindName } from '../core/shapes.js';
import { PALETTE, uid } from '../core/doc.js';
import { REVOLVE_AXES } from '../core/solid.js';
import { sketchOutlines, AXIS_NAMES } from './sketch.js';
import { ensureFont } from '../core/fonts.js';
import { fontPicker } from './fontpicker.js';
import { formatLength, parseLength } from '../view/gizmo.js';
import { calcInput, evalNumber } from '../core/expr.js';

export class Inspector {
  constructor(editor, host, app) {
    this.editor = editor;
    this.host = host;
    this.app = app;
    this.open = { params: true, transform: false, edges: false };
    this.numberFields = [];
    editor.on('selection', () => this.render());
    editor.on('transform', () => this.updateNumbers());
    host.addEventListener('pointerdown', (e) => e.stopPropagation());
    host.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
  }

  render() {
    const ed = this.editor;
    const nodes = ed.selectedNodes();
    const active = document.activeElement;
    if (active && this.host.contains(active) && (active.tagName === 'TEXTAREA' || active.type === 'range')) return this.updateNumbers();
    clear(this.host);
    this.numberFields = [];
    if (!nodes.length || ed.placing) return;
    const first = nodes[0];
    const allLocked = nodes.every((n) => n.locked);
    const title = nodes.length === 1 ? (first.name || kindName(first)) : `${nodes.length} shapes`;
    const anyHole = nodes.some((n) => n.hole), allHole = nodes.every((n) => n.hole);
    const multi = nodes.every((n) => n.type === 'group' && n.multicolor);

    this.host.append(h('div', { class: 'insp-head' },
      h('div', { class: 'insp-title', title: 'Double-click to rename', onDblclick: () => this.app.renameNode(first) }, title),
      button({ icon: allLocked ? 'lock' : 'unlock', title: allLocked ? 'Unlock (Ctrl+L)' : 'Lock (Ctrl+L)', cls: allLocked ? 'active' : '', onClick: () => ed.toggleLock() }),
      button({ icon: 'bulb', title: 'Hide (Ctrl+H)', onClick: () => ed.hideSelection() })));

    if (allLocked) {
      this.host.append(h('div', { class: 'insp-section' }, h('div', { class: 'insp-note' }, 'This selection is locked. Unlock it to make changes.')));
      return;
    }

    const solidBtn = h('button', { class: 'kind-btn' + (!allHole ? ' active' : ''), type: 'button', title: 'Solid (S). Click to choose a colour.' },
      h('span', { class: 'swatch' + (multi ? ' swatch-multi' : ''), style: multi ? {} : { background: first.color } }), 'Solid');
    solidBtn.addEventListener('click', () => {
      if (anyHole) ed.setHole(false);
      this._colorPopup(solidBtn);
    });
    const holeBtn = h('button', { class: 'kind-btn' + (allHole ? ' active' : ''), type: 'button', title: 'Hole (H)' }, h('span', { class: 'swatch swatch-hole' }), 'Hole');
    holeBtn.addEventListener('click', () => ed.setHole(true));
    this.host.append(h('div', { class: 'insp-kind' }, solidBtn, holeBtn));

    // shape parameters (single shape, or several shapes of the same kind)
    const sameKind = nodes.every((n) => n.type === 'shape' && n.kind === first.kind);
    if (sameKind && KINDS[first.kind]) {
      const defs = KINDS[first.kind].params;
      // an outline (a sketch, a scribble, an imported drawing) can be pulled up or revolved, and changed from one to the other
      const outline = first.kind === 'extrusion' && nodes.length === 1 && first.params.polys && first.params.polys.length;
      const rows = [...(isSized(first) ? this._sizeRows(first) : []), ...(outline ? this._make3d(first) : []), ...defs.filter((def) => !def.show || def.show(first.params)).map((def) => this._param(def, first))];
      if (first.kind === 'extrusion' && first.params.sketch && nodes.length === 1) {
        rows.push(button({ label: 'Edit sketch', icon: 'pencil', cls: 'btn-outline', onClick: () => this.app.openSketch(first) }));
      }
      if (first.kind === 'extrusion' && first.params.image && nodes.length === 1) {
        rows.push(button({ label: 'Edit scribble', icon: 'pencil', cls: 'btn-outline', onClick: () => this.app.openScribble(first) }));
      }
      // sizes are true however the shape was resized, unless it was stretched more one way than another
      if (defs.some((def) => (!def.show || def.show(first.params)) && paramUneven(first, def))) {
        rows.push(h('div', { class: 'insp-note' }, 'This shape is stretched more one way than another, so the sizes above are measured along its width (X).'));
      }
      if (rows.length) this.host.append(this._section('params', 'Shape', rows));
    }
    if (nodes.every((n) => n.type === 'group')) {
      const rows = [];
      if (first.mode !== 'bundle') {
        const cb = h('input', { type: 'checkbox', checked: multi });
        cb.addEventListener('change', () => ed.setMulticolor(cb.checked));
        rows.push(h('label', { class: 'check' }, cb, 'Multicolor'));
      }
      rows.push(h('div', { class: 'insp-note' }, `${first.children.length} parts · ${first.mode === 'bundle' ? 'Bundle (parts stay separate)' : first.mode === 'intersect' ? 'Intersection' : 'Union'}`));
      rows.push(h('div', { class: 'insp-row-btns' }, button({ label: 'Edit parts', icon: 'pencil', cls: 'btn-outline', title: 'Change the parts inside this group without ungrouping (or double-click the group)', onClick: () => ed.enterGroup(first) }), button({ label: 'Ungroup', icon: 'ungroup', cls: 'btn-outline', onClick: () => ed.ungroup() })));
      this.host.append(this._section('params', 'Group', rows));
    }
    this.host.append(this._edgesSection(nodes));
    this.host.append(this._transformSection());
    this.updateNumbers();
  }

  // Round or bevel the outside edges, and fill the inside corners, of any shape or group
  // (applied when a slider is released).
  _edgesSection(nodes) {
    const ed = this.editor, first = nodes[0];
    const why = (reason) => (reason === 'detail' ? 'This shape has too much detail for that' : 'This shape is not a closed solid, so its edges cannot be changed');
    const run = async (patch, changed) => {
      geoStats.roundSkipped = null;
      await ed._busy(() => ed.patchSelection(patch));
      if (changed && geoStats.roundSkipped) toast(why(geoStats.roundSkipped), 'warn', 4000);
    };
    const slider = (key, label, title, { min = 0, max = 5, step = 0.1, def = 0, live = (v) => v > 0, auto = null } = {}) => {
      const isAuto = !!auto && first[key] === 'auto';
      const value = isAuto ? auto() : first[key] || def;
      const range = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
      const num = calcInput(h('input', { class: 'input', type: 'number', min, max, step, value, 'aria-label': label }));
      const apply = (v) => {
        v = Math.min(max, Math.max(min, step >= 1 ? Math.round(v) : v));
        if (!isFinite(v)) return;
        range.value = v; num.value = v;
        return run({ [key]: v }, live(v));
      };
      range.addEventListener('input', () => { num.value = range.value; });
      range.addEventListener('change', () => { apply(parseFloat(range.value)); range.blur(); });
      num.addEventListener('change', () => apply(parseFloat(num.value)));
      num.addEventListener('keydown', (e) => e.stopPropagation());
      if (!auto) return h('div', { class: 'param', title }, h('label', {}, label), range, num);
      range.disabled = isAuto; num.disabled = isAuto;
      const toggle = autoBox(isAuto, (on) => run({ [key]: on ? 'auto' : auto() }, live()).then(() => this.render()), AUTO_TIP);
      return h('div', { class: 'param', title }, h('label', {}, label, toggle), range, num);
    };
    const pick = (key, label, options, value) => {
      const sel = h('select', { class: 'input', 'aria-label': label, style: { gridColumn: '1 / 3', textAlign: 'left' } }, ...options.map(([v, text]) => h('option', { value: v }, text)));
      sel.value = value;
      sel.addEventListener('change', () => run({ [key]: sel.value }, first.round > 0 || first.fillet > 0));
      return h('div', { class: 'param' }, h('label', {}, label), sel);
    };
    return this._section('edges', 'Edges', [
      slider('round', 'Outside edges (mm)', 'Rounds the edges that stick out', { max: 25 }),
      pick('roundEdges', 'Which outside edges', [['all', 'All'], ['upper', 'All but the bottom'], ['topbottom', 'Top and bottom'], ['top', 'Top only'], ['bottom', 'Bottom only'], ['sides', 'Sides only']], EDGE_SETS.includes(first.roundEdges) ? first.roundEdges : 'all'),
      slider('fillet', 'Inside corners (mm)', 'Fills the corners where two faces meet, which makes a part stronger'),
      pick('roundStyle', 'Style', [['round', 'Round'], ['bevel', 'Bevel']], first.roundStyle === 'bevel' ? 'bevel' : 'round'),
      slider('roundSegs', 'Segments', 'How smooth a round is: steps around each quarter circle. High values look smoother but take longer',
        { min: 1, max: MAX_ROUND_SEGS, step: 1, def: 2, live: () => first.round > 0 || first.fillet > 0,
          auto: () => autoSegments(Math.max(first.round || 0, first.fillet || 0)) }),
      h('div', { class: 'insp-note' }, 'Overall size stays the same. Top and bottom follow the shape, so they turn with it. Holes and gaps can get slightly tighter, and inside corners close any slot narrower than twice their size. Detailed shapes, and high segment counts, can take a while.'),
    ]);
  }

  _section(key, title, rows) {
    const d = h('details', { class: 'insp-section', open: this.open[key] }, h('summary', {}, title), ...rows);
    d.addEventListener('toggle', () => { this.open[key] = d.open; });
    return d;
  }

  /** Width (X), length (Y) and height sliders for shapes whose radius or bevel keeps its size. */
  _sizeRows(node) {
    const ed = this.editor;
    const size = ed.shapeSize(node);
    const live = !(node.round > 0 || node.fillet > 0); // rounded edges are too slow to redo while dragging
    const row = (axis, label, title, set = (v, commit) => ed.setShapeSize(axis, v, commit), shown = size[axis], link = 's:' + axis) => {
      const value = Math.round(shown * 100) / 100;
      const range = h('input', { type: 'range', min: 1, max: Math.max(300, Math.ceil(value)), step: 0.5, value, 'aria-label': label });
      const num = calcInput(h('input', { class: 'input', type: 'number', min: 0.1, step: 0.1, value, 'aria-label': label }));
      range.addEventListener('input', () => { num.value = range.value; if (live) set(parseFloat(range.value), false); });
      range.addEventListener('change', () => { ed.linkSelection(link, null); set(parseFloat(range.value), true); range.blur(); ed.emit('selection'); });
      num.addEventListener('change', () => {
        const v = parseFloat(num.value);
        if (!(v >= 0.1)) { num.value = value; return; }
        ed.linkSelection(link, num.dataset.formula || null);
        set(v, true);
        ed.emit('selection');
      });
      num.addEventListener('keydown', (e) => e.stopPropagation());
      return showLink(h('div', { class: 'param', title }, h('label', {}, label), range, num), num, node, link);
    };
    // a round shape that has not been stretched into an oval has one diameter
    // (measured across the corners, so it does not change with the number of sides)
    const sc = axisScale(node);
    if (KINDS[node.kind].round && Math.abs(sc[0] - sc[1]) < 1e-4) {
      return [
        row(0, 'Diameter (mm)', 'Size across the shape, corner to corner. The wall and bevel keep their size', (v, commit) => ed.setShapeDiameter(v, commit), 20 * sc[0], 'd'),
        row(2, 'Height (mm)', 'Size along the shape\'s own Z axis. The wall and bevel keep their size'),
      ];
    }
    return [
      row(0, 'Width (mm)', 'Size along the shape\'s own X axis. The radius keeps its size'),
      row(1, 'Length (mm)', 'Size along the shape\'s own Y axis. The radius keeps its size'),
      row(2, 'Height (mm)', 'Size along the shape\'s own Z axis. The radius keeps its size'),
    ];
  }

  _param(def, node) {
    const ed = this.editor;
    const isAuto = !!def.auto && node.params[def.key] === 'auto';
    const autoValue = () => autoSegments(autoRadius(node, def));
    const value = isAuto ? autoValue() : node.params[def.key] ?? def.def;
    if (def.type === 'range' && def.mm && !isAuto) {
      // a length: shown and typed in millimetres as they are on the workplane, however the shape was resized
      const k = paramScale(node, def), r2 = (v) => Math.round(v * 100) / 100;
      const min = r2(def.min * k), max = r2(def.max * k), shown = r2(value * k);
      const range = h('input', { type: 'range', min, max, step: def.step, value: shown, 'aria-label': def.label });
      const num = calcInput(h('input', { class: 'input', type: 'number', min, max, step: def.step, value: shown, 'aria-label': def.label }));
      range.addEventListener('input', () => { num.value = range.value; ed.setParamReal(def.key, parseFloat(range.value), false); });
      range.addEventListener('change', () => { ed.linkSelection('r:' + def.key, null); ed.setParamReal(def.key, parseFloat(range.value), true); range.blur(); ed.emit('selection'); });
      num.addEventListener('change', () => {
        const v = Math.min(max, Math.max(min, parseFloat(num.value)));
        if (!isFinite(v)) { num.value = shown; return; }
        num.value = v; range.value = v;
        ed.linkSelection('r:' + def.key, num.dataset.formula || null);
        ed.setParamReal(def.key, v, true);
        ed.emit('selection');
      });
      num.addEventListener('keydown', (e) => e.stopPropagation());
      return showLink(h('div', { class: 'param' }, h('label', {}, def.label), range, num), num, node, 'r:' + def.key);
    }
    if (def.type === 'range') {
      const range = h('input', { type: 'range', min: def.min, max: def.max, step: def.step, value });
      const num = calcInput(h('input', { class: 'input', type: 'number', min: def.min, max: def.max, step: def.step, value }));
      const clampV = (v) => Math.min(def.max, Math.max(def.min, v));
      range.addEventListener('input', () => { num.value = range.value; ed.setParam(def.key, parseFloat(range.value), false); });
      range.addEventListener('change', () => { ed.linkSelection('p:' + def.key, null); ed.setParam(def.key, parseFloat(range.value), true); range.blur(); ed.emit('selection'); });
      num.addEventListener('change', () => {
        const v = clampV(parseFloat(num.value));
        if (!isFinite(v)) return;
        num.value = v; range.value = v;
        ed.linkSelection('p:' + def.key, num.dataset.formula || null);
        ed.setParam(def.key, v, true);
        ed.emit('selection');
      });
      num.addEventListener('keydown', (e) => e.stopPropagation());
      if (!def.auto) return showLink(h('div', { class: 'param' }, h('label', {}, def.label), range, num), num, node, 'p:' + def.key);
      range.disabled = isAuto; num.disabled = isAuto;
      const toggle = autoBox(isAuto, (on) => { ed.setParam(def.key, on ? 'auto' : autoValue(), true); ed.emit('selection'); }, AUTO_TIP);
      return h('div', { class: 'param' }, h('label', {}, def.label, toggle), range, num);
    }
    if (def.type === 'text') {
      const ta = h('textarea', { value, spellcheck: false, placeholder: 'Type here…' });
      ta.value = value;
      // the panel is not rebuilt while typing, so edits go to the shapes it was built for
      const ids = [...ed.selection];
      const sameSelection = () => [...ed.selection].join(',') === ids.join(',');
      let timer = null;
      ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => ed.setParam(def.key, ta.value, false, ids), 120); });
      ta.addEventListener('change', () => { clearTimeout(timer); ed.setParam(def.key, ta.value, true, ids); ed.emit('selection'); });
      ta.addEventListener('blur', () => { if (!sameSelection()) setTimeout(() => this.render(), 0); });
      ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') ta.blur(); });
      this.textArea = ta;
      return h('div', { class: 'param param-wide' }, h('label', {}, def.label), ta);
    }
    const sel = def.type === 'font' ? fontPicker(value) : h('select', { class: 'select' }, def.options.map((o) => h('option', { value: o, selected: o === value }, o)));
    sel.value = value;
    sel.addEventListener('change', async () => {
      if (def.type === 'font') {
        const ok = await ensureFont(sel.value);
        if (!ok) { this.app.toast('That font could not be loaded', 'warn'); sel.value = value; return; }
      }
      ed.setParam(def.key, sel.value, true);
      sel.blur();
      ed.emit('selection');
    });
    return h('div', { class: 'param param-wide' }, h('label', {}, def.label), sel);
  }

  /** How an outline becomes a 3D shape: pulled straight up, or revolved around an axis. */
  _make3d(node) {
    const ed = this.editor, p = node.params, sketch = p.sketch;
    const mode = p.mode === 'revolve' ? 'revolve' : 'extrude';
    // only a sketch has a centre line of its own; one that was revolved before there was a choice used it
    const axes = REVOLVE_AXES.filter((a) => a !== 'line' || sketch);
    const axis = axes.includes(p.axis) ? p.axis : mode === 'revolve' && sketch ? 'line' : 'left';
    const set = (m, a) => {
      const patch = { mode: m, axis: a, pid: uid('p') };
      if (sketch) {
        // a sketch is spun around its centre line where it was drawn, and around every other axis as a whole
        const polys = sketchOutlines(sketch, m, a);
        if (!polys) { toast('Nothing is drawn to the right of the spin axis', 'warn', 4000); this.render(); return; }
        patch.polys = polys;
        patch.sketch = { ...sketch, mode: m, axis: a };
      }
      node.params = { ...node.params, ...patch };
      ed.sync();
      ed.commit();
      ed.emit('selection');
    };
    const modeSel = h('select', { class: 'select', title: 'How the outline becomes a 3D shape' }, h('option', { value: 'extrude' }, 'Pull up (extrude)'), h('option', { value: 'revolve' }, 'Revolve (spin around an axis)'));
    modeSel.value = mode;
    modeSel.addEventListener('change', () => { const m = modeSel.value; modeSel.blur(); set(m, axis); });
    const rows = [h('div', { class: 'param param-wide' }, h('label', {}, 'Make 3D'), modeSel)];
    if (mode !== 'revolve') return rows;
    const axisSel = h('select', { class: 'select', title: 'The line the outline is spun around' }, ...axes.map((a) => h('option', { value: a }, AXIS_NAMES[a])));
    axisSel.value = axis;
    axisSel.addEventListener('change', () => { const a = axisSel.value; axisSel.blur(); set('revolve', a); });
    rows.push(h('div', { class: 'param param-wide' }, h('label', {}, 'Axis'), axisSel));
    return rows;
  }

  _numField(cls, get, set) {
    const input = h('input', { class: 'input ' + cls, type: 'text' });
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') input.blur(); if (e.key === 'Escape') { input.dataset.cancel = '1'; input.blur(); } });
    input.addEventListener('change', () => {
      if (input.dataset.cancel) { delete input.dataset.cancel; return this.updateNumbers(); }
      set(input.value);
      this.updateNumbers();
    });
    input.addEventListener('focus', () => { delete input.dataset.cancel; input.select(); });
    this.numberFields.push({ input, get });
    return input;
  }

  _transformSection() {
    const ed = this.editor;
    const u = () => ed.units;
    // (a position is a place on the workplane, also when the sizes are measured along the shape's own axes)
    const pos = (axis) => this._numField('ax-' + axis, (b, onPlane) => formatLength(onPlane.min[axis], u()), (v) => ed.setPosition(axis, parseLength(v, u())));
    const size = (axis) => this._numField('ax-' + axis, (b) => formatLength(b.max[axis] - b.min[axis], u()), (v) => ed.setSize(axis, parseLength(v, u()), this.uniform && this.uniform.checked));
    const rot = (axis) => {
      const input = h('input', { class: 'input ax-' + axis, type: 'text', placeholder: '0°', title: 'Type an angle and press Enter to rotate by it' });
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { const v = evalNumber(input.value); input.value = ''; if (isFinite(v)) ed.rotateSelection(axis, v); }
      });
      return input;
    };
    this.uniform = h('input', { type: 'checkbox' });
    const unit = u() === 'in' ? 'in' : u() === 'brick' ? 'bricks' : 'mm';
    return this._section('transform', 'Position & size', [
      h('div', { class: 'xyz' }, h('span', {}, ''), h('span', {}, 'X'), h('span', {}, 'Y'), h('span', {}, 'Z')),
      h('div', { class: 'xyz' }, h('span', {}, 'Pos'), pos('x'), pos('y'), pos('z')),
      h('div', { class: 'xyz' }, h('span', {}, 'Size'), size('x'), size('y'), size('z')),
      h('div', { class: 'xyz' }, h('span', {}, 'Rotate'), rot('x'), rot('y'), rot('z')),
      h('label', { class: 'check' }, this.uniform, 'Scale all axes together'),
      h('div', { class: 'insp-note' }, `Values in ${unit}, measured on the workplane. A size keeps the left, front and bottom where they are; click a square on the shape to move that corner instead.`),
      ed.own ? h('div', { class: 'insp-note insp-own' }, 'Local axes: the sizes and the turns are along this shape\'s own directions. The position is still its place on the workplane.') : '',
    ]);
  }

  updateNumbers() {
    if (!this.numberFields.length) return;
    const nodes = this.editor.selectedNodes();
    if (!nodes.length) return;
    const b = this.editor.bounds(nodes);
    if (b.isEmpty()) return;
    const onPlane = this.editor.own ? this.editor.planeBounds(nodes) : b;
    for (const f of this.numberFields) if (document.activeElement !== f.input) f.input.value = f.get(b, onPlane);
  }

  focusText() {
    if (this.textArea && this.host.contains(this.textArea)) { this.textArea.focus(); this.textArea.select(); }
  }

  _colorPopup(anchor) {
    document.querySelectorAll('.color-pop').forEach((p) => p.remove());
    const ed = this.editor;
    const nodes = ed.selectedNodes();
    if (!nodes.length) return;
    const pop = h('div', { class: 'color-pop' });
    const grid = h('div', { class: 'color-grid' });
    for (const c of PALETTE) {
      const cell = h('button', { class: 'color-cell', type: 'button', style: { background: c }, title: c });
      cell.addEventListener('click', () => { ed.setColor(c); close(); });
      grid.append(cell);
    }
    const custom = h('input', { type: 'color', value: nodes[0].color });
    custom.addEventListener('input', () => ed.setColor(custom.value, false));
    custom.addEventListener('change', () => ed.setColor(custom.value, true));
    const transparent = h('input', { type: 'checkbox', checked: nodes.every((n) => n.transparent) });
    transparent.addEventListener('change', () => ed.patchSelection({ transparent: transparent.checked }));
    pop.append(grid, h('div', { class: 'color-custom' }, custom, h('span', {}, 'Custom colour')), h('label', { class: 'check' }, transparent, 'Transparent (T)'));
    if (nodes.every((n) => n.type === 'group')) {
      const mc = h('input', { type: 'checkbox', checked: nodes.every((n) => n.multicolor) });
      mc.addEventListener('change', () => ed.setMulticolor(mc.checked));
      pop.append(h('label', { class: 'check' }, mc, 'Multicolor'));
    }
    document.body.append(pop);
    const r = this.host.getBoundingClientRect();
    pop.style.left = Math.max(8, r.left - 240) + 'px';
    pop.style.top = Math.max(8, r.top + 40) + 'px';
    const close = () => { pop.remove(); document.removeEventListener('pointerdown', outside, true); };
    const outside = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) close(); };
    setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  }
}
