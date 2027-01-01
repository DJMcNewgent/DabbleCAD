// Command palette: type a few letters to find any command, shape or design (Ctrl+K).
import { h, clear, icon } from './dom.js';
import { platform } from '../platform.js';
import { t } from '../i18n.js';
import { splitDialog, deformDialog, wrapDialog, sweepDialog, arrangeDialog, turntableDialog, alignFaceTool, snapPointTool, silhouetteDialog } from './printtools.js';
import { lessonsDialog } from './lessons.js';
import { CATALOG, CATEGORIES, nodeFromCatalog } from '../core/shapes.js';
import { EXPORT_FORMATS } from '../core/io.js';
import { settingsDialog, gridDialog, exportDialog, shortcutsDialog, statsDialog, patternDialog, aboutDialog } from './dialogs.js';
import { printCheckDialog } from './printdialog.js';
import { versionsDialog } from './versions.js';
import { printerDialog, fitTestDialog, makeFitDialog, testPieceTool } from './fitdialogs.js';
import { colorBandsDialog, filamentPaintingDialog } from './colordialogs.js';
import { valuesDialog } from './valuesdialog.js';
import { textureDialog } from './texturedialog.js';

/**
 * How well `query` matches `text`: every letter must appear in order. Letters at the start
 * of a word and runs of letters score higher. Returns 0 for no match.
 */
export function matchScore(query, text) {
  const q = query.toLowerCase().replace(/\s+/g, ''), t = text.toLowerCase();
  if (!q) return 1;
  const at = t.indexOf(query.toLowerCase().trim());
  let score = at === 0 ? 1000 : at > 0 ? (/\s/.test(t[at - 1]) ? 800 : 500) : 0;
  let ti = 0, run = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found < 0) return 0;
    const wordStart = found === 0 || /[\s:(/-]/.test(t[found - 1]);
    run = found === ti ? run + 1 : 0;
    score += 10 + (wordStart ? 30 : 0) + run * 8 - Math.min(8, found - ti);
    ti = found + 1;
  }
  return score - t.length * 0.2;
}

