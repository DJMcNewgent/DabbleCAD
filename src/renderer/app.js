// Application shell: layout, toolbars, keyboard shortcuts, auto-save and file handling.
import * as THREE from 'three';
import { initSolid } from './core/solid.js';
import { h, clear, button, icon, toast, modal, popupMenu, promptDialog, confirmDialog, effectiveTheme } from './ui/dom.js';
import * as i18n from './i18n.js';
import { platform } from './platform.js';
import { Viewport, HOME_VIEW } from './view/viewport.js';
import { ViewCube } from './view/viewcube.js';
import { Gizmo, formatLength } from './view/gizmo.js';
import { buildVoxels, disposeVoxels } from './view/voxels.js';
import { Editor } from './editor.js';
import { Inspector } from './ui/inspector.js';
import { ShapesPanel } from './ui/shapespanel.js';
import { MeshPanel } from './ui/meshpanel.js';
import { MeshMode } from './view/sculpt.js';
import { Dashboard } from './ui/dashboard.js';
import { scribbleDialog } from './ui/scribble.js';
import { sketchDialog } from './ui/sketch.js';
import { reliefDialog } from './ui/relief.js';
import { SectionView } from './ui/section.js';
import { ExplodeView } from './ui/explode.js';
import { Coach, lessonsDialog } from './ui/lessons.js';
import { layFlatTool, splitDialog, deformDialog, wrapDialog, sweepDialog, arrangeDialog, turntableDialog, alignFaceTool, snapPointTool, silhouetteDialog } from './ui/printtools.js';
import { PlaneCutter } from './ui/planecut.js';
import { printerDialog, fitTestDialog, makeFitDialog, testPieceTool } from './ui/fitdialogs.js';
import { printCheckDialog } from './ui/printdialog.js';
import { sliceDialog } from './ui/slicedialog.js';
import { colorBandsDialog, filamentPaintingDialog } from './ui/colordialogs.js';
import { valuesDialog } from './ui/valuesdialog.js';
import { textureDialog } from './ui/texturedialog.js';
import { printerOf, setFitGap } from './core/printer.js';
import { commandPalette } from './ui/palette.js';
import { versionsDialog, saveVersion, deleteVersions, AUTO_EVERY_MS } from './ui/versions.js';
import { settingsDialog, gridDialog, exportDialog, shortcutsDialog, welcomeDialog, updateDialog, statsDialog, patternDialog, noteDialog, aboutDialog, saveChangesDialog } from './ui/dialogs.js';
import { newDoc, serializeDoc, deserializeDoc, uid, walk, countShapes, History } from './core/doc.js';
import { initFonts, ensureFont } from './core/fonts.js';
import { kindName } from './core/shapes.js';
import { importFiles, exportModel, exportParts, IMPORT_FILTERS, extrusionNode, dataUrlToBytes } from './core/io.js';
import { STEP_EXTENSIONS, isStepName } from './core/step.js';
import { exportDrawing } from './core/drawing.js';
import { LaserWorkspace } from './laser/workspace.js';
import { CncWorkspace } from './cnc/workspace.js';
import { isGcodeName } from './cnc/gcode.js';
import { VisualCncWorkspace } from './cnc/visual.js';

const SNAPS = [0, 0.1, 0.25, 0.5, 1, 2, 5];
// DabbleCAD's own mark: a "D" with a splash dot.
const LOGO_SVG = '<svg viewBox="0 0 32 32" width="30" height="30"><rect x="1.500" y="1.500" width="29" height="29" rx="7.500" fill="#4f5bd5"/><path d="M9.500 8h5.500a8 8 0 0 1 0 16H9.500z M13.500 12v8H15a4 4 0 0 0 0-8z" fill="#fff" fill-rule="evenodd"/><circle cx="24" cy="23" r="2.600" fill="#ff9f43"/></svg>';