/** Everything the palette can do, for the app as it is right now. */
export function paletteCommands(app) {
  const ed = app.editor;
  const out = [];
  const add = (group, label, run, { shortcut = '', ic = '', ws = '', keywords = '' } = {}) => out.push({ group, label, run, shortcut, icon: ic, ws, keywords });
  const d3 = { ws: '3d' };

  add('File', 'New design', () => app.newDesign(), { shortcut: 'Ctrl+N', ic: 'plus', keywords: 'tab build plate another open' });
  add('File', 'Close this design\'s tab', () => app.closeTab(), { shortcut: 'Ctrl+W', ic: 'close', keywords: 'tabs' });
  if (app.tabs.length > 1) {
    add('File', 'Next open design', () => app.cycleTab(1), { shortcut: 'Ctrl+Tab', ic: 'chevronRight', keywords: 'tab switch other' });
    add('File', 'Close the other tabs', () => app.closeOtherTabs(), { ic: 'close', keywords: 'designs' });
  }
  add('File', 'Your designs', () => app.dashboard.show(), { ic: 'folder', keywords: 'library dashboard open' });
  add('File', 'Open a design file…', () => app.openFile(), { shortcut: 'Ctrl+O', ic: 'folder', keywords: 'step stp model' });
  add('File', 'Save', () => app.saveNow(), { shortcut: 'Ctrl+S', ic: 'check' });
  add('File', 'Save a copy as a file…', () => app.saveCopy(), { ic: 'export', keywords: 'dabble backup' });
  add('File', 'Version history…', () => versionsDialog(app), { ic: 'history', keywords: 'restore earlier undo backup snapshot' });
  add('File', 'Import…', () => app.importDialog(), { ic: 'import', ...d3, keywords: 'stl step stp obj glb 3mf svg png jpg' });
  add('File', 'Download / export…', () => exportDialog(app), { shortcut: 'Ctrl+E', ic: 'export', ...d3 });
  for (const f of EXPORT_FORMATS) add('File', `Export as ${f.id.toUpperCase()}`, () => app.exportAs(f.id, false), { ic: 'export', ...d3, keywords: f.hint });
  add('File', 'Export each part as its own STL (.zip)', () => app.exportAs('stl', false, { parts: true }), { ic: 'export', ...d3, keywords: 'separate split files 3mf' });
  add('File', 'Export a dimensioned drawing (PDF)', () => app.exportDrawing('pdf'), { ic: 'export', ...d3, keywords: 'plan views sizes print technical' });
  add('File', 'Export a dimensioned drawing (SVG)', () => app.exportDrawing('svg'), { ic: 'export', ...d3, keywords: 'plan views sizes technical' });
  add('File', 'Turntable animation (GIF)', () => turntableDialog(app), { ic: 'camera', ...d3, keywords: 'spin rotate video share movie' });
  add('File', 'Save a picture of the view', () => app.exportScreenshot(), { ic: 'camera', ...d3, keywords: 'screenshot png' });
  add('File', 'Print check', () => printCheckDialog(app, {}), { ic: 'stats', ...d3, keywords: '3d printing problems overhang' });
  add('File', 'Open in slicer', () => app.openInSlicer(false), { ic: 'export', ...d3 });
  add('File', 'Slice for printing: layers, time and G-code', () => app.slice(), { ic: 'list', ...d3, keywords: 'gcode slicer print preview filament infill' });
  add('File', 'Export a part for each colour (3MF)', () => app.exportAs('3mf', false, { colors: true }), { ic: 'export', ...d3, keywords: 'multi colour color ams mmu filament multicolor' });

  add('Edit', 'Undo', () => ed.undo(), { shortcut: 'Ctrl+Z', ic: 'undo', ...d3 });
  add('Edit', 'Redo', () => ed.redo(), { shortcut: 'Ctrl+Y', ic: 'redo', ...d3 });
  add('Edit', 'Copy', () => ed.copy(), { shortcut: 'Ctrl+C', ic: 'copy', ...d3 });
  add('Edit', 'Cut', () => ed.cut(), { shortcut: 'Ctrl+X', ic: 'cut', ...d3 });
  add('Edit', 'Paste', () => ed.paste(), { shortcut: 'Ctrl+V', ic: 'paste', ...d3 });
  add('Edit', 'Duplicate', () => ed.duplicate(), { shortcut: 'Ctrl+D', ic: 'duplicate', ...d3 });
  add('Edit', 'Delete', () => ed.deleteSelection(), { shortcut: 'Del', ic: 'trash', ...d3 });
  add('Edit', 'Select all', () => ed.selectAll(), { shortcut: 'Ctrl+A', ic: 'select', ...d3 });
  add('Edit', 'Group (union)', () => ed.group('union'), { shortcut: 'Ctrl+G', ic: 'group', ...d3, keywords: 'combine merge join' });
  add('Edit', 'Intersect', () => ed.group('intersect'), { shortcut: 'Ctrl+I', ic: 'intersect', ...d3, keywords: 'overlap' });
  add('Edit', 'Bundle', () => ed.group('bundle'), { shortcut: 'Ctrl+B', ic: 'bundle', ...d3 });
  add('Edit', 'Ungroup', () => ed.ungroup(), { shortcut: 'Ctrl+Shift+G', ic: 'ungroup', ...d3, keywords: 'split' });
  add('Edit', 'Make solid', () => ed.setHole(false), { shortcut: 'S', ...d3 });
  add('Edit', 'Make hole', () => ed.setHole(true), { shortcut: 'H', ...d3, keywords: 'cut subtract' });
  add('Edit', 'Transparent on / off', () => ed.toggleTransparent(), { shortcut: 'T', ...d3 });
  add('Edit', 'Lock / unlock', () => ed.toggleLock(), { shortcut: 'Ctrl+L', ic: 'lock', ...d3 });
  add('Edit', 'Hide', () => ed.hideSelection(), { shortcut: 'Ctrl+H', ic: 'eyeOff', ...d3 });
  add('Edit', 'Show all hidden shapes', () => ed.showAll(), { shortcut: 'Ctrl+Shift+H', ic: 'bulb', ...d3 });
  add('Edit', 'Rename…', () => app.renameNode(ed.selectedNodes()[0]), { ic: 'pencil', ...d3 });
  add('Edit', 'Save selection to Your Creations', () => app.shapes.saveCreation(), { ic: 'star', ...d3 });

  add('Tools', 'Align', () => ed.setTool('align'), { shortcut: 'L', ic: 'align', ...d3 });
  add('Tools', 'Mirror', () => ed.setTool('mirror'), { shortcut: 'M', ic: 'mirror', ...d3, keywords: 'flip' });
  add('Tools', 'Space evenly along X', () => app.spaceEvenly('x'), { ic: 'distribute', ...d3, keywords: 'distribute spacing gap equal spread' });
  add('Tools', 'Space evenly along Y', () => app.spaceEvenly('y'), { ic: 'distribute', ...d3, keywords: 'distribute spacing gap equal spread' });
  add('Tools', 'Space evenly along Z', () => app.spaceEvenly('z'), { ic: 'distribute', ...d3, keywords: 'distribute spacing gap equal spread stack' });
  add('Tools', 'Align to face', () => alignFaceTool(app), { ic: 'mate', ...d3, keywords: 'mate join faces together touch attach' });
  add('Tools', 'Snap to point', () => snapPointTool(app), { ic: 'snapPoint', ...d3, keywords: 'corner vertex move attach' });
  add('Tools', 'Silhouette: a plate in the outline of the selection', () => silhouetteDialog(app), { ic: 'silhouette', ...d3, keywords: 'shadow outline backing back plate base svg' });
  add('Tools', 'Plane cut', () => app.cutter.open(), { ic: 'cut', ...d3, keywords: 'slice split cut in two tilt' });
  add('Tools', 'Local axes on / off', () => app.setLocalAxes(!ed.localAxes), { ic: 'axes', ...d3, keywords: 'world own direction rotated move resize' });
  add('Tools', 'Center on grid', () => app.centerOnGrid(), { ic: 'centerGrid', ...d3, keywords: 'centre middle workplane build surface' });
  add('Tools', 'Drop to workplane', () => ed.dropToWorkplane(), { shortcut: 'D', ic: 'drop', ...d3 });
  add('Tools', 'Pattern: rows or a circle', () => patternDialog(app), { ic: 'pattern', ...d3, keywords: 'array repeat' });
  add('Tools', 'Cruise on / off', () => ed.toggleCruise(), { shortcut: 'C', ic: 'cruise', ...d3 });
  add('Tools', 'Workplane tool', () => ed.setTool('workplane'), { shortcut: 'W', ic: 'workplane', ...d3 });
  add('Tools', 'Workplane on selection', () => { ed.workplaneAtSelection(); app._updateBanner(); }, { shortcut: 'Shift+W', ic: 'workplane', ...d3 });
  add('Tools', 'Reset workplane', () => { ed.setFrame(null); app._updateBanner(); }, { ic: 'workplane', ...d3 });
  add('Tools', 'Ruler', () => ed.setTool('ruler'), { shortcut: 'R', ic: 'ruler', ...d3, keywords: 'measure' });
  add('Tools', 'Note', () => ed.setTool('note'), { shortcut: 'N', ic: 'note', ...d3 });
  add('Tools', 'Section view: cut the design open', () => app.section.toggle(), { shortcut: 'X', ic: 'section', ...d3, keywords: 'slice clip cross inside cutaway' });
  add('Tools', 'Measure between two points', () => app.measureTool(), { shortcut: 'U', ic: 'ruler', ...d3, keywords: 'distance length dimension' });
  add('Tools', 'Size, volume and weight', () => statsDialog(app), { ic: 'stats', ...d3, keywords: 'details statistics mass' });
  add('Tools', 'Sketch: draw an exact outline', () => app.openSketch(null), { ic: 'pencil', ...d3, keywords: 'extrude revolve revolution lathe spin turn axis' });
  add('Tools', 'Scribble: draw freehand', () => app.openScribble(null), { ic: 'pencil', ...d3 });
  add('Tools', 'Picture relief / lithophane…', () => app.openRelief(), { ic: 'camera', ...d3, keywords: 'photo image heightmap' });
  add('Tools', 'Lay flat on a face', () => app.layFlat(), { ic: 'drop', ...d3, keywords: 'orient print bed bottom rotate face down' });
  add('Tools', 'Arrange on the bed', () => arrangeDialog(app), { ic: 'pattern', ...d3, keywords: 'pack nest plate printer layout' });
  add('Tools', 'Split for printing: cut in two with pegs', () => splitDialog(app), { ic: 'cut', ...d3, keywords: 'cut halves dowel pin too big' });
  add('Tools', 'My printer', () => printerDialog(app), { ic: 'settings', ...d3, keywords: 'bed nozzle material fit tolerance clearance profile' });
  add('Tools', 'Fit test: measure how your printer fits', () => fitTestDialog(app), { ic: 'ruler', ...d3, keywords: 'tolerance clearance calibrate gap tight loose' });
  add('Tools', 'Fit one part into another', () => makeFitDialog(app), { ic: 'plug', ...d3, keywords: 'socket clearance cut hole tolerance mate pocket' });
  add('Tools', 'Cut out a test piece', () => testPieceTool(app), { ic: 'cut', ...d3, keywords: 'test slice joint try small print' });
  add('Tools', 'Colours by height', () => colorBandsDialog(app), { ic: 'section', ...d3, keywords: 'color change filament swap layer multi colour bands' });
  add('Tools', 'Filament painting from a picture', () => filamentPaintingDialog(app), { ic: 'sun', ...d3, keywords: 'hueforge picture photo color layers lithophane' });
  add('Tools', 'Texture: knurl, ribs, leather and more', () => textureDialog(app), { ic: 'mesh', ...d3, keywords: 'grip pattern surface emboss bumps honeycomb displacement' });
  add('Tools', 'Values: named numbers with sliders', () => valuesDialog(app), { ic: 'ruler', ...d3, keywords: 'parameters variables customize customizer formula' });
  add('Tools', 'Twist', () => deformDialog(app, 'twist'), { ic: 'rotate', ...d3, keywords: 'deform spiral' });
  add('Tools', 'Taper', () => deformDialog(app, 'taper'), { ic: 'rotate', ...d3, keywords: 'deform narrow draft' });
  add('Tools', 'Bend', () => deformDialog(app, 'bend'), { ic: 'rotate', ...d3, keywords: 'deform curve arch' });
  add('Tools', 'Wrap round a cylinder', () => wrapDialog(app), { ic: 'rotate', ...d3, keywords: 'text curved surface engrave emboss cup label' });
  add('Tools', 'Sweep along an outline', () => sweepDialog(app), { ic: 'pencil', ...d3, keywords: 'pipe tube path wire handle frame' });
  add('Tools', 'Exploded view', () => app.explode.toggle(), { ic: 'tools', ...d3, keywords: 'assembly parts apart' });
  add('Tools', 'Sculpt', () => app.meshPanel.enter('sculpt'), { ic: 'mesh', ...d3 });
  add('Tools', 'Select faces', () => app.meshPanel.enter('select'), { ic: 'mesh', ...d3 });
  add('Tools', 'Mesh tools', () => app.showSideTab('mesh'), { ic: 'mesh', ...d3, keywords: 'repair hollow cut analyse' });
  add('Tools', 'Edit grid: size and units', () => gridDialog(app), { ...d3, keywords: 'workplane bed printer inches' });

  add('View', 'Fit all in view', () => app.fit(), { shortcut: 'F', ic: 'fit', ...d3, keywords: 'zoom' });
  add('View', 'Home view', () => app.viewport.home(), { shortcut: 'Home', ic: 'home', ...d3 });
  add('View', 'Perspective / orthographic', () => app.toggleProjection(), { shortcut: 'O', ic: 'ortho', ...d3 });
  add('View', 'Objects list', () => app.toggleOutliner(), { ic: 'list', ...d3, keywords: 'outliner tree layers' });
  add('View', 'Switch dark / light mode', () => app.setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'), { ic: 'sun', keywords: 'theme' });
  add('View', '3D Design workspace', () => app.setViewMode(app.last3d || 'design'), { ic: 'cube' });
  add('View', 'Blocks view', () => app.setViewMode('blocks'), { ic: 'blocks', keywords: 'voxel' });
  add('View', 'Bricks view', () => app.setViewMode('bricks'), { ic: 'bricks' });
  add('View', 'Laser workspace', () => app.setViewMode('laser'), { ic: 'laser', keywords: 'engrave cut' });
  add('View', 'CNC workspace', () => app.setViewMode('cnc'), { ic: 'cncMachine', keywords: 'router mill carve' });
  add('View', 'Visual CNC workspace', () => app.setViewMode('vcnc'), { ic: 'cncPocket', keywords: 'router carve easy live preview depth' });

  add('Help', 'Settings', () => settingsDialog(app), { ic: 'settings', keywords: 'preferences options' });
  add('Help', 'Lessons', () => lessonsDialog(app), { ic: 'help', keywords: 'tutorial learn guide how to start' });
  add('Help', 'Keyboard shortcuts', () => shortcutsDialog(app), { shortcut: '?', ic: 'help' });
  add('Help', 'About DabbleCAD', () => aboutDialog(app), { ic: 'info', keywords: 'version licence' });

  const cats = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.name]));
  for (const entry of [...CATALOG, ...app.shapes.creations]) {
    const run = entry.special === 'sketch' ? () => app.openSketch(null) : entry.special === 'scribble' ? () => app.openScribble(null)
      : entry.special === 'relief' ? () => app.openRelief() : () => ed.addAtViewCenter(nodeFromCatalog(entry));
    add('Add shape', entry.name, run, { ic: 'cube', ...d3, keywords: (cats[entry.cat] || '') + ' ' + (entry.kind || '') + ' ' + (entry.keywords || '') });
  }
  return out;
}

let openPalette = null;

export function commandPalette(app) {
  if (openPalette) { openPalette.close(); return null; }
  const commands = paletteCommands(app);
  const input = h('input', { class: 'palette-input', type: 'text', placeholder: 'Search commands, shapes and designs…', spellcheck: false, 'aria-label': 'Search commands, shapes and designs' });
  const list = h('div', { class: 'palette-list', role: 'listbox' });
  const el = h('div', { class: 'palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Command palette' }, h('div', { class: 'palette-head' }, icon('search', 18), input), list);
  // "modal-backdrop" keeps the editor's own shortcuts quiet while this is open
  const backdrop = h('div', { class: 'modal-backdrop palette-backdrop', onMousedown: (e) => { if (e.target === backdrop) close(); } }, el);
  let shown = [], active = 0;

  // saved designs are found by name too
  platform.listDesigns().then((designs) => {
    for (const d of designs) {
      if (d.id === app.designId) continue;
      commands.push({ group: 'Open design', label: d.name || 'Untitled', run: () => app.openDesign(d.id), shortcut: '', icon: 'folder', ws: '', keywords: '' });
    }
    if (input.value.trim()) render();
  }).catch(() => {});

  function render() {
    const q = input.value.trim();
    if (!q) shown = commands.filter((c) => c.group !== 'Add shape' && c.group !== 'Open design');
    else {
      // a command is found by its name in the app's language, and by its English name and keywords as well
      const own = (c) => { const label = t(c.label); return label === c.label ? 0 : Math.max(matchScore(q, label), matchScore(q, t(c.group) + ' ' + label) * 0.9); };
      shown = commands.map((c) => ({ c, s: Math.max(matchScore(q, c.label), matchScore(q, c.group + ' ' + c.label) * 0.9, c.keywords ? matchScore(q, c.keywords) * 0.6 : 0, own(c)) }))
        .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 60).map((x) => x.c);
    }
    active = Math.min(active, Math.max(0, shown.length - 1));
    clear(list);
    if (!shown.length) { list.append(h('div', { class: 'palette-empty' }, 'Nothing matches.')); return; }
    shown.forEach((c, i) => {
      const row = h('div', { class: 'palette-row' + (i === active ? ' active' : ''), role: 'option', 'aria-selected': i === active ? 'true' : 'false' },
        h('span', { class: 'menu-icon' }, c.icon ? icon(c.icon, 16) : null),
        h('span', { class: 'palette-label' }, c.label),
        h('span', { class: 'palette-group' }, c.group),
        c.shortcut ? h('span', { class: 'menu-shortcut' }, c.shortcut) : null);
      row.addEventListener('mousemove', () => { if (active !== i) { active = i; mark(); } });
      row.addEventListener('click', () => run(c));
      list.append(row);
    });
  }
  const mark = () => {
    [...list.children].forEach((row, i) => { row.classList.toggle('active', i === active); row.setAttribute('aria-selected', i === active ? 'true' : 'false'); });
    const row = list.children[active];
    if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
  };
  function close() {
    backdrop.remove();
    document.removeEventListener('keydown', onKey, true);
    openPalette = null;
  }
  function run(c) {
    close();
    const flat = app._isFlat();
    if (c.ws === '3d' && flat) app.setViewMode(app.last3d || 'design');
    try { Promise.resolve(c.run()).catch((err) => console.error(err)); } catch (err) { console.error(err); }
  }
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopPropagation();
      if (shown.length) { active = (active + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length; mark(); }
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (shown[active]) run(shown[active]); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopPropagation(); close(); return; }
    e.stopPropagation(); // typing goes to the search box only
  };
  input.addEventListener('input', () => { active = 0; render(); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(backdrop);
  render();
  input.focus();
  openPalette = { close, input, list, run: (i = active) => shown[i] && run(shown[i]), shown: () => shown };
  return openPalette;
}