export class App {
  async init() {
    this.settings = await platform.getSettings();
    setFitGap(printerOf(this.settings).fit); // new shapes start with this printer's measured fit
    document.documentElement.dataset.theme = effectiveTheme(this.settings.theme);
    // the language first, so everything that is built from here on is already in it
    if (this.settings.language && this.settings.language !== 'en') await i18n.setLanguage(this.settings.language);
    // with 'system', follow the desktop when it switches between light and dark
    if (typeof matchMedia === 'function') {
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (this.settings.theme === 'system' && this.viewport) this._applyTheme(); });
    }
    await initFonts();
    await initSolid();
    this.designId = null;
    // the designs that are open, one tab each: { id, name, stash }. Only one is in the view; the
    // others wait in `stash` just as they were left (shapes, undo steps, camera, unsaved changes).
    this.tabs = [];
    this.dirty = false;
    this.saveTimer = null;
    this.viewMode = 'design';
    this.used = {}; // which tools have been used this session (the lessons watch this)
    this._build();
    await this.shapes.fontsReady;
    this._wire();
    await this._openInitial();
    const boot = document.getElementById('boot');
    if (boot) boot.remove();
    setTimeout(() => this._checkForUpdate(), 4000);
    if (this.settings.welcomeSeen !== true && !this.settings.smoke) welcomeDialog(this);
    // a device set to a language the app has: ask once, in that language, whether to use it
    if (!this.settings.language && !this.settings.smoke) { const own = i18n.deviceLanguage(); if (own) this.offerLanguage(own); }
    if (this.settings.gpuAutoDisabled) toast('GPU acceleration was turned off after a graphics crash. You can re-enable it in Settings.', 'warn', 7000);
  }

  toast(msg, kind, ms) { toast(msg, kind, ms); }

  /** The facts about the user's printer: bed, nozzle, layer, plastic and the measured fit. */
  printer() { return printerOf(this.settings); }

  /** Change some of the printer's facts and keep them. The bed is also kept where older versions look for it. */
  setPrinter(patch) {
    const next = { ...this.printer(), ...patch };
    next.bed = { ...this.printer().bed, ...(patch.bed || {}) };
    this.patchSettings({ printer: next, bed: { ...next.bed } });
    setFitGap(next.fit);
    return next;
  }

  /** Show the app in a language ('en' for English) and remember the choice. */
  async setLanguage(code) {
    const got = await i18n.setLanguage(code);
    this.patchSettings({ language: got });
    this._fitToolbar();
    return got;
  }

  /** Words on the buttons of the two bars only while they all fit: a longer language, or a narrower window, leaves the pictures (the words stay as tooltips). */
  _fitToolbar() {
    for (const bar of [this.topbar, this.toolbar]) {
      if (!bar) continue;
      bar.classList.remove('tight');
      if (bar.scrollWidth > bar.clientWidth + 1) bar.classList.add('tight');
    }
  }

  /** Ask, in the device's own language, whether to use it. Asked once: either answer is remembered. */
  async offerLanguage(code) {
    const lang = i18n.languages().find((l) => l.code === code);
    if (!lang) return;
    const say = await i18n.phrases(code);
    let chosen = false;
    const m = modal({ title: lang.name, width: 420, onClose: () => { if (!chosen) this.patchSettings({ language: 'en' }); } });
    m.el.setAttribute('translate', 'no');
    m.body.append(
      h('p', { class: 'modal-text' }, say('Use DabbleCAD in {0}?', lang.name)),
      h('p', { class: 'modal-text insp-note' }, say('You can change the language at any time in Settings.')),
      h('div', { class: 'modal-actions' },
        button({ label: 'English', cls: 'btn-outline', onClick: () => m.close() }),
        button({ label: lang.name, cls: 'btn-primary', onClick: async () => { chosen = true; m.close(); await this.setLanguage(code); } })));
  }
  prompt(title, label, value) { return promptDialog(title, label, value); }

  logoMark() {
    return h('span', { class: 'logo-mark', html: LOGO_SVG });
  }

  // ---------------------------------------------------------------- layout
  _build() {
    const root = document.getElementById('app');
    const tb = (id, ic, title, onClick, label) => { const b = button({ icon: ic, title, onClick, label }); this.btn[id] = b; return b; };
    this.btn = {};

    this.nameInput = h('input', { class: 'design-name', type: 'text', spellcheck: false, title: 'Design name: click or right-click to rename' });
    // a right-click starts a rename: the whole name is selected, ready to type over, and the
    // Cut / Copy / Paste menu opens. A right-click while already editing leaves the selection alone.
    this.nameInput.addEventListener('contextmenu', () => {
      if (document.activeElement === this.nameInput && this._nameMenuArmed) return;
      this._nameMenuArmed = true;
      this.nameInput.focus(); this.nameInput.select();
    });
    this.nameInput.addEventListener('blur', () => { this._nameMenuArmed = false; });
    // the selection has to be there before the button comes up, or the menu opens with Cut and Copy greyed out
    this.nameInput.addEventListener('mousedown', (e) => {
      if (e.button !== 2 || document.activeElement === this.nameInput) return;
      e.preventDefault();
      this._nameMenuArmed = true;
      this.nameInput.focus(); this.nameInput.select();
    });
    this.nameInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') this.nameInput.blur(); });
    this.nameInput.addEventListener('change', () => {
      const name = this.nameInput.value.trim() || 'Untitled design';
      this.editor.doc.name = name;
      this.nameInput.value = name;
      this._markDirty();
      this._title();
    });
    this.saveState = h('span', { class: 'save-state' });
    this.tabBar = h('div', { class: 'design-tabs single', role: 'tablist', 'aria-label': 'Open designs' });
    this.modeSeg = h('div', { class: 'segmented', title: 'View mode' });
    for (const [id, label, ic, tip] of [['design', '3D Design', 'cube', 'Edit your design'], ['blocks', 'Blocks', 'blocks', 'See the design as blocks'], ['bricks', 'Bricks', 'bricks', 'See the design as building bricks']]) {
      const b = button({ label, icon: ic, title: tip, size: 16, onClick: () => this.setViewMode(id) });
      b.dataset.mode = id;
      if (id === 'design') b.classList.add('active');
      this.modeSeg.append(b);
    }
    this.themeBtn = button({ icon: 'sun', title: 'Switch between dark and light mode', onClick: () => this.setTheme(effectiveTheme(this.settings.theme) === 'light' ? 'dark' : 'light') });
    const logo = h('button', { class: 'logo', type: 'button', title: 'Your designs' }, this.logoMark(), h('span', { class: 'logo-name' }, 'DabbleCAD'));
    logo.addEventListener('click', () => this.dashboard.show());
    const topbar = h('div', { class: 'topbar', role: 'toolbar', 'aria-label': 'Design and file tools' }, logo, h('span', { class: 'sep' }), this.nameInput, this.saveState,
      button({ icon: 'history', title: 'Version history: go back to an earlier copy of this design', cls: 'btn-history', onClick: () => versionsDialog(this) }), h('span', { class: 'spacer' }),
      button({ icon: 'search', label: 'Search', title: 'Find any command, shape or design (Ctrl+K)', cls: 'btn-search', onClick: () => commandPalette(this) }), h('span', { class: 'sep' }),
      this.modeSeg, h('span', { class: 'sep' }),
      button({ label: 'Import', icon: 'import', title: 'Import STL, STEP, OBJ, GLB, 3MF, SVG, images (Ctrl+O opens a design file, or a STEP model as a design of its own)', onClick: () => this.importDialog() }),
      button({ label: 'Export', icon: 'export', title: 'Download for 3D printing or sharing (Ctrl+E)', onClick: () => exportDialog(this) }),
      h('span', { class: 'sep' }), this.themeBtn,
      button({ icon: 'help', title: 'Help: shortcuts and getting started (?)', onClick: () => shortcutsDialog(this) }),
      button({ icon: 'info', title: 'About DabbleCAD', onClick: () => aboutDialog(this) }),
      button({ icon: 'settings', title: 'Settings', onClick: () => settingsDialog(this) }));

    // top-level workspaces sit directly beneath the DabbleCAD brand
    this.wsTabs = {};
    const wsTab = (id, label, ic, tip) => { const b = button({ label, icon: ic, title: tip, size: 17, cls: 'ws-tab', onClick: () => this.setViewMode(id === '3d' ? this.last3d || 'design' : id) }); b.dataset.mode = id === '3d' ? 'workspace-3d' : id; this.wsTabs[id] = b; return b; };
    const workspaceBar = h('div', { class: 'workspace-bar', role: 'tablist', 'aria-label': 'Workspace' }, wsTab('3d', '3D Design', 'cube', '3D design workspace'), wsTab('laser', 'Laser', 'laser', 'Laser workspace: draw, set up cuts and engraves, and run your laser'),
      wsTab('cnc', 'CNC', 'cncMachine', 'CNC workspace: draw, choose what to cut, preview it in 3D and run your CNC router'),
      wsTab('vcnc', 'Visual CNC', 'cncPocket', 'Visual CNC: give each shape a depth and watch the carved result beside the drawing as you work'),
      this.tabBar); // the open designs, one tab each, at the far end of the same row
    this.wsTabs['3d'].classList.add('active');
    const toolbar = h('div', { class: 'toolbar', role: 'toolbar', 'aria-label': 'Editing tools' },
      tb('outliner', 'list', 'Objects list', () => this.toggleOutliner()), h('span', { class: 'sep' }),
      tb('copy', 'copy', 'Copy (Ctrl+C)', () => this.editor.copy()),
      tb('paste', 'paste', 'Paste (Ctrl+V)', () => this.editor.paste()),
      tb('duplicate', 'duplicate', 'Duplicate and repeat (Ctrl+D)', () => this.editor.duplicate()),
      tb('delete', 'trash', 'Delete (Del)', () => this.editor.deleteSelection()),
      h('span', { class: 'sep' }),
      tb('undo', 'undo', 'Undo (Ctrl+Z)', () => this.editor.undo()),
      tb('redo', 'redo', 'Redo (Ctrl+Y)', () => this.editor.redo()),
      h('span', { class: 'spacer' }),
      tb('section', 'section', 'Section view: cut the design open to look inside (X)', () => this.section.toggle()),
      tb('measure', 'ruler', 'Measure the distance between two points (U)', () => this.measureTool()),
      tb('more', 'tools', 'More tools: align to face, snap to point, silhouette, plane cut, lay flat, split, bend, wrap, sweep, exploded view, arrange, animation', () => this.moreTools(this.btn.more), 'More tools'),
      tb('stats', 'stats', 'Size, volume and weight', () => statsDialog(this)),
      tb('pattern', 'pattern', 'Pattern: repeat the selection in rows or a circle', () => patternDialog(this)),
      tb('drop', 'drop', 'Drop to workplane (D)', () => this.editor.dropToWorkplane()),
      h('span', { class: 'sep' }),
      tb('showall', 'bulb', 'Show all hidden shapes (Ctrl+Shift+H)', () => this.editor.showAll()),
      h('span', { class: 'sep' }),
      tb('group', 'group', 'Group: union the selection, holes cut (Ctrl+G)', () => this.editor.group('union'), 'Group'),
      tb('intersect', 'intersect', 'Intersect: keep only the overlap (Ctrl+I)', () => this.editor.group('intersect'), 'Intersect'),
      tb('bundle', 'bundle', 'Bundle: move together but stay separate (Ctrl+B)', () => this.editor.group('bundle'), 'Bundle'),
      tb('ungroup', 'ungroup', 'Ungroup: split the selected group back into its shapes (Ctrl+Shift+G)', () => this.editor.ungroup(), 'Ungroup'),
      h('span', { class: 'sep' }),
      tb('align', 'align', 'Align (L)', () => this.editor.setTool('align'), 'Align'),
      tb('mirror', 'mirror', 'Mirror (M)', () => this.editor.setTool('mirror'), 'Mirror'),
      tb('center', 'centerGrid', 'Center on grid: move the selection to the middle of the workplane. Several shapes move together and keep their places beside each other.', () => this.centerOnGrid(), 'Center'),
      tb('cruise', 'cruise', 'Cruise: drag shapes onto other shapes (C)', () => this.editor.toggleCruise(), 'Cruise'));

    this.outliner = h('div', { class: 'outliner' });
    this.viewEl = h('div', { class: 'viewport' });
    this.side = h('div', { class: 'side' });
    this.laserRoot = h('div', { class: 'laser-root' });
    this.cncRoot = h('div', { class: 'laser-root cnc-root' });
    this.vcncRoot = h('div', { class: 'laser-root vcnc-root' });
    // on a narrow screen the side panel slides in over the view; this button opens and closes it
    this.sideToggle = button({ icon: 'cube', title: 'Shapes and tools', cls: 'side-toggle', onClick: () => root.classList.toggle('side-open') });
    this.toolbar = toolbar;
    this.topbar = topbar;
    root.append(topbar, workspaceBar, toolbar, h('div', { class: 'main' }, this.outliner, this.viewEl, this.side, this.sideToggle), this.laserRoot, this.cncRoot, this.vcncRoot);

    this.viewport = new Viewport(this.viewEl, this.settings);
    this.editor = new Editor(this.viewport, this.settings);
    this.gizmo = new Gizmo(this.editor, this.viewport);
    this.viewcube = new ViewCube(this.viewport);

    // view navigation column
    this.projBtn = button({ icon: 'persp', title: 'Switch between perspective and orthographic view (O)', onClick: () => this.toggleProjection() });
    this.viewEl.append(h('div', { class: 'viewnav' }, this.viewcube.el, h('div', { class: 'navcol' },
      button({ icon: 'home', title: 'Home view (Home)', onClick: () => this.viewport.home() }),
      button({ icon: 'fit', title: 'Fit all in view (F)', onClick: () => this.fit() }),
      button({ icon: 'plus', title: 'Zoom in (+)', onClick: () => this.viewport.zoomBy(0.75) }),
      button({ icon: 'minus', title: 'Zoom out (−)', onClick: () => this.viewport.zoomBy(1 / 0.75) }),
      this.projBtn)));

    this.inspectorEl = h('div', { class: 'inspector' });
    this.banner = h('div', { class: 'mode-banner' });
    this.status = h('div', { class: 'statusbar' });
    this.snapSel = h('select', { class: 'select', title: 'Snap Grid' });
    this.snapSel.addEventListener('change', () => { this.editor.doc.workplane.snap = parseFloat(this.snapSel.value); this._markDirty(); this.snapSel.blur(); });
    this.axesBtn = button({ label: 'Local axes', icon: 'axes', size: 16, cls: 'btn-outline btn-axes' + (this.settings.localAxes ? ' active' : ''),
      title: 'Local axes: a shape that stands at an angle is moved, resized and turned along its own directions, not the workplane\'s. Click to turn it on or off.', onClick: () => this.setLocalAxes(!this.editor.localAxes) });
    this.gridbar = h('div', { class: 'gridbar' }, this.axesBtn,
      button({ label: 'Edit Grid', cls: 'btn-outline', title: 'Workplane size and units', onClick: () => gridDialog(this) }),
      h('label', {}, 'Snap Grid'), this.snapSel);
    this.voxelDetail = h('input', { type: 'range', min: 12, max: 128, step: 1, value: 56, title: 'Detail' });
    this.voxelDetail.addEventListener('change', () => this._rebuildVoxels());
    this.voxelInfo = h('span', {});
    this.voxelBar = h('div', { class: 'voxel-bar' }, h('span', {}, 'Detail'), this.voxelDetail, this.voxelInfo,
      button({ label: 'Back to 3D design', cls: 'btn-primary', onClick: () => this.setViewMode('design') }));
    this.viewEl.append(this.inspectorEl, this.banner, this.status, this.gridbar, this.voxelBar, h('div', { class: 'busy-pill' }, 'Working…'));

    this.inspector = new Inspector(this.editor, this.inspectorEl, this);
    // the side panel has two tabs: the shape library and the mesh tools
    this.sideTabs = {};
    this.sidePanes = { shapes: h('div', { class: 'side-pane' }), mesh: h('div', { class: 'side-pane mesh-pane' }) };
    const sideTab = (id, label, ic, tip) => { const b = button({ label, icon: ic, title: tip, size: 16, cls: 'side-tab', onClick: () => this.showSideTab(id) }); this.sideTabs[id] = b; return b; };
    this.side.append(h('div', { class: 'side-tabs', role: 'tablist', 'aria-label': 'Side panel' }, sideTab('shapes', 'Shapes', 'cube', 'Shape library'), sideTab('mesh', 'Mesh tools', 'mesh', 'Sculpt, repair, cut, hollow and analyse meshes')), this.sidePanes.shapes, this.sidePanes.mesh);
    this.meshMode = new MeshMode(this);
    this.shapes = new ShapesPanel(this.editor, this.sidePanes.shapes, this);
    this.meshPanel = new MeshPanel(this, this.sidePanes.mesh);
    this.showSideTab('shapes');
    this.section = new SectionView(this);
    this.explode = new ExplodeView(this);
    this.cutter = new PlaneCutter(this);
    this.coach = new Coach(this);
    this.dashboard = new Dashboard(this);
    this.laser = new LaserWorkspace(this, this.laserRoot);
    this.cnc = new CncWorkspace(this, this.cncRoot);
    this.vcnc = new VisualCncWorkspace(this, this.vcncRoot);
    this._syncThemeButton();
    this._syncProjection();
  }

  showSideTab(id) {
    for (const [key, pane] of Object.entries(this.sidePanes)) { pane.classList.toggle('open', key === id); this.sideTabs[key].classList.toggle('active', key === id); }
    if (id === 'mesh') this.meshPanel.render();
  }

  /** Leave sculpt / face-selection mode, keeping the changes or not. */
  async exitMeshMode(accept) {
    const mode = this.meshMode;
    if (!mode.active) return;
    if (!accept && mode.dirty && !(await confirmDialog('Discard mesh changes?', 'Everything done since this shape was opened for editing will be lost.', 'Discard', true))) return;
    mode.exit(accept);
    this._updateBanner();
    this._updateButtons();
  }

  // ---------------------------------------------------------------- wiring
  _wire() {
    const ed = this.editor;
    ed.on('doc', (info) => {
      if (!info || !info.loaded) this._markDirty();
      this._renderOutliner();
      this._updateButtons();
      if (this._isVoxel()) this._rebuildVoxels();
    });
    ed.on('selection', () => { this._updateButtons(); this._renderOutliner(); this._updateStatus(); if (ed.tool === 'align') this._updateBanner(); });
    ed.on('transform', () => this._updateStatus());
    ed.on('history', () => this._updateButtons());
    ed.on('tool', () => { this._updateButtons(); this._updateBanner(); if (ed.tool !== 'select') document.getElementById('app').classList.remove('side-open'); });
    ed.on('editing', () => { this._updateBanner(); this._updateButtons(); });
    ed.on('busy', (on) => this.viewEl.classList.toggle('busy', on));
    ed.on('contextmenu', (e) => this._contextMenu(e));
    ed.on('note-new', async (pos) => { const text = await noteDialog('', true); if (text) ed.addNote(pos, text); });
    ed.on('note-edit', async (note) => {
      const text = await noteDialog(note.text, false);
      if (text === '') ed.removeNote(note.id); else if (text) ed.updateNote(note.id, text);
    });
    ed.on('dblclick', (node) => {
      if (node.type === 'shape' && node.kind === 'text') { this.inspector.open.params = true; this.inspector.render(); this.inspector.focusText(); }
      else if (node.type === 'shape' && node.kind === 'extrusion' && node.params.sketch) this.openSketch(node);
      else if (node.type === 'shape' && node.kind === 'extrusion' && node.params.image) this.openScribble(node);
      else if (node.type === 'group' && !ed.editing) ed.enterGroup(node);
    });
    document.addEventListener('keydown', (e) => this._key(e));
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', async (e) => {
      e.preventDefault();
      const files = [];
      for (const f of e.dataTransfer.files) files.push({ name: f.name, data: await f.arrayBuffer() });
      if (!files.length) return;
      // in the laser workspace the drop belongs to the laser canvas, not the hidden 3D design
      if (this.viewMode === 'laser') this.laser.importData(files);
      else if (this.viewMode === 'cnc') this.cnc.importData(files);
      else if (this.viewMode === 'vcnc') this.vcnc.importData(files);
      else this.importData(files);
    });
    window.addEventListener('blur', () => this.flushSave());
    if (window.ResizeObserver) { const fit = new ResizeObserver(() => this._fitToolbar()); fit.observe(this.toolbar); fit.observe(this.topbar); }
    i18n.onLanguage(() => requestAnimationFrame(() => this._fitToolbar()));
    platform.onBeforeClose(async (unloadEvent) => {
      if (unloadEvent) {
        // browser tab: only synchronous work is possible, so let the browser ask instead of our dialog
        const waiting = this.dirty || this.tabs.some((t) => t.stash && t.stash.dirty);
        if (waiting && this.settings.autosave === false) { unloadEvent.preventDefault(); unloadEvent.returnValue = ''; }
        else this.flushSave();
        return;
      }
      let ok = false;
      try { ok = await this.confirmLeaveAll(() => platform.closeHold()); } catch (err) { console.error(err); }
      if (ok) platform.closeReady(); else platform.closeCancel();
    });
    platform.onOpenFile((file) => this._openExternal(file));
  }

  async _openInitial() {
    // the designs that were open last time come back as tabs; each is read when it is first shown
    const list = await platform.listDesigns();
    const last = this.settings.openTabs && Array.isArray(this.settings.openTabs.ids) ? this.settings.openTabs : { ids: [] };
    for (const id of last.ids) {
      const meta = list.find((m) => m.id === id);
      if (meta && !this._tab(id)) this.tabs.push({ id, name: meta.name || 'Untitled design', stash: null });
    }
    const pending = await platform.pendingFile();
    if (pending && (await this._openExternal(pending))) return;
    for (const id of [last.active, ...this.tabs.map((t) => t.id), list.length ? list[0].id : null]) {
      if (id && (this._tab(id) || list.some((m) => m.id === id)) && (await this.openDesign(id))) return;
    }
    await this.newDesign();
  }

  // ---------------------------------------------------------------- design tabs
  _tab(id = this.designId) { return this.tabs.find((t) => t.id === id) || null; }

  /** One thing at a time: a second click while a design is still opening is ignored. */
  async _tabAction(fn) {
    if (this._tabBusy) return false;
    this._tabBusy = true;
    try { return await fn(); } finally { this._tabBusy = false; }
  }

  _renderTabs() {
    const bar = clear(this.tabBar), manual = this.settings.autosave === false;
    for (const t of this.tabs) {
      const active = t.id === this.designId;
      if (active) t.name = this.editor.doc.name;
      const name = t.name || 'Untitled design';
      const dirty = manual && (active ? this.dirty : !!(t.stash && t.stash.dirty));
      const close = h('button', { class: 'design-tab-close', type: 'button', title: 'Close this tab (the design stays in Your designs)', 'aria-label': 'Close ' + name }, icon('close', 13));
      close.addEventListener('click', (e) => { e.stopPropagation(); this._tabAction(() => this.closeTab(t.id)); });
      const el = h('div', { class: 'design-tab' + (active ? ' active' : '') + (dirty ? ' dirty' : ''), role: 'tab', tabindex: '0', 'aria-selected': active ? 'true' : 'false', title: name + (dirty ? ' (unsaved changes)' : '') },
        h('span', { class: 'design-tab-name', translate: false }, name), close);
      el.dataset.id = t.id;
      const show = () => this._tabAction(() => this.openDesign(t.id));
      el.addEventListener('click', show);
      el.addEventListener('keydown', (e) => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); show(); } });
      el.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); this._tabAction(() => this.closeTab(t.id)); } });
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        popupMenu([
          { label: 'Close', icon: 'close', shortcut: 'Ctrl+W', onClick: () => this._tabAction(() => this.closeTab(t.id)) },
          { label: 'Close the other tabs', disabled: this.tabs.length < 2, onClick: () => this._tabAction(() => this.closeOtherTabs(t.id)) },
          'sep',
          { label: 'New design in a new tab', icon: 'plus', shortcut: 'Ctrl+N', onClick: () => this._tabAction(() => this.newDesign()) },
          { label: 'Your designs…', icon: 'folder', onClick: () => this.dashboard.show() },
        ], { x: e.clientX, y: e.clientY });
      });
      bar.append(el);
    }
    bar.append(button({ icon: 'plus', title: 'New design in a new tab (Ctrl+N). Copy in one design and paste in another.', cls: 'btn-ghost design-tab-new', onClick: () => this._tabAction(() => this.newDesign()) }));
    bar.classList.toggle('single', this.tabs.length < 2);
    const active = bar.querySelector('.design-tab.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // remembered for the next start
    const open = { ids: this.tabs.map((t) => t.id), active: this.designId };
    const key = JSON.stringify(open);
    if (key !== this._tabsKey) { this._tabsKey = key; this.settings.openTabs = open; platform.setSettings({ openTabs: open }); }
  }

  /**
   * Put the open design aside before another one takes the view. It stays open in its tab with
   * its undo steps, camera and (with auto-save off) its unsaved changes.
   */
  async _leaveTab(keepUntouched = false) {
    const tab = this._tab();
    if (!tab) return;
    if (this.meshMode.active) { this.meshMode.exit(true); this._updateBanner(); } // keep unfinished mesh edits rather than lose them
    if (this.editor.editing) { try { await this.editor.exitGroup(); } catch (err) { console.error(err); } }
    // a new design nobody touched gives its tab to the design that is opened next; when the
    // next one is already open in a tab of its own, the empty one waits like any other
    if (!keepUntouched && !this.dirty && !this._saved) return;
    if (this.settings.autosave !== false) await this.flushSave();
    clearTimeout(this.saveTimer);
    const doc = this.editor.doc, vp = this.viewport;
    doc.laser = this.laser.getDoc();
    doc.cnc = this.cnc.getDoc();
    doc.vcnc = this.vcnc.getDoc();
    let thumb = '';
    if (this.dirty) { try { thumb = vp.snapshot(480, 360); } catch (err) { console.warn(err); } }
    tab.name = doc.name;
    tab.stash = { doc, history: this.editor.history, dirty: this.dirty, saved: this._saved, versionAt: this._versionAt, thumb, view: { target: vp.target.clone(), radius: vp.radius, theta: vp.theta, phi: vp.phi } };
    this.editor.history = new History(); // the steps stay with the design that was put aside
    this.dirty = false;
  }

  /** Bring a design that was put aside back into the view, as it was left. */
  async _restoreTab(tab) {
    const s = tab.stash, vp = this.viewport;
    tab.stash = null;
    await this._loadDoc(s.doc, tab.id);
    this.editor.history = s.history;
    this.editor.emit('history');
    this._saved = s.saved;
    this._versionAt = s.versionAt;
    vp.target.copy(s.view.target);
    vp.radius = s.view.radius; vp.theta = s.view.theta; vp.phi = s.view.phi;
    vp.requestRender();
    if (s.dirty) this._markDirty();
    this._renderTabs();
  }

  /** Save a design that is open in another tab, without bringing it into the view. */
  async _saveStashed(tab) {
    const s = tab.stash;
    try {
      const json = serializeDoc(s.doc);
      const old = (await platform.listDesigns()).find((m) => m.id === tab.id) || {};
      const meta = { name: s.doc.name, modified: Date.now(), thumb: s.thumb || old.thumb || '', shapes: countShapes(s.doc.nodes) };
      if ((await platform.saveDesign(tab.id, json, meta)) === false) throw new Error('Not enough storage space');
      s.saved = { id: tab.id, json, meta };
      s.dirty = false;
      return true;
    } catch (err) {
      console.error(err);
      return false;
    }
  }

  /** The open design's tab is gone: show the tab beside it, or a new design when it was the last. */
  async _afterClose(index) {
    this.designId = null;
    while (this.tabs.length) {
      if (await this.openDesign(this.tabs[Math.min(index, this.tabs.length - 1)].id)) return true;
    }
    return this.newDesign();
  }

  /** Close a tab. The design is saved first (with auto-save off you are asked) and stays in Your designs. */
  async closeTab(id = this.designId) {
    const tab = this._tab(id);
    if (!tab) return false;
    if (id !== this.designId) {
      if (tab.stash && tab.stash.dirty) {
        // unsaved: with auto-save it is saved quietly, otherwise it is shown and asked about
        if (this.settings.autosave === false || !(await this._saveStashed(tab))) return (await this.openDesign(id)) && this.closeTab(id);
      }
      this.tabs.splice(this.tabs.indexOf(tab), 1);
      this._renderTabs();
      return true;
    }
    if (!(await this.confirmLeave())) return false;
    this.dirty = false;
    clearTimeout(this.saveTimer);
    const index = this.tabs.indexOf(tab);
    this.tabs.splice(index, 1);
    return this._afterClose(index);
  }

  async closeOtherTabs(id = this.designId) {
    for (const t of [...this.tabs]) {
      if (t.id !== id && this._tab(t.id) && !(await this.closeTab(t.id))) return false;
    }
    return true;
  }

  /** The next (1) or previous (-1) open design. */
  async cycleTab(dir = 1) {
    const n = this.tabs.length, i = this.tabs.indexOf(this._tab());
    if (n < 2 || i < 0) return false;
    return this.openDesign(this.tabs[(i + dir + n) % n].id);
  }

  /**
   * Before the app closes: every open design is saved. With auto-save off each design with
   * unsaved changes is shown and asked about in turn; Cancel stops the app from closing.
   */
  async confirmLeaveAll(onPrompt) {
    const asked = new Set();
    for (;;) {
      if (!(await this.confirmLeave(onPrompt))) return false;
      asked.add(this.designId);
      let next = null;
      for (const t of this.tabs) {
        if (asked.has(t.id) || !t.stash || !t.stash.dirty) continue;
        if (this.settings.autosave !== false && (await this._saveStashed(t))) continue;
        next = t;
        break;
      }
      if (!next) return true;
      if (!(await this.openDesign(next.id))) return false;
    }
  }

  // ---------------------------------------------------------------- designs
  async _loadDoc(doc, id) {
    const fonts = new Set();
    walk(doc.nodes, (n) => { if (n.kind === 'text' && n.params.font) fonts.add(n.params.font); });
    const laserFonts = (list) => { for (const x of list || []) { if (x.type === 'text' && x.font) fonts.add(x.font); if (x.children) laserFonts(x.children); } };
    if (doc.laser) laserFonts(doc.laser.shapes);
    if (doc.cnc) laserFonts(doc.cnc.shapes);
    if (doc.vcnc) laserFonts(doc.vcnc.shapes);
    for (const f of fonts) await ensureFont(f);
    if (this.meshMode.active) this.meshMode.exit(false);
    this.meshPanel.setSlice(false);
    this.section.set(false);
    this.explode.set(false);
    if (!this._isFlat()) this.setViewMode('design', true);
    this.laser.load(doc.laser);
    doc.laser = this.laser.getDoc();
    this.cnc.load(doc.cnc);
    doc.cnc = this.cnc.getDoc();
    this.vcnc.load(doc.vcnc);
    doc.vcnc = this.vcnc.getDoc();
    // every design in the view has a tab. One that was put aside keeps its own; anything else
    // (an untouched new design, or a design replaced where it stood) gives its place to this one.
    const prev = this._tab();
    if (prev && prev.id !== id && !prev.stash) {
      if (this._tab(id)) this.tabs.splice(this.tabs.indexOf(prev), 1);
      else this.tabs[this.tabs.indexOf(prev)] = { id, name: doc.name, stash: null };
    } else if (!this._tab(id)) {
      this.tabs.splice(prev ? this.tabs.indexOf(prev) + 1 : this.tabs.length, 0, { id, name: doc.name, stash: null });
    }
    this.designId = id;
    this._trackVersions(id, null);
    this.editor.load(doc);
    this.nameInput.value = doc.name;
    this.refreshGridBar();
    this.dirty = false;
    this._setSaveState('');
    this._title();
    const d = Math.max(doc.workplane.width, doc.workplane.length);
    this.viewport.target.set(0, 0, 0);
    this.viewport.radius = d * 1.65;
    this.viewport.theta = HOME_VIEW.theta;
    this.viewport.phi = HOME_VIEW.phi;
    this.viewport.requestRender();
    // a design made to be adjusted says so: its named values are a few sliders away
    const count = (doc.values || []).length;
    if (count && !this.settings.smoke) {
      const link = h('a', { href: '#', onClick: (e) => { e.preventDefault(); valuesDialog(this); } }, 'Change them');
      toast(h('span', {}, `This design has ${count} value${count === 1 ? '' : 's'} you can change to make it your own. `, link), 'info', 12000);
    }
  }

  /**
   * Called before leaving, replacing or deleting the open design, or closing the app.
   * With auto-save off it asks Save / Don't save / Cancel; a failed save also prevents leaving.
   */
  async confirmLeave(onPrompt) {
    if (this.meshMode.active) { this.meshMode.exit(true); this._updateBanner(); } // keep unfinished mesh edits rather than lose them
    // a group left open would be saved as loose parts; if it cannot be rebuilt, leaving must still be possible
    if (this.editor.editing) { try { await this.editor.exitGroup(); } catch (err) { console.error(err); } }
    if (this.settings.autosave !== false || !this.dirty || !this.designId) return this.flushSave();
    if (onPrompt) onPrompt();
    const choice = await saveChangesDialog(this.editor.doc.name);
    if (choice === 'save') return this.flushSave(true);
    return choice === 'discard';
  }

  /** A new design in a tab of its own; the design that was open stays open in its tab. */
  async newDesign() {
    await this._leaveTab();
    const doc = newDoc();
    doc.workplane.snap = this.settings.snap ?? 1;
    doc.workplane.units = this.settings.units || 'mm';
    await this._loadDoc(doc, uid('d'));
    return true;
  }

  /** Show a design: the tab it is already open in, or a new tab read from Your designs. */
  async openDesign(id) {
    if (id === this.designId) return true;
    const tab = this._tab(id);
    if (tab && tab.stash) {
      await this._leaveTab(true);
      await this._restoreTab(tab);
      return true;
    }
    let doc, text;
    try {
      text = await platform.loadDesign(id);
      if (!text) throw new Error('the design file is missing');
      doc = deserializeDoc(text);
    } catch (err) {
      console.warn('Could not open design', id, err);
      toast('That design could not be opened: ' + (err.message || err), 'error', 5000);
      if (tab) { this.tabs.splice(this.tabs.indexOf(tab), 1); this._renderTabs(); }
      return false;
    }
    await this._leaveTab(!!tab);
    await this._loadDoc(doc, id);
    this._trackVersions(id, text);
    return true;
  }

  async _openExternal(file) {
    if (isStepName(file.name)) return this._openModel(file);
    try {
      const doc = deserializeDoc(file.text);
      if (file.name) doc.name = doc.name || file.name.replace(/\.dabble$/i, '');
      await this._leaveTab();
      await this._loadDoc(doc, uid('d'));
      this._markDirty();
      return true;
    } catch (err) {
      toast('That file could not be opened: ' + (err.message || err), 'error', 5000);
      return false;
    }
  }

  /** A STEP model that is opened (not imported into a design) gets a design of its own, named after the file. */
  async _openModel(file) {
    const ed = this.editor;
    const doc = newDoc(file.name.replace(/\.[^.]+$/, ''));
    doc.workplane.snap = this.settings.snap ?? 1;
    doc.workplane.units = this.settings.units || 'mm';
    let res;
    try {
      res = await ed._busy(() => importFiles([{ name: file.name, data: file.data }], { fitTo: Math.max(doc.workplane.width, doc.workplane.length) }));
    } catch (err) {
      res = { nodes: [], messages: [`${file.name} could not be opened: ${err.message || err}`] };
    }
    for (const msg of res.messages) toast(msg, res.nodes.length ? 'warn' : 'error', 6000);
    if (!res.nodes.length) return false;
    await this._leaveTab();
    await this._loadDoc(doc, uid('d'));
    this.setViewMode('design', true); // out of the laser and CNC workspaces: what was opened is a 3D model
    for (const n of res.nodes) { ed.placeAt(n, 0, 0); ed.addNode(n, { select: false, commit: false }); }
    ed.load(doc); // the model is what the design starts as: there is nothing before it to undo to
    if (this.viewport.width > 0 && this.viewport.height > 0) ed.fitView();
    this._markDirty();
    return true;
  }

  async openFile() {
    const files = await platform.openDialog({ title: 'Open', filters: [{ name: 'DabbleCAD designs and STEP models', extensions: ['dabble', ...STEP_EXTENSIONS] }] });
    if (!files.length) return;
    const f = files[0];
    const ok = await this._openExternal(isStepName(f.name) ? { name: f.name, data: f.data } : { name: f.name, text: new TextDecoder().decode(f.data) });
    if (ok) this.dashboard.hide();
  }

  async duplicateDesign(id) {
    const text = await platform.loadDesign(id);
    const doc = deserializeDoc(text);
    const list = await platform.listDesigns();
    const meta = list.find((m) => m.id === id) || {};
    doc.name = 'Copy of ' + doc.name;
    await platform.saveDesign(uid('d'), serializeDoc(doc), { name: doc.name, modified: Date.now(), thumb: meta.thumb || '', shapes: meta.shapes });
  }

  async renameDesign(id, name) {
    const tab = this._tab(id);
    if (tab && tab.stash) { tab.stash.doc.name = name; tab.name = name; this._renderTabs(); }
    if (id === this.designId) {
      this.editor.doc.name = name;
      this.nameInput.value = name;
      this._title();
      this.dirty = true;
      if (this.settings.autosave !== false) { await this.flushSave(); return; }
      // auto-save off: the open design's other edits stay unsaved, only its saved copy is renamed
      this._setSaveState('Unsaved changes (Ctrl+S)');
    }
    const text = await platform.loadDesign(id);
    if (!text) return;
    const doc = deserializeDoc(text);
    doc.name = name;
    const meta = (await platform.listDesigns()).find((m) => m.id === id) || {};
    await platform.saveDesign(id, serializeDoc(doc), { ...meta, name });
  }

  async deleteDesign(id) {
    if (id === this.designId && !(await this.confirmLeave())) return false;
    await deleteVersions(id).catch(() => {});
    await platform.deleteDesign(id);
    const tab = this._tab(id), index = this.tabs.indexOf(tab);
    if (tab) this.tabs.splice(index, 1);
    if (id === this.designId) {
      this.dirty = false;
      clearTimeout(this.saveTimer);
      await this._afterClose(index);
    } else if (tab) this._renderTabs();
    return true;
  }

  _title() { document.title = `${this.editor.doc.name} – DabbleCAD`; this._renderTabs(); }
  _setSaveState(text) {
    this.saveState.textContent = text;
    // with auto-save off, the tab of a design with unsaved changes carries a dot
    const el = this.tabBar.querySelector('.design-tab.active');
    if (el) el.classList.toggle('dirty', this.dirty && this.settings.autosave === false);
  }

  _markDirty() {
    this.dirty = true;
    if (this.settings.autosave === false) { this._setSaveState('Unsaved changes (Ctrl+S)'); return; }
    this._setSaveState('Saving…');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushSave(), 1400);
  }

  /** Save now. Resolves true when everything is saved (or there was nothing to save). */
  async flushSave(force = false) {
    clearTimeout(this.saveTimer);
    if (!this.dirty || !this.designId) return true;
    if (this.settings.autosave === false && !force) return false;
    this.editor.doc.laser = this.laser.getDoc();
    this.editor.doc.cnc = this.cnc.getDoc();
    this.editor.doc.vcnc = this.vcnc.getDoc();
    if (this.gizmo.dragging) { this.saveTimer = setTimeout(() => this.flushSave(force), 800); return false; }
    this.dirty = false;
    try {
      const doc = this.editor.doc;
      // no picture can be taken while the graphics context is away: the design then keeps the one it had
      const thumb = this.viewport.snapshot(480, 360) || ((await platform.listDesigns()).find((m) => m.id === this.designId) || {}).thumb || '';
      const json = serializeDoc(doc), meta = { name: doc.name, modified: Date.now(), thumb, shapes: countShapes(doc.nodes) };
      await this._autoVersion(json);
      const ok = await platform.saveDesign(this.designId, json, meta);
      if (ok === false) throw new Error('Not enough storage space');
      this._saved = { id: this.designId, json, meta };
      if (!this.dirty) this._setSaveState('All changes saved');
      return true;
    } catch (err) {
      console.error(err);
      this.dirty = true;
      this._setSaveState('Could not save');
      return false;
    }
  }

  // ---------------------------------------------------------------- version history
  /** Start following a design: `json` is its saved copy, when it has one. */
  _trackVersions(id, json) {
    this._saved = json ? { id, json, meta: null } : null;
    // a new design's first version waits ten minutes; an opened one continues from its newest version
    this._versionAt = { id, t: Date.now() };
    if (json) platform.listVersions(id).then((list) => { if (this._versionAt.id === id) this._versionAt.t = list.length ? list[0].modified || 0 : 0; }).catch(() => {});
  }

  /** Before a save replaces the stored copy, keep that copy as a version if the last one is old enough. */
  async _autoVersion(json) {
    const prev = this._saved, at = this._versionAt;
    if (this.settings.versions === false || !prev || !at || prev.id !== this.designId || at.id !== this.designId) return;
    if (Date.now() - at.t < AUTO_EVERY_MS || prev.json === json) return;
    at.t = Date.now();
    try {
      let meta = prev.meta;
      if (!meta) meta = (await platform.listDesigns()).find((m) => m.id === prev.id) || {};
      await saveVersion(prev.id, prev.json, { name: meta.name, thumb: meta.thumb || '', shapes: meta.shapes });
    } catch (err) { console.warn('Could not keep a version', err); }
  }

  /** Keep the design as it is now as a named version. */
  async keepVersion(label) {
    const doc = this.editor.doc;
    doc.laser = this.laser.getDoc();
    doc.cnc = this.cnc.getDoc();
    doc.vcnc = this.vcnc.getDoc();
    try { return await saveVersion(this.designId, serializeDoc(doc), { name: doc.name, label, thumb: this.viewport.snapshot(240, 180), shapes: countShapes(doc.nodes) }); }
    catch (err) { console.warn(err); return false; }
  }

  /** Ctrl+S: save even with auto-save off, and say whether it worked. */
  async saveNow() {
    this.dirty = true;
    if (await this.flushSave(true)) toast('Saved');
    else if (!this.gizmo.dragging) toast('Could not save the design', 'error', 4000);
  }

  // ---------------------------------------------------------------- import / export
  /** A G-code file in the 3D workspace: ask which machine it is for, and hand it to that workspace. */
  openGcodeFile(file) {
    const m = modal({ title: 'G-code file', width: 480 });
    const go = (mode, ws) => { m.close(); this.setViewMode(mode); ws.importData([file]); };
    m.body.append(
      h('p', { class: 'modal-text' }, `${file.name} is G-code: the moves a machine makes. It opens in the workspace of that machine, where you can look at its path, run it, or add its lines to a drawing.`),
      h('div', { class: 'modal-actions' },
        button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
        button({ label: 'Open in the Laser workspace', icon: 'laser', cls: 'btn-outline', onClick: () => go('laser', this.laser) }),
        button({ label: 'Open in the CNC workspace', icon: 'cncMachine', cls: 'btn-primary', onClick: () => go('cnc', this.cnc) })),
    );
    return m;
  }

  async importDialog() {
    const files = await platform.openDialog({ title: 'Import', filters: IMPORT_FILTERS, multi: true });
    if (files.length) await this.importData(files);
  }

  async importData(files) {
    // G-code is for a machine, not a 3D shape: it opens in the workspace of that machine
    const gcode = files.find((f) => isGcodeName(f.name));
    if (gcode) { this.openGcodeFile(gcode); files = files.filter((f) => !isGcodeName(f.name)); if (!files.length) return; }
    const ed = this.editor;
    if (this.meshMode.active) await this.exitMeshMode(true);
    const res = await ed._busy(() => importFiles(files, { fitTo: Math.max(ed.doc.workplane.width, ed.doc.workplane.length) }));
    const fonts = new Set();
    walk(res.nodes, (n) => { if (n.kind === 'text' && n.params.font) fonts.add(n.params.font); });
    for (const f of fonts) await ensureFont(f);
    if (res.nodes.length) {
      const c = ed.viewCenterPoint();
      const fromDesign = files.length === 1 && /\.dabble$/i.test(files[0].name);
      for (const n of res.nodes) { if (!fromDesign) ed.placeAt(n, c.x, c.y); ed.addNode(n, { select: false, commit: false }); }
      ed.selection = new Set(res.nodes.map((n) => n.id));
      ed.sync();
      ed.commit();
      ed.emit('selection');
      toast(res.nodes.length === 1 ? 'Imported 1 object' : `Imported ${res.nodes.length} objects`);
    }
    for (const msg of res.messages) toast(msg, 'warn', 6000);
  }

  /** The layers, the time and the plastic of a print, and its G-code. */
  slice(selectedOnly = false) { return sliceDialog(this, { selectedOnly }); }

  async exportAs(format, selectedOnly, { fuse = true, parts = false, colors = false } = {}) {
    try {
      // parts: a .zip holding one file for each solid, instead of one file with everything in it
      const out = await this.editor._busy(() => (parts ? exportParts(this.editor, format, { selectedOnly }) : exportModel(this.editor, format, { selectedOnly, fuse, colors, ease: this.printer().ease })));
      const path = await platform.saveDialog({
        title: 'Export ' + out.extension.toUpperCase(), defaultName: `${this._fileBase()}${parts ? ' parts' : ''}.${out.extension}`,
        filters: [{ name: out.filterName, extensions: [out.extension] }], data: out.data,
      });
      if (path) toast(out.colors ? `Exported to ${path}: ${out.colors.length} colours (${out.colors.map((c) => c.name).join(', ')}), each a part of its own to give a filament in the slicer` : 'Exported to ' + path, 'info', out.colors ? 8000 : undefined);
    } catch (err) {
      toast(err.message || String(err), 'warn', 5000);
    }
  }

  /** Export to a temporary file and hand it to the user's slicer (or the default app for the file type). */
  async openInSlicer(selectedOnly = false) {
    try {
      const format = this.settings.slicerFormat === 'stl' ? 'stl' : '3mf';
      const out = await this.editor._busy(() => exportModel(this.editor, format, { selectedOnly, ease: this.printer().ease }));
      const res = await platform.openInSlicer({ name: `${this._fileBase()}.${out.extension}`, data: out.data });
      if (res && res.ok) toast(res.app ? `Opened in ${res.app}` : `Opened ${out.extension.toUpperCase()} with your default app`);
      else toast('Could not open a slicer' + (res && res.error ? ': ' + res.error : '') + '. Choose your slicer in Settings.', 'warn', 6000);
    } catch (err) {
      toast(err.message || String(err), 'warn', 5000);
    }
  }

  /** Top, front and side views with the overall sizes, on an A4 sheet. */
  async exportDrawing(format = 'pdf', selectedOnly = false) {
    try {
      const doc = this.editor.doc;
      const out = await this.editor._busy(() => exportDrawing(this.editor, format, { selectedOnly, units: doc.workplane.units === 'in' ? 'in' : 'mm', title: doc.name, date: new Date().toLocaleDateString() }));
      const path = await platform.saveDialog({ title: 'Save drawing', defaultName: `${this._fileBase()} drawing.${out.extension}`, filters: [{ name: out.filterName, extensions: [out.extension] }], data: out.data });
      if (path) toast('Saved the drawing to ' + path);
    } catch (err) {
      toast(err.message || String(err), 'warn', 5000);
    }
  }

  async _checkForUpdate() {
    if (this.settings.checkUpdates === false) return;
    const u = await platform.checkUpdate().catch(() => null);
    if (!u) return;
    const link = h('a', { href: '#', onClick: (e) => { e.preventDefault(); updateDialog(this, u); } }, 'Update now');
    toast(h('span', {}, `DabbleCAD ${u.latest} is available (you have ${u.current}). `, link), 'info', 15000);
  }

  async exportScreenshot() {
    const picture = this.viewport.screenshot();
    if (!picture) { toast('The 3D view is not ready yet. Try again in a moment.'); return; }
    const path = await platform.saveDialog({ title: 'Save picture', defaultName: `${this._fileBase()}.png`, filters: [{ name: 'PNG image', extensions: ['png'] }], data: dataUrlToBytes(picture) });
    if (path) toast('Saved picture to ' + path);
  }

  async saveCopy() {
    const path = await platform.saveDialog({ title: 'Save a copy', defaultName: `${this._fileBase()}.dabble`, filters: [{ name: 'DabbleCAD design', extensions: ['dabble'] }], data: serializeDoc(this.editor.doc) });
    if (path) toast('Saved a copy to ' + path);
  }

  _fileBase() { return (this.editor.doc.name || 'design').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'design'; }

  // ---------------------------------------------------------------- scribble
  async openSketch(node) {
    // the way it is made 3D can be changed in the Shape panel too: what the shape says now is what the sketch opens with
    const now = node && node.params.sketch ? { ...node.params.sketch, ...Object.fromEntries(['depth', 'mode', 'angle', 'axis', 'gap'].filter((k) => node.params[k] != null).map((k) => [k, node.params[k]])) } : null;
    const res = await sketchDialog(now);
    if (!res) return;
    const ed = this.editor;
    if (node && ed.node(node.id)) {
      node.params = { ...node.params, polys: res.polys, sketch: res.sketch, depth: res.depth, mode: res.mode, angle: res.angle, axis: res.axis, gap: res.gap, pid: uid('p') };
      ed.sync();
      ed.commit();
      ed.emit('selection');
    } else {
      const n = extrusionNode(res.polys, 'Sketch', res.depth, { sketch: res.sketch, mode: res.mode, angle: res.angle, axis: res.axis, gap: res.gap });
      n.color = '#3fa7a3';
      ed.addAtViewCenter(n);
    }
  }

  /** Click a face and the shape turns to sit on it. */
  async layFlat() {
    if (this.explode.on) this.explode.set(false); // faces are clicked on the real shapes
    const ok = await layFlatTool(this);
    if (ok) this.used.layflat = (this.used.layflat || 0) + 1;
    this.coach.check();
    return ok;
  }

  /** Local axes on or off (kept for next time). */
  setLocalAxes(on) {
    this.editor.setLocalAxes(on);
    this.patchSettings({ localAxes: !!on });
    this.axesBtn.classList.toggle('active', !!on);
    toast(on ? 'Local axes on: a shape that stands at an angle moves, resizes and turns along its own directions' : 'Local axes off: shapes move along the workplane', 'info', 4000);
  }

  /** Space the selection evenly along an axis ('x', 'y' or 'z'). */
  spaceEvenly(axis) {
    if (!this.editor.distribute(axis)) toast('Select three or more shapes to space them evenly');
  }

  /** The tools that do not have a button of their own. */
  moreToolItems() {
    const ed = this.editor, one = ed.movableNodes().length === 1, any = ed.doc.nodes.length > 0, some = ed.movableNodes().length > 0;
    return [
      { label: 'Align to face…', icon: 'mate', disabled: ed.doc.nodes.length < 2, onClick: () => alignFaceTool(this) },
      { label: 'Snap to point…', icon: 'snapPoint', disabled: !any, onClick: () => snapPointTool(this) },
      { label: 'Silhouette…', icon: 'silhouette', disabled: !ed.selection.size, onClick: () => silhouetteDialog(this) },
      { label: 'Plane cut…', icon: 'cut', disabled: !some, onClick: () => this.cutter.open() },
      'sep',
      { label: 'Lay flat on a face…', icon: 'drop', disabled: !any, onClick: () => this.layFlat() },
      { label: 'Arrange on the bed…', icon: 'pattern', disabled: !any, onClick: () => arrangeDialog(this) },
      { label: 'Split for printing…', icon: 'cut', disabled: !one, onClick: () => splitDialog(this) },
      { label: 'Print check…', icon: 'stats', disabled: !any, onClick: () => printCheckDialog(this, {}) },
      { label: 'Slice for printing…', icon: 'list', disabled: !any, onClick: () => this.slice() },
      { label: 'Colours by height…', icon: 'section', disabled: !one, onClick: () => colorBandsDialog(this) },
      { label: 'Filament painting…', icon: 'sun', onClick: () => filamentPaintingDialog(this) },
      'sep',
      { label: 'Fit one part into another…', icon: 'plug', disabled: ed.movableNodes().length !== 2, onClick: () => makeFitDialog(this) },
      { label: 'Cut out a test piece…', icon: 'cut', disabled: !any, onClick: () => testPieceTool(this) },
      { label: 'Fit test…', icon: 'ruler', onClick: () => fitTestDialog(this) },
      { label: 'My printer…', icon: 'settings', onClick: () => printerDialog(this) },
      'sep',
      { label: 'Bend, twist or taper…', icon: 'rotate', disabled: !one, onClick: () => deformDialog(this) },
      { label: 'Wrap round a cylinder…', icon: 'rotate', disabled: !ed.movableNodes().length, onClick: () => wrapDialog(this) },
      { label: 'Sweep along an outline…', icon: 'pencil', disabled: !one, onClick: () => sweepDialog(this) },
      { label: 'Texture…', icon: 'mesh', disabled: !one, onClick: () => textureDialog(this) },
      'sep',
      { label: 'Values…', icon: 'ruler', onClick: () => valuesDialog(this) },
      'sep',
      { label: 'Exploded view', icon: 'tools', checked: this.explode.on, disabled: !any, onClick: () => this.explode.toggle() },
      { label: 'Turntable animation (GIF)…', icon: 'camera', disabled: !any, onClick: () => turntableDialog(this) },
      'sep',
      { label: 'Lessons…', icon: 'help', onClick: () => lessonsDialog(this) },
    ];
  }

  moreTools(at) { popupMenu(this.moreToolItems(), at); }

  /** Put the selection over the middle of the workplane (the build surface). */
  centerOnGrid() {
    const ed = this.editor;
    if (!ed.movableNodes().length) return toast('Select a shape first, then Center on grid moves it to the middle of the workplane.');
    if (!ed.centerOnGrid()) toast('It is in the middle of the workplane already.');
  }

  /** Picture relief: a photo becomes a lithophane or a raised relief. */
  async openRelief(file = null) {
    const node = await reliefDialog(this, file);
    if (!node) return null;
    this.editor.addAtViewCenter(node);
    this.fit();
    return node;
  }

  /** Point-to-point measuring: the result is shown in the Mesh tools panel and as a note on screen. */
  measureTool() {
    this.showSideTab('mesh');
    return this.meshPanel.measure();
  }

  async openScribble(node) {
    const res = await scribbleDialog(node ? node.params.image : null);
    if (!res) return;
    const ed = this.editor;
    if (node && ed.node(node.id)) {
      node.params = { ...node.params, polys: res.polys, image: res.image, pid: uid('p') };
      ed.sync();
      ed.commit();
      ed.emit('selection');
    } else {
      const n = extrusionNode(res.polys, 'Scribble', 10, { image: res.image });
      n.color = '#00acc1';
      ed.addAtViewCenter(n);
    }
  }

  async renameNode(node) {
    if (!node) return;
    const name = await promptDialog('Rename', 'Name', node.name || kindName(node));
    if (name != null) { this.editor.rename(node.id, name.trim()); this.editor.emit('selection'); }
  }

  // ---------------------------------------------------------------- settings / theme / view
  patchSettings(patch) {
    Object.assign(this.settings, patch);
    platform.setSettings(patch);
    if ('shadows' in patch) this.viewport.setShadows(patch.shadows);
    if ('edges' in patch) this.editor.refreshOutlines();
    if ('showDims' in patch) this.gizmo.refresh();
    this.viewport.requestRender();
  }

  setTheme(theme) {
    this.settings.theme = theme;
    platform.setSettings({ theme });
    this._applyTheme();
  }

  _applyTheme() {
    const theme = effectiveTheme(this.settings.theme);
    document.documentElement.dataset.theme = theme;
    this.viewport.setTheme(theme);
    this.cnc.themeChanged();
    this.vcnc.themeChanged();
    this._syncThemeButton();
  }

  _syncThemeButton() {
    const light = effectiveTheme(this.settings.theme) === 'light';
    clear(this.themeBtn).append(icon(light ? 'moon' : 'sun'));
    this.themeBtn.title = light ? 'Switch to dark mode' : 'Switch to light mode';
  }

  toggleProjection() {
    const next = this.viewport.isOrtho ? 'perspective' : 'orthographic';
    this.viewport.setProjection(next);
    this.patchSettings({ projection: next });
    this._syncProjection();
  }

  _syncProjection() {
    clear(this.projBtn).append(icon(this.viewport.isOrtho ? 'ortho' : 'persp'));
    this.projBtn.title = this.viewport.isOrtho ? 'Orthographic view. Click for perspective (O)' : 'Perspective view. Click for orthographic (O)';
  }

  fit() {
    if (this._isVoxel() && this.voxels) {
      const box = new THREE.Box3().setFromObject(this.voxels);
      if (!box.isEmpty()) return this.viewport.fit(box);
    }
    this.editor.fitView();
  }

  refreshGridBar() {
    const wp = this.editor.doc.workplane;
    clear(this.snapSel);
    const unit = wp.units === 'in' ? 'in' : 'mm';
    const fmt = (v) => (v === 0 ? 'Off' : wp.units === 'in' ? `${+(v / 25.4).toFixed(4)} in (${v} mm)` : `${v.toFixed(v < 1 ? 2 : 1).replace(/0$/, '').replace(/\.$/, '.0')} mm`);
    const list = SNAPS.includes(wp.snap) ? SNAPS : [...SNAPS, wp.snap].sort((a, b) => a - b);
    for (const s of list) this.snapSel.append(h('option', { value: s }, fmt(s)));
    this.snapSel.value = String(wp.snap);
    void unit;
  }

  setViewMode(mode, silent = false) {
    if (mode === this.viewMode) return;
    if (this.meshMode.active) { this.meshMode.exit(true); this._updateBanner(); }
    if (this.cutter.on) this.cutter.close();
    this.viewMode = mode;
    for (const b of this.modeSeg.children) b.classList.toggle('active', b.dataset.mode === mode);
    // "laser" below means either flat workspace (laser or CNC): both replace the 3D view
    const cnc = mode === 'cnc', vcnc = mode === 'vcnc', laser = mode === 'laser' || cnc || vcnc, voxel = this._isVoxel();
    if (!laser) this.last3d = mode;
    this.wsTabs['3d'].classList.toggle('active', !laser);
    this.wsTabs.laser.classList.toggle('active', laser && !cnc && !vcnc);
    this.wsTabs.cnc.classList.toggle('active', cnc);
    this.wsTabs.vcnc.classList.toggle('active', vcnc);
    this.modeSeg.style.display = laser ? 'none' : '';
    this.editor.disabled = voxel || laser;
    document.getElementById('app').classList.toggle('laser-mode', laser && !cnc && !vcnc);
    document.getElementById('app').classList.toggle('cnc-mode', cnc);
    document.getElementById('app').classList.toggle('vcnc-mode', vcnc);
    this.laser.setActive(laser && !cnc && !vcnc);
    this.cnc.setActive(cnc);
    this.vcnc.setActive(vcnc);
    if (!laser) this.viewport.resize();
    if (voxel || laser) { this.editor.setTool('select'); this.editor.clearSelection(); if (this.section.on) this.section.set(false); if (this.explode.on) this.explode.set(false); }
    this.viewEl.classList.toggle('voxel-mode', voxel);
    this.voxelBar.classList.toggle('open', voxel);
    this.viewport.objects.visible = !voxel;
    if (voxel) this._rebuildVoxels(); else this._clearVoxels();
    if (!silent) this.viewport.requestRender();
  }

  _isVoxel() { return this.viewMode === 'blocks' || this.viewMode === 'bricks'; }
  /** One of the flat workspaces (laser, CNC, Visual CNC), which replace the 3D view and have their own shortcuts. */
  _isFlat() { return this.viewMode === 'laser' || this.viewMode === 'cnc' || this.viewMode === 'vcnc'; }

  _clearVoxels() {
    if (!this.voxels) return;
    this.viewport.scene.remove(this.voxels);
    disposeVoxels(this.voxels);
    this.voxels = null;
    this.viewport.requestRender();
  }

  async _rebuildVoxels() {
    if (!this._isVoxel()) return;
    const res = await this.editor._busy(() => buildVoxels(this.editor, { mode: this.viewMode, detail: +this.voxelDetail.value }));
    this._clearVoxels();
    if (!this._isVoxel()) { disposeVoxels(res.group); return; }
    this.voxels = res.group;
    this.viewport.scene.add(res.group);
    this.voxelInfo.textContent = res.count
      ? `${res.count.toLocaleString()} ${this.viewMode === 'bricks' ? 'bricks' : 'blocks'} · ${res.dims.join(' × ')}`
      : 'Add some shapes first';
    this.viewport.requestRender();
  }

  // ---------------------------------------------------------------- outliner
  toggleOutliner() {
    this.outliner.classList.toggle('open');
    this.btn.outliner.classList.toggle('active', this.outliner.classList.contains('open'));
    this._renderOutliner();
    this.viewport.resize();
  }

  _renderOutliner() {
    if (!this.outliner.classList.contains('open')) return;
    const ed = this.editor;
    if (!this._outline) {
      // the frame is built once, so the search box keeps its text and focus while the list changes
      const o = this._outline = { open: new Set(), query: '', count: h('span', { style: { flex: 1 } }), list: h('div', { class: 'outliner-list' }) };
      o.search = h('input', { class: 'input', type: 'search', placeholder: 'Find an object', 'aria-label': 'Find an object by name' });
      o.search.addEventListener('input', () => { o.query = o.search.value.trim().toLowerCase(); this._renderOutliner(); });
      o.search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { o.search.value = ''; o.query = ''; o.search.blur(); this._renderOutliner(); } });
      clear(this.outliner).append(h('div', { class: 'outliner-head' }, o.count, button({ icon: 'close', cls: 'btn-ghost', title: 'Close', onClick: () => this.toggleOutliner() })),
        h('div', { class: 'side-search outliner-search' }, icon('search', 15), o.search), o.list);
    }
    const o = this._outline, list = clear(o.list);
    const dotStyle = (n) => ({ background: n.hole ? 'radial-gradient(#7f8894 1.3px, transparent 1.5px) 0 0 / 5px 5px, #cfd5dc' : n.color });
    const labelled = (nodes) => {
      const counts = {};
      return nodes.map((n) => { const base = kindName(n); counts[base] = (counts[base] || 0) + 1; return { n, label: n.name || `${base} ${counts[base]}` }; });
    };
    const matches = (n, label) => label.toLowerCase().includes(o.query) || (n.children ? labelled(n.children).some((c) => matches(c.n, c.label)) : false);
    // the parts inside a group: shown for reference, a click selects the group they belong to
    const parts = (group, top, depth) => {
      for (const { n, label } of labelled(group.children)) {
        if (o.query && !matches(n, label)) continue;
        const row = h('div', { class: 'outliner-row outliner-part', style: { paddingLeft: 8 + depth * 14 + 'px' }, title: 'Part of a group. Double-click to edit the parts of the group.' },
          h('span', { class: 'dot', style: dotStyle(n) }), h('span', { class: 'name' }, label), n.hole ? h('span', { class: 'outliner-tag' }, 'hole') : null);
        row.addEventListener('click', () => { if (!top.hidden) ed.select([top.id]); });
        row.addEventListener('dblclick', () => { if (!ed.editing && !top.hidden && !top.locked) ed.enterGroup(top); });
        list.append(row);
        if (n.children && (o.open.has(n.id) || o.query)) parts(n, top, depth + 1);
      }
    };
    const rows = labelled(ed.doc.nodes);
    let shown = 0;
    for (const { n, label } of rows.reverse()) {
      if (o.query && !matches(n, label)) continue;
      shown += 1;
      const eye = h('button', { class: 'mini' + (n.hidden ? ' on' : ''), type: 'button', title: n.hidden ? 'Show' : 'Hide' }, icon(n.hidden ? 'eyeOff' : 'eye', 15));
      eye.addEventListener('click', (e) => { e.stopPropagation(); n.hidden = !n.hidden; if (n.hidden) ed.selection.delete(n.id); ed.sync(); ed.commit(); ed.emit('selection'); });
      const lock = h('button', { class: 'mini' + (n.locked ? ' on' : ''), type: 'button', title: n.locked ? 'Unlock' : 'Lock' }, icon(n.locked ? 'lock' : 'unlock', 15));
      lock.addEventListener('click', (e) => { e.stopPropagation(); n.locked = !n.locked; ed.commit(); ed.emit('selection'); });
      const isOpen = o.open.has(n.id) || (!!o.query && !!n.children);
      const twist = n.children
        ? h('button', { class: 'mini on outliner-twist', type: 'button', title: isOpen ? 'Hide the parts of this group' : 'Show the parts of this group', 'aria-expanded': isOpen ? 'true' : 'false' }, icon(isOpen ? 'chevron' : 'chevronRight', 14))
        : h('span', { class: 'outliner-twist' });
      if (n.children) twist.addEventListener('click', (e) => { e.stopPropagation(); if (o.open.has(n.id)) o.open.delete(n.id); else o.open.add(n.id); this._renderOutliner(); });
      const row = h('div', { class: 'outliner-row' + (ed.selection.has(n.id) ? ' selected' : '') + (n.hidden ? ' hidden-node' : '') },
        twist, h('span', { class: 'dot', style: dotStyle(n) }),
        h('span', { class: 'name' }, label), n.children ? h('span', { class: 'outliner-tag' }, String(n.children.length)) : null, lock, eye);
      row.addEventListener('click', (e) => { if (!n.hidden) ed.select([n.id], { toggle: e.shiftKey || e.ctrlKey }); });
      row.addEventListener('dblclick', () => this.renameNode(n));
      list.append(row);
      if (n.children && isOpen) parts(n, n, 1);
    }
    if (!rows.length) list.append(h('div', { class: 'side-empty' }, 'No objects yet. Drag a shape onto the workplane.'));
    else if (!shown) list.append(h('div', { class: 'side-empty' }, 'No objects match.'));
    o.count.textContent = o.query ? `Objects (${shown} of ${rows.length})` : `Objects (${rows.length})`;
  }

  // ---------------------------------------------------------------- state reflection
  _updateButtons() {
    const ed = this.editor;
    const n = ed.selection.size, movable = ed.movableNodes().length;
    const set = (id, enabled) => this.btn[id].classList.toggle('disabled', !enabled);
    set('copy', n > 0); set('paste', !!ed.clipboard); set('duplicate', n > 0); set('delete', movable > 0);
    set('undo', ed.history.canUndo); set('redo', ed.history.canRedo);
    set('group', movable > 1); set('intersect', movable > 1); set('bundle', movable > 1);
    set('ungroup', ed.movableNodes().some((x) => x.type === 'group'));
    set('align', movable > 0); set('mirror', movable > 0); set('center', movable > 0); set('drop', movable > 0); set('pattern', n > 0);
    set('showall', ed.doc.nodes.some((x) => x.hidden));
    this.btn.align.classList.toggle('active', ed.tool === 'align');
    this.btn.mirror.classList.toggle('active', ed.tool === 'mirror');
    this.btn.cruise.classList.toggle('active', ed.cruise);
  }

  _updateBanner() {
    const ed = this.editor;
    const text = {
      workplane: 'Click a face to put the workplane on it (Shift flips it). Click empty space to reset.',
      ruler: 'Click the workplane to place the ruler.',
      note: 'Click a shape or the workplane to pin a note.',
      place: 'Click or tap on the workplane or on a shape\'s face to place the shape. Hold Ctrl to ignore shapes.',
      align: ed.alignAnchor && ed.node(ed.alignAnchor)
        ? 'Aligning to the shape outlined in orange: it stays where it is and the others move to it. Click a dot to align; click that shape again to let everything move.'
        : ed.selection.size > 2 ? 'Click a dot to align, or a button at the end of a row to space the shapes evenly. To line shapes up with one that stays put, click that shape first.'
          : ed.selection.size > 1 ? 'Click a dot to align. To line shapes up with one that stays put, click that shape first.' : 'Click a dot to align. Select two or more shapes to line them up with each other.',
      mirror: 'Click an arrow to flip the selection.',
      pick: ed.picking ? ed.picking.prompt + (ed.picking.count > 1 ? ` (${ed.picking.points.length} of ${ed.picking.count})` : '') : '',
    }[ed.tool];
    clear(this.banner);
    if (this.cutter && this.cutter.on) return; // the plane cut has its own bar in the same place
    if (this.meshMode.active) {
      this.banner.append(h('span', {}, this.meshMode.sub === 'sculpt' ? 'Sculpting: drag on the shape. Shift smooths, Alt reverses the brush.' : 'Selecting faces: drag to select, Shift removes, double-click takes a whole piece.'),
        button({ label: 'Cancel', cls: 'btn-outline', onClick: () => this.exitMeshMode(false) }), button({ label: 'Done', cls: 'btn-primary', onClick: () => this.exitMeshMode(true) }));
      return;
    }
    if (text) this.banner.append(h('span', {}, text), h('kbd', {}, 'Esc'));
    else if (ed.editing) this.banner.append(h('span', {}, 'Editing a group: the solid shape shows the result, the faint shapes are its parts. Move, resize, add or delete parts, then finish.'), button({ label: 'Done', cls: 'btn-primary', onClick: () => ed.exitGroup() }));
    else if (ed.hasFrame) this.banner.append(h('span', {}, 'Temporary workplane active.'), button({ label: 'Reset workplane', cls: 'btn-outline', onClick: () => { ed.setFrame(null); this._updateBanner(); } }));
  }

  _updateStatus() {
    const ed = this.editor;
    const nodes = ed.selectedNodes();
    if (!nodes.length) { this.status.textContent = ''; return; }
    const b = ed.bounds(nodes);
    const u = ed.units, unit = u === 'brick' ? 'bricks' : u;
    const name = nodes.length === 1 ? (nodes[0].name || kindName(nodes[0])) : `${nodes.length} shapes`;
    // the name stands on its own, so it can be shown in the app's language
    clear(this.status).append(h('span', {}, name), b.isEmpty() ? ''
      : `  ·  ${formatLength(b.max.x - b.min.x, u)} × ${formatLength(b.max.y - b.min.y, u)} × ${formatLength(b.max.z - b.min.z, u)} ${i18n.t(unit)}`);
  }

  _contextMenu(e) {
    const ed = this.editor;
    if (ed.disabled) return;
    const hit = ed.pickNode(e);
    if (hit && !ed.selection.has(hit.node.id)) ed.select([hit.node.id]);
    else if (!hit) ed.clearSelection();
    const n = ed.selection.size, movable = ed.movableNodes();
    const hasGroup = movable.some((x) => x.type === 'group');
    const at = { x: e.clientX, y: e.clientY };
    if (!n) {
      // on the empty workplane, the copied shapes go where the click was (front-left corner there)
      const spot = ed.floorPoint(e);
      popupMenu([
        { label: spot ? 'Paste here' : 'Paste', icon: 'paste', shortcut: spot ? undefined : 'Ctrl+V', disabled: !ed.clipboard, onClick: () => ed.paste(false, spot) },
        { label: 'Select all', icon: 'select', shortcut: 'Ctrl+A', onClick: () => ed.selectAll() },
        { label: 'Show all', icon: 'bulb', shortcut: 'Ctrl+Shift+H', disabled: !ed.doc.nodes.some((x) => x.hidden), onClick: () => ed.showAll() },
        'sep',
        { label: 'Fit all in view', icon: 'fit', shortcut: 'F', onClick: () => this.fit() },
        { label: 'Home view', icon: 'home', onClick: () => this.viewport.home() },
        { label: 'Reset workplane', icon: 'workplane', disabled: !ed.hasFrame, onClick: () => { ed.setFrame(null); this._updateBanner(); } },
      ], at);
      return;
    }
    const locked = ed.selectedNodes().every((x) => x.locked);
    popupMenu([
      { label: 'Copy', icon: 'copy', shortcut: 'Ctrl+C', onClick: () => ed.copy() },
      { label: 'Cut', icon: 'cut', shortcut: 'Ctrl+X', disabled: !movable.length, onClick: () => ed.cut() },
      { label: 'Paste', icon: 'paste', shortcut: 'Ctrl+V', disabled: !ed.clipboard, onClick: () => ed.paste() },
      { label: 'Duplicate', icon: 'duplicate', shortcut: 'Ctrl+D', onClick: () => ed.duplicate() },
      { label: 'Delete', icon: 'trash', shortcut: 'Del', disabled: !movable.length, onClick: () => ed.deleteSelection() },
      'sep',
      { label: 'Group', icon: 'group', shortcut: 'Ctrl+G', disabled: movable.length < 2, onClick: () => ed.group('union') },
      { label: 'Intersect', icon: 'intersect', shortcut: 'Ctrl+I', disabled: movable.length < 2, onClick: () => ed.group('intersect') },
      { label: 'Bundle', icon: 'bundle', shortcut: 'Ctrl+B', disabled: movable.length < 2, onClick: () => ed.group('bundle') },
      { label: 'Ungroup', icon: 'ungroup', shortcut: 'Ctrl+Shift+G', disabled: !hasGroup, onClick: () => ed.ungroup() },
      'sep',
      { label: 'Make solid', shortcut: 'S', disabled: !movable.length, onClick: () => ed.setHole(false) },
      { label: 'Make hole', shortcut: 'H', disabled: !movable.length, onClick: () => ed.setHole(true) },
      { label: 'Transparent', shortcut: 'T', checked: movable.length > 0 && movable.every((x) => x.transparent), disabled: !movable.length, onClick: () => ed.toggleTransparent() },
      'sep',
      { label: 'Align', icon: 'align', shortcut: 'L', disabled: !movable.length, onClick: () => ed.setTool('align') },
      { label: 'Mirror', icon: 'mirror', shortcut: 'M', disabled: !movable.length, onClick: () => ed.setTool('mirror') },
      { label: 'Center on grid', icon: 'centerGrid', disabled: !movable.length, onClick: () => this.centerOnGrid() },
      { label: 'Drop to workplane', icon: 'drop', shortcut: 'D', disabled: !movable.length, onClick: () => ed.dropToWorkplane() },
      { label: 'Workplane on selection', icon: 'workplane', shortcut: 'Shift+W', onClick: () => { ed.workplaneAtSelection(); this._updateBanner(); } },
      'sep',
      { label: locked ? 'Unlock' : 'Lock', icon: locked ? 'unlock' : 'lock', shortcut: 'Ctrl+L', onClick: () => ed.toggleLock() },
      { label: 'Hide', icon: 'eyeOff', shortcut: 'Ctrl+H', onClick: () => ed.hideSelection() },
      { label: 'Rename…', icon: 'pencil', disabled: n !== 1, onClick: () => this.renameNode(ed.selectedNodes()[0]) },
      'sep',
      { label: 'Sculpt', icon: 'mesh', disabled: movable.length !== 1, onClick: () => this.meshPanel.enter('sculpt') },
      { label: 'Select faces', icon: 'select', disabled: movable.length !== 1, onClick: () => this.meshPanel.enter('select') },
      { label: 'Mesh tools…', icon: 'mesh', onClick: () => this.showSideTab('mesh') },
      'sep',
      { label: 'Save to Your Creations', icon: 'star', onClick: () => this.shapes.saveCreation() },
      { label: 'Details…', icon: 'stats', onClick: () => statsDialog(this) },
    ], at);
  }

  // ---------------------------------------------------------------- keyboard
  _key(e) {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (document.querySelector('.modal-backdrop')) return;
    if (this.dashboard.isOpen) { if (e.key === 'Escape') this.dashboard.hide(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key.toLowerCase() === 'k' || (e.shiftKey && e.key.toLowerCase() === 'p'))) { e.preventDefault(); e.stopPropagation(); commandPalette(this); return; }
    // Ctrl+Tab steps through the open designs, in every workspace
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); this._tabAction(() => this.cycleTab(e.shiftKey ? -1 : 1)); return; }
    if (this._isFlat()) return; // these workspaces have their own shortcuts
    const ed = this.editor;
    const ctrl = e.ctrlKey || e.metaKey, shift = e.shiftKey;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const done = () => { e.preventDefault(); e.stopPropagation(); };
    const voxel = this._isVoxel();

    if (this.meshMode.active) {
      // sculpting has its own undo and a few keys of its own; only view keys pass through
      const mode = this.meshMode;
      if (key === 'Escape') { done(); this.exitMeshMode(false); return; }
      if (key === 'Enter') { done(); this.exitMeshMode(true); return; }
      if (ctrl && key === 'z') { done(); if (shift) mode.redo(); else mode.undo(); return; }
      if (ctrl && key === 'y') { done(); mode.redo(); return; }
      if (!ctrl && (key === '[' || key === ']')) { done(); mode.setBrush({ size: Math.max(0.05, mode.brush.size * (key === ']' ? 1.15 : 1 / 1.15)) }); return; }
      if (ctrl && key === 'a' && mode.sub === 'select') { done(); mode.selectAll(); return; }
      if (!ctrl && key === 'i' && mode.sub === 'select') { done(); mode.selectInvert(); return; }
      if ((key === 'Delete' || key === 'Backspace') && mode.sub === 'select') { done(); mode.discard(); return; }
      if (ctrl || !['f', 'o', 'Home', '+', '=', '-', '_', '?', 'F1'].includes(key)) return;
    }

    if (this.cutter.on) {
      // a plane cut is being placed: Enter cuts, Esc gives up, and only the keys that move the view pass through
      if (key === 'Escape') { done(); this.cutter.close(); return; }
      if (key === 'Enter') { done(); this.cutter.apply(); return; }
      if (ctrl || !['f', 'o', 'Home', '+', '=', '-', '_', '?', 'F1'].includes(key)) return;
    }

    // view + file shortcuts work in every mode
    if (ctrl && key === 's') { done(); this.saveNow(); return; }
    if (ctrl && key === 'o') { done(); this.openFile(); return; }
    if (ctrl && key === 'n') { done(); this._tabAction(() => this.newDesign()); return; }
    if (ctrl && key === 'w') { done(); this._tabAction(() => this.closeTab()); return; }
    if (ctrl && key === 'e') { done(); exportDialog(this); return; }
    if (!ctrl && key === 'f') { done(); this.fit(); return; }
    if (!ctrl && key === 'o') { done(); this.toggleProjection(); return; }
    if (key === 'Home') { done(); this.viewport.home(); return; }
    if (!ctrl && (key === '+' || key === '=')) { done(); this.viewport.zoomBy(0.8); return; }
    if (!ctrl && (key === '-' || key === '_')) { done(); this.viewport.zoomBy(1.25); return; }
    if (key === '?' || key === 'F1') { done(); shortcutsDialog(this); return; }
    if (voxel) { if (key === 'Escape') this.setViewMode('design'); return; }

    if (key === 'Escape') {
      done();
      if (ed.placing) ed.cancelPlace();
      else if (ed.tool !== 'select') ed.setTool('select');
      else if (this.meshPanel.overlay || this.meshPanel.result) { this.meshPanel.result = null; this.meshPanel.clearOverlay(); this.meshPanel.render(); }
      else if (ed.selection.size) ed.clearSelection();
      else if (ed.editing) ed.exitGroup();
      return;
    }
    if (key === 'Delete' || key === 'Backspace') { done(); ed.deleteSelection(); return; }
    if (key.startsWith('Arrow')) {
      done();
      const k = shift ? 10 : 1;
      if (ctrl) { if (key === 'ArrowUp') ed.nudge(0, 0, k); else if (key === 'ArrowDown') ed.nudge(0, 0, -k); return; }
      if (key === 'ArrowLeft') ed.nudge(-k, 0, 0); else if (key === 'ArrowRight') ed.nudge(k, 0, 0);
      else if (key === 'ArrowUp') ed.nudge(0, k, 0); else ed.nudge(0, -k, 0);
      return;
    }
    if (ctrl) {
      const map = {
        c: () => ed.copy(), x: () => ed.cut(), v: () => ed.paste(shift), d: () => ed.duplicate(),
        z: () => (shift ? ed.redo() : ed.undo()), y: () => ed.redo(), a: () => ed.selectAll(),
        g: () => (shift ? ed.ungroup() : ed.group('union')), i: () => ed.group('intersect'), b: () => ed.group('bundle'),
        l: () => ed.toggleLock(), h: () => (shift ? ed.showAll() : ed.hideSelection()),
      };
      if (map[key]) { done(); map[key](); }
      return;
    }
    if (e.altKey) return;
    const map = {
      w: () => { if (shift) { ed.workplaneAtSelection(); this._updateBanner(); } else ed.setTool('workplane'); },
      r: () => ed.setTool('ruler'), n: () => ed.setTool('note'), l: () => ed.setTool('align'), m: () => ed.setTool('mirror'),
      x: () => this.section.toggle(), u: () => this.measureTool(),
      c: () => ed.toggleCruise(), d: () => ed.dropToWorkplane(), s: () => ed.setHole(false), h: () => ed.setHole(true), t: () => ed.toggleTransparent(),
    };
    if (map[key]) { done(); map[key](); }
  }
}
