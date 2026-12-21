// Dialogs: settings, grid, export, shortcuts, statistics, pattern, notes.
import { h, modal, button, toast, clear } from './dom.js';
import { platform, isDesktop, deviceName } from '../platform.js';
import { EXPORT_FORMATS } from '../core/io.js';
import { formatLength } from '../view/gizmo.js';
import { countShapes } from '../core/doc.js';
import { printCheckDialog } from './printdialog.js';
import { printerDialog } from './fitdialogs.js';
import * as i18n from '../i18n.js';

const toggle = (checked, onChange) => {
  const input = h('input', { type: 'checkbox', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { class: 'switch' }, input, h('i'));
};
const row = (title, hint, control) => h('div', { class: 'set-row' }, h('div', { class: 'set-text' }, title, hint ? h('small', {}, hint) : null), control);

export async function settingsDialog(app) {
  const s = app.settings;
  const m = modal({ title: 'Settings', width: 620 });
  const gpu = await platform.gpuInfo();
  const renderer = app.viewport.gpuName();
  const software = /swiftshader|llvmpipe|software|basic render/i.test(renderer || '');
  const gpuOn = s.gpu !== 'off';
  let pendingRestart = false;
  const restartNote = h('div', { class: 'insp-note', style: { display: 'none' } }, 'Restart DabbleCAD to apply this change. ',
    button({ label: 'Restart now', cls: 'btn-primary', onClick: async () => { if (await app.confirmLeaveAll()) platform.relaunch(); } }));
  const needRestart = () => { pendingRestart = true; restartNote.style.display = ''; };

  const themeSeg = h('div', { class: 'segmented' });
  const themeBtn = (id, label) => {
    const b = button({ label, cls: s.theme === id ? 'active' : '', onClick: () => { app.setTheme(id); [...themeSeg.children].forEach((c) => c.classList.toggle('active', c === b)); } });
    return b;
  };
  themeSeg.append(themeBtn('system', 'System'), themeBtn('dark', 'Dark'), themeBtn('light', 'Light'));

  const gpuSel = h('select', { class: 'select' },
    h('option', { value: 'auto' }, 'Use GPU when available (recommended)'),
    h('option', { value: 'off' }, 'Software rendering (CPU only)'));
  gpuSel.value = gpuOn ? 'auto' : 'off';
  gpuSel.addEventListener('change', () => { app.patchSettings({ gpu: gpuSel.value }); needRestart(); });

  const status = !gpu.hardwareAcceleration
    ? h('span', { class: 'gpu-warn' }, 'Software rendering is active (GPU acceleration is turned off).')
    : software
      ? h('span', { class: 'gpu-warn' }, 'No usable GPU was detected, so DabbleCAD is rendering on the CPU.')
      : h('span', { class: 'gpu-ok' }, 'GPU acceleration is active.');
  const range = (key, min, max, step) => {
    const input = h('input', { type: 'range', min, max, step, value: s[key] });
    input.addEventListener('input', () => app.patchSettings({ [key]: parseFloat(input.value) }));
    return input;
  };

  // Downloads folder: where exported models, G-code and pictures go
  const downloadsNote = h('span', {}, 'Where exported models, G-code and pictures are saved.');
  const clearDownloads = button({ label: 'Use default', cls: 'btn-ghost', title: 'Go back to your computer\'s Downloads folder', onClick: async () => { await app.patchSettings({ downloadDir: '' }); showDownloads(); } });
  const showDownloads = async () => {
    const info = isDesktop ? await platform.downloadsInfo() : null;
    if (!info) return;
    downloadsNote.textContent = info.chosen ? info.chosen : `Not set: exports start in ${info.folder || 'your Downloads folder'}, or wherever you saved last.`;
    clearDownloads.style.display = info.chosen ? '' : 'none';
  };
  const downloadsRow = row('Downloads folder', downloadsNote, h('div', { class: 'set-btns' },
    button({ label: 'Choose…', icon: 'folder', cls: 'btn-outline', onClick: async () => { const p = await platform.pickFolder({ title: 'Choose where downloads go' }); if (p) { await app.patchSettings({ downloadDir: p }); toast('Downloads folder set'); showDownloads(); } } }),
    button({ label: 'Open', cls: 'btn-ghost', onClick: () => platform.openDownloads() }),
    clearDownloads));
  showDownloads();

  // Language: the ones that come with the app, and any file a translator loads to try out
  const LANG_FILES = [{ name: 'Language files', extensions: ['json'] }];
  const reopen = () => { m.close(); settingsDialog(app); };
  const langs = i18n.languages(), current = langs.find((l) => l.code === i18n.language()) || langs[0];
  const langSel = h('select', { class: 'select', translate: false, 'aria-label': 'Language' },
    langs.map((l) => h('option', { value: l.code }, l.name + (l.custom ? ' ●' : l.done < 100 ? ` (${l.done}%)` : ''))));
  langSel.value = current.code;
  langSel.addEventListener('change', async () => { await app.setLanguage(langSel.value); reopen(); });
  const addLang = async () => {
    const picked = await platform.openDialog({ title: 'Add a language file', filters: LANG_FILES });
    if (!picked || !picked.length) return;
    try {
      const data = picked[0].data;
      const code = i18n.addLanguageFile(typeof data === 'string' ? data : new TextDecoder().decode(data));
      await app.setLanguage(code);
      toast('Language added');
      reopen();
    } catch (err) { toast(err.message, 'warn', 6000); }
  };
  const saveTemplate = async () => {
    const text = await i18n.templateFor(current.code);
    const saved = await platform.saveDialog({ title: 'Save the file to translate', defaultName: `dabblecad-${current.code === 'en' ? 'language' : current.code}.json`, filters: LANG_FILES, data: text });
    if (saved) toast('Saved. Fill in the translations, then add the file here.', 'info', 6000);
  };
  const langGroup = h('div', { class: 'set-group' }, h('h4', {}, 'Language'),
    row('Language', 'The translations are first drafts and are still being checked. A text with no translation yet is shown in English.', langSel),
    row('Translate DabbleCAD', 'Save the list of the app\'s texts, fill in your language and add the file to try it at once.', h('div', { class: 'set-btns' },
      button({ label: 'Save the file to translate', cls: 'btn-outline', title: current.code === 'en' ? 'Every English text, ready to fill in' : 'Every English text, with the translations this language already has', onClick: saveTemplate }),
      button({ label: 'Add a language file…', cls: 'btn-outline', onClick: addLang }),
      current.custom ? button({ label: 'Remove', cls: 'btn-ghost', title: 'Remove this language file from this device', onClick: async () => { i18n.removeLanguageFile(current.code); await app.setLanguage(current.code); reopen(); } }) : null)));

  m.body.append(
    langGroup,
    h('div', { class: 'set-group' }, h('h4', {}, 'Appearance'),
      row('Theme', 'DabbleCAD starts in dark mode; switch to light any time.', themeSeg),
      row('Shadows', 'Soft shadows on the workplane.', toggle(s.shadows !== false, (v) => app.patchSettings({ shadows: v }))),
      row('Show edges', 'Draw outline edges on every shape.', toggle(!!s.edges, (v) => app.patchSettings({ edges: v }))),
      row('Dimension labels', 'Show editable sizes next to the selection.', toggle(s.showDims !== false, (v) => app.patchSettings({ showDims: v })))),
    h('div', { class: 'set-group' }, h('h4', {}, 'Graphics'),
      row('Rendering', 'Changing this needs a restart.', gpuSel),
      h('div', { class: 'gpu-box' }, status, h('br'), 'Renderer: ' + (renderer || 'unknown'),
        s.gpuAutoDisabled ? [h('br'), 'GPU acceleration was switched off automatically after the graphics driver crashed.'] : null),
      row('Anti-aliasing', 'Smoother edges; turn off on slow machines. Needs a restart.', toggle(s.antialias !== false, (v) => { app.patchSettings({ antialias: v }); needRestart(); })),
      restartNote),
    h('div', { class: 'set-group' }, h('h4', {}, 'Navigation'),
      row('Orbit speed', 'Right-drag (or Ctrl + left-drag) to orbit.', range('orbitSpeed', 0.3, 2.5, 0.1)),
      row('Zoom speed', 'Scroll to zoom toward the cursor.', range('zoomSpeed', 0.3, 2.5, 0.1)),
      row('Invert zoom direction', null, toggle(!!s.zoomInvert, (v) => app.patchSettings({ zoomInvert: v })))),
    h('div', { class: 'set-group' }, h('h4', {}, 'Files'),
      row('Auto-save', 'Designs are saved to your library as you work.', toggle(s.autosave !== false, (v) => app.patchSettings({ autosave: v }))),
      row('Version history', 'Keeps an earlier copy of a design every ten minutes or so while you work, so you can go back. Open it with the clock button beside the design name.', toggle(s.versions !== false, (v) => app.patchSettings({ versions: v }))),
      isDesktop ? row('Design library', 'Where DabbleCAD keeps your designs.', button({ label: 'Open folder', icon: 'folder', cls: 'btn-outline', onClick: () => platform.openDesignsFolder() })) : null,
      isDesktop ? downloadsRow : null,
      isDesktop ? row('Ask where to save each time', 'Off saves exports straight into the downloads folder without asking. Nothing is overwritten: a second "part.stl" becomes "part (2).stl".', toggle(s.askWhereToSave !== false, (v) => app.patchSettings({ askWhereToSave: v }))) : null),
    h('div', { class: 'set-group' }, h('h4', {}, '3D printing'),
      row('My printer', (() => { const p = app.printer(); return `${p.bed.x} × ${p.bed.y} × ${p.bed.z} mm, ${p.nozzle} mm nozzle, ${p.material}, parts fit with ${p.fit} mm of room. The print check, the fit tools and slicing use these.`; })(), button({ label: 'Change…', cls: 'btn-outline', onClick: () => { m.close(); printerDialog(app); } })),
      !isDesktop ? null : row('Slicer', s.slicerPath ? s.slicerPath : 'Not set: "Open in slicer" uses whatever app opens 3MF files on this computer.', h('div', { class: 'set-btns' },
        button({ label: 'Choose…', cls: 'btn-outline', onClick: async () => { const p = await platform.pickApp(); if (p) { app.patchSettings({ slicerPath: p }); toast('Slicer set'); m.close(); settingsDialog(app); } } }),
        s.slicerPath ? button({ label: 'Clear', cls: 'btn-ghost', onClick: () => { app.patchSettings({ slicerPath: '' }); m.close(); settingsDialog(app); } }) : null)),
      !isDesktop ? null : row('Send to slicer as STL', 'Off sends 3MF, which keeps colours and separate parts.', toggle(s.slicerFormat === 'stl', (v) => app.patchSettings({ slicerFormat: v ? 'stl' : '3mf' })))),
    isDesktop ? h('div', { class: 'set-group' }, h('h4', {}, 'Updates'),
      row(`You have version ${s.version || ''}`, 'Looks on GitHub for a newer release, downloads it and installs it. Your designs and settings are kept.', button({ label: 'Check for updates', cls: 'btn-outline', onClick: () => { m.close(); updateDialog(app); } })),
      row('Tell me about new versions', 'Asks GitHub for the latest release when the app starts. Nothing about you or your designs is sent. Turn off to stay fully offline.', toggle(s.checkUpdates !== false, (v) => app.patchSettings({ checkUpdates: v })))) : null,
    h('div', { class: 'set-group' }, h('h4', {}, 'About'),
      row(`DabbleCAD ${s.version || ''}`, 'Created by DJMcNewgent · open source under the Apache License 2.0.', button({ label: 'About', icon: 'info', cls: 'btn-outline', onClick: () => aboutDialog(app) }))));
  void pendingRestart;
}

const BED_PRESETS = [
  ['Default', 200, 200], ['Bambu Lab A1 mini', 180, 180], ['Bambu Lab X1 / P1 / A1', 256, 256], ['Prusa MK4 / MK3S+', 250, 210],
  ['Prusa MINI+', 180, 180], ['Prusa XL', 360, 360], ['Creality Ender 3', 220, 220], ['Creality K1', 220, 220], ['Creality Ender 5 Plus', 350, 350],
  ['Anycubic Kobra 2', 220, 220], ['Elegoo Neptune 4', 225, 225], ['Ultimaker S5', 330, 240], ['MakerBot Replicator+', 295, 195],
  ['Glowforge (laser bed)', 495, 279], ['Large', 500, 500], ['Extra large', 1000, 1000],
];

export function gridDialog(app) {
  const ed = app.editor;
  const wp = ed.doc.workplane;
  const m = modal({ title: 'Edit Grid', width: 440 });
  const units = h('select', { class: 'select' }, h('option', { value: 'mm' }, 'Millimeters'), h('option', { value: 'in' }, 'Inches'), h('option', { value: 'brick' }, 'Bricks'));
  units.value = wp.units;
  const preset = h('select', { class: 'select' }, h('option', { value: '' }, 'Custom'), BED_PRESETS.map(([name, w, l], i) => h('option', { value: i }, `${name} (${w} × ${l} mm)`)));
  const hit = BED_PRESETS.findIndex(([, w, l]) => w === wp.width && l === wp.length);
  preset.value = hit >= 0 ? String(hit) : '';
  const width = h('input', { class: 'input', type: 'number', min: 10, max: 2000, step: 1, value: wp.width });
  const length = h('input', { class: 'input', type: 'number', min: 10, max: 2000, step: 1, value: wp.length });
  preset.addEventListener('change', () => { const p = BED_PRESETS[+preset.value]; if (preset.value !== '' && p) { width.value = p[1]; length.value = p[2]; } });
  for (const i of [width, length]) i.addEventListener('input', () => { preset.value = ''; });
  m.body.append(
    h('label', { class: 'field' }, h('span', {}, 'Units'), units),
    h('label', { class: 'field' }, h('span', {}, 'Presets'), preset),
    h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, 'Width (mm)'), width), h('label', { class: 'field' }, h('span', {}, 'Length (mm)'), length)),
    h('div', { class: 'modal-actions' },
      button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
      button({ label: 'Update Grid', cls: 'btn-primary', onClick: () => {
        const w = Math.min(2000, Math.max(10, parseFloat(width.value) || 200)), l = Math.min(2000, Math.max(10, parseFloat(length.value) || 200));
        ed.setWorkplane({ units: units.value, width: w, length: l });
        app.refreshGridBar();
        app.viewport.home();
        m.close();
      } })));
}

export function exportDialog(app) {
  const ed = app.editor;
  const m = modal({ title: 'Download', width: 520 });
  let selectedOnly = false;
  let fuse = true;
  let parts = false;
  let colors = false;
  const seg = h('div', { class: 'segmented' });
  const all = button({ label: 'Everything in the design', cls: 'active', onClick: () => set(false) });
  const sel = button({ label: 'The selected shapes', cls: ed.selection.size ? '' : 'disabled', onClick: () => set(true) });
  const set = (v) => { selectedOnly = v; all.classList.toggle('active', !v); sel.classList.toggle('active', v); };
  seg.append(all, sel);
  const grid = h('div', { class: 'format-grid' });
  for (const f of EXPORT_FORMATS) {
    const b = h('button', { class: 'format-btn', type: 'button' }, h('b', {}, '.' + f.id.toUpperCase()), h('small', {}, f.hint));
    b.addEventListener('click', async () => {
      if (parts && f.id === 'svg') { toast('The SVG outline is always one drawing. Untick “A separate file for each part” for SVG.', 'warn', 5000); return; }
      m.close(); await app.exportAs(f.id, selectedOnly, { fuse, parts, colors });
    });
    grid.append(b);
  }
  const shot = h('button', { class: 'format-btn', type: 'button' }, h('b', {}, '.PNG'), h('small', {}, 'Picture of the current view'));
  shot.addEventListener('click', async () => { m.close(); await app.exportScreenshot(); });
  const file = h('button', { class: 'format-btn', type: 'button' }, h('b', {}, '.DABBLE'), h('small', {}, 'Editable DabbleCAD design file'));
  file.addEventListener('click', async () => { m.close(); await app.saveCopy(); });
  const drawPdf = h('button', { class: 'format-btn', type: 'button' }, h('b', {}, 'Drawing .PDF'), h('small', {}, 'Top, front and side views with sizes, to print'));
  drawPdf.addEventListener('click', async () => { m.close(); await app.exportDrawing('pdf', selectedOnly); });
  const drawSvg = h('button', { class: 'format-btn', type: 'button' }, h('b', {}, 'Drawing .SVG'), h('small', {}, 'The same drawing, for editing'));
  drawSvg.addEventListener('click', async () => { m.close(); await app.exportDrawing('svg', selectedOnly); });
  grid.append(shot, file, drawPdf, drawSvg);
  m.body.append(h('div', { class: 'field' }, h('span', {}, 'Include'), seg), h('div', { class: 'field' }, h('span', {}, 'Format'), grid),
    h('label', { class: 'check' }, (() => { const cb = h('input', { type: 'checkbox', checked: true }); cb.addEventListener('change', () => { fuse = cb.checked; }); return cb; })(), 'Fuse overlapping shapes into one solid (STL)'),
    h('label', { class: 'check', title: 'Each shape or group is saved as its own file, moved to the middle of the plate and set down on it. The files come together in one .zip.' }, (() => { const cb = h('input', { type: 'checkbox' }); cb.addEventListener('change', () => { parts = cb.checked; }); return cb; })(), 'A separate file for each part (STL, 3MF, OBJ or GLB, in one .zip)'),
    h('label', { class: 'check', title: 'For a printer with several filaments. Every colour of the design becomes a closed part of its own inside one object: open the file in your slicer and give each part a filament. Paint on a mesh becomes a skin 1 mm deep.' }, (() => { const cb = h('input', { type: 'checkbox' }); cb.dataset.key = 'colors'; cb.addEventListener('change', () => { colors = cb.checked; }); return cb; })(), 'A part for each colour, for a multi-colour printer (3MF)'),
    h('div', { class: 'insp-note' }, 'Holes are never exported on their own. Hidden shapes are skipped. Sizes are in millimetres.'),
    h('div', { class: 'modal-actions' },
      button({ label: 'Print check', icon: 'stats', cls: 'btn-outline', title: 'Look for problems before you print', onClick: () => { m.close(); printCheckDialog(app, { selectedOnly }); } }),
      button({ label: 'Slice…', icon: 'list', cls: 'btn-outline', title: 'See the layers, the print time and the plastic, and save G-code for the printer', onClick: () => { m.close(); app.slice(selectedOnly); } }),
      isDesktop ? button({ label: 'Open in slicer', icon: 'export', cls: 'btn-outline', title: 'Send the design straight to your slicer', onClick: () => { m.close(); app.openInSlicer(selectedOnly); } }) : null));
}

const SHORTCUTS = [
  ['Viewing', [['Orbit', 'Right-drag  ·  Ctrl + drag'], ['Pan', 'Both mouse buttons + drag  ·  Middle-drag  ·  Shift + right-drag'], ['Zoom', 'Scroll  ·  + / −'], ['Fit view to selection', 'F'], ['Home view', 'Home'], ['Perspective / orthographic', 'O']]],
  ['Moving shapes', [['Move along X / Y', 'Arrow keys'], ['Move along Z', 'Ctrl + ↑ / ↓'], ['Move ×10', 'Shift + arrows'], ['Constrain to one axis', 'Shift + drag'], ['Drag a copy', 'Alt + drag'], ['Drop to workplane', 'D'], ['Cruise (snap onto shapes)', 'C']]],
  ['Resizing and rotating', [['Uniform scale', 'Shift + handle'], ['Scale from centre', 'Alt + handle'], ['Rotate in 45° steps', 'Shift + rotate'], ['Type a size', 'Click a dimension'], ['Type a sum or a unit in any size box', '25.4*2  ·  1/4in']]],
  ['Shape properties', [['Solid', 'S'], ['Hole', 'H'], ['Transparent', 'T'], ['Lock / unlock', 'Ctrl + L'], ['Hide', 'Ctrl + H'], ['Show all', 'Ctrl + Shift + H']]],
  ['Tools', [['Workplane', 'W'], ['Workplane on selection', 'Shift + W'], ['Ruler', 'R'], ['Notes', 'N'], ['Section view', 'X'], ['Measure two points', 'U'], ['Align', 'L'], ['Mirror', 'M'], ['Cancel tool', 'Esc']]],
  ['Mesh tools (sculpt and select faces)', [['Sculpt / select', 'Drag on the shape'], ['Smooth while sculpting', 'Shift + drag'], ['Reverse the brush', 'Alt + drag'], ['Remove faces from the selection', 'Shift + drag'], ['Select a connected piece', 'Double-click'], ['Brush size', '[  ·  ]'], ['Undo / redo a stroke', 'Ctrl + Z / Ctrl + Y'], ['Delete selected faces', 'Del'], ['Done / Cancel', 'Enter / Esc']]],
  ['Commands', [['Search every command, shape and design', 'Ctrl + K'], ['Copy / Cut / Paste', 'Ctrl + C / X / V'], ['Paste in place', 'Ctrl + Shift + V'], ['Duplicate and repeat', 'Ctrl + D'], ['Delete', 'Del'], ['Undo / Redo', 'Ctrl + Z / Ctrl + Y'], ['Select all', 'Ctrl + A'],
    ['New design in a new tab', 'Ctrl + N'], ['Next / previous open design', 'Ctrl + Tab / Ctrl + Shift + Tab'], ['Close the design\'s tab', 'Ctrl + W'],
    ['Group (union)', 'Ctrl + G'], ['Intersect group', 'Ctrl + I'], ['Bundle', 'Ctrl + B'], ['Ungroup', 'Ctrl + Shift + G'], ['Add to / remove from selection', 'Shift + click'], ['Box select', 'Drag on empty space']]],
];

/** The help document: every button and tool, one workspace at a time. */
export const HELP_URL = 'https://github.com/DJMcNewgent/DabbleCAD/blob/main/HELP.md';

const megabytes = (n) => (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + ' MB';
let progressHooked = false, onProgress = null;

/** Check for updates: reports the result, then downloads, verifies and installs on request. */
export function updateDialog(app, known = null) {
  const m = modal({ title: 'Updates', width: 520, onClose: () => { onProgress = null; } });
  const status = h('div', { class: 'update-status' });
  const detail = h('div', { class: 'insp-note' });
  const bar = h('div', { class: 'update-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', style: { display: 'none' } }, h('i'));
  const actions = h('div', { class: 'modal-actions' });
  m.body.append(status, detail, bar, actions);
  const setActions = (...btns) => { clear(actions); actions.append(...btns.filter(Boolean)); };
  const closeBtn = (label = 'Close') => button({ label, cls: 'btn-outline', onClick: () => m.close() });
  if (!progressHooked) { progressHooked = true; platform.onUpdateProgress((p) => { if (onProgress) onProgress(p); }); }

  async function check() {
    status.textContent = 'Checking GitHub for a newer version…';
    detail.textContent = ''; setActions(closeBtn('Cancel'));
    const u = await platform.checkUpdate({ manual: true }).catch((err) => ({ status: 'error', error: String(err) }));
    show(u);
  }
  function show(u) {
    if (!u || u.status === 'error') {
      status.textContent = 'Could not check for updates';
      detail.textContent = (u && u.error ? u.error + '. ' : '') + 'Check your internet connection and try again.';
      setActions(closeBtn(), button({ label: 'Try again', cls: 'btn-primary', onClick: check }));
    } else if (u.status === 'current') {
      status.textContent = `You have the latest version (${u.current}).`;
      detail.textContent = '';
      setActions(closeBtn('OK'));
    } else {
      status.textContent = `DabbleCAD ${u.latest} is available. You have ${u.current}.`;
      const what = { install: 'It will be installed over this copy and the app will restart.', appimage: 'It will replace this AppImage and the app will restart.', open: 'The disk image will open so you can drag the new app into Applications.', reveal: 'The download will be shown in its folder so you can replace this copy.' }[u.mode] || '';
      detail.textContent = u.canInstall ? `${u.size ? megabytes(u.size) + ' download. ' : ''}${what} Your designs and settings stay where they are.` : 'There is no automatic download for this computer. Open the release page to get it.';
      setActions(closeBtn('Later'),
        button({ label: 'What is new', cls: 'btn-outline', onClick: () => platform.openExternal(u.url) }),
        u.canInstall ? button({ label: u.mode === 'install' || u.mode === 'appimage' ? 'Download and install' : 'Download', cls: 'btn-primary', onClick: () => download(u) }) : null);
    }
  }
  async function download(u) {
    status.textContent = `Downloading DabbleCAD ${u.latest}…`;
    detail.textContent = 'Starting…'; bar.style.display = ''; bar.firstChild.style.width = '0%';
    setActions();
    onProgress = (p) => {
      const pct = p.total ? Math.min(100, Math.round((p.received / p.total) * 100)) : 0;
      bar.firstChild.style.width = pct + '%'; bar.setAttribute('aria-valuenow', String(pct));
      detail.textContent = p.total ? `${megabytes(p.received)} of ${megabytes(p.total)}` : megabytes(p.received);
    };
    const res = await platform.downloadUpdate();
    onProgress = null; bar.style.display = 'none';
    if (!res || !res.ok) {
      status.textContent = 'The update could not be downloaded';
      detail.textContent = (res && res.error ? res.error + '. ' : '') + 'Nothing was changed.';
      setActions(closeBtn(), button({ label: 'Open the release page', cls: 'btn-outline', onClick: () => platform.openExternal(u.url) }), button({ label: 'Try again', cls: 'btn-primary', onClick: () => download(u) }));
      return;
    }
    status.textContent = 'Downloaded and verified. Saving your work…';
    detail.textContent = '';
    // the installer restarts the app without the usual "save changes?" step, so settle unsaved work first
    if (!(await app.confirmLeaveAll())) {
      status.textContent = 'The update was not installed';
      detail.textContent = 'Your design has unsaved changes. Save it (Ctrl+S), then choose Update again.';
      setActions(closeBtn());
      return;
    }
    const done = await platform.installUpdate();
    if (!done || !done.ok) {
      status.textContent = 'The update could not be started';
      detail.textContent = (done && done.error ? done.error + '. ' : '') + (done && done.file ? 'The download is at ' + done.file : '');
      setActions(closeBtn());
    } else if (done.quitting) {
      status.textContent = `Installing DabbleCAD ${u.latest}. The app will close and reopen in a moment.`;
    } else {
      status.textContent = done.dryRun ? 'Update verified (test run: not installed).' : done.mode === 'open' ? 'The new version is open. Drag it into Applications, then reopen DabbleCAD.' : 'The new version is in your downloads folder for this update.';
      detail.textContent = done.file || '';
      setActions(closeBtn('OK'));
    }
  }
  if (known && known.status === 'available') show(known); else check();
  return m;
}

const WELCOME = [
  ['Welcome to DabbleCAD', 'Build things for 3D printing by combining simple shapes. This short guide covers the basics; it takes about a minute.', [
    `Everything runs on this ${deviceName}. Your designs are saved here automatically.`,
    'You can reopen this guide any time from the ? button in the top bar.']],
  ['1. Put a shape on the workplane', null, [
    'Drag a shape from the panel on the right onto the grid, or click it and then click where you want it.',
    'Sketch lets you draw an exact outline with typed sizes. Generators make real-size bolts, nuts, hinges and boxes.']],
  ['2. Move, size and turn it', null, [
    'Drag a shape to move it. Drag the white squares to resize; click a size label to type an exact number.',
    'Click a square instead and it turns red: a typed size then moves that corner, and the opposite corner stays where it is.',
    'Drag the black cone to lift it off the workplane, and the curved arrows to rotate.',
    'Arrow keys nudge the selection. Ctrl + Z undoes anything.']],
  ['3. Look around', null, [
    'Right-drag to orbit, middle-drag (or Shift + right-drag) to pan, scroll to zoom.',
    'Press F to zoom to the selection, or click a face of the cube in the top-left corner.']],
  ['4. Cut holes and join parts', null, [
    'Select a shape and choose Hole to turn it into a cutting tool.',
    'Select the hole together with a solid and press Group: the hole is cut out and the parts become one.',
    'Double-click a group to change its parts later, or press Ungroup to split it again.',
    'The Mesh tools tab on the right sculpts, repairs, hollows and analyses any shape or imported model.']],
  ['5. Print it', null, [
    'Press Export. Print check looks for problems such as parts floating in mid-air or walls too thin to print.',
    'Save an STL or 3MF for your slicer, or send it straight there with Open in slicer.',
    'The Laser tab at the top has its own workspace for cutting, engraving and depth maps.']],
];

export function welcomeDialog(app) {
  let step = 0;
  const m = modal({ title: 'Getting started', width: 560, onClose: () => { if (app.settings.welcomeSeen !== true) app.patchSettings({ welcomeSeen: true }); } });
  const body = h('div', { class: 'welcome-step' });
  const dots = h('div', { class: 'welcome-dots', 'aria-hidden': 'true' });
  const back = button({ label: 'Go back', cls: 'btn-outline', onClick: () => { step -= 1; render(); } });
  const next = button({ label: 'Next', cls: 'btn-primary', onClick: () => { if (step === WELCOME.length - 1) m.close(); else { step += 1; render(); } } });
  function render() {
    const [title, intro, points] = WELCOME[step];
    clear(body);
    body.append(h('h3', {}, title), ...(intro ? [h('p', {}, intro)] : []), h('ul', {}, points.map((p) => h('li', {}, p))));
    clear(dots);
    WELCOME.forEach((_, i) => dots.append(h('i', { class: i === step ? 'on' : '' })));
    back.style.visibility = step ? '' : 'hidden';
    next.querySelector('.btn-label').textContent = step === WELCOME.length - 1 ? 'Start designing' : 'Next';
    m.el.setAttribute('aria-label', 'Getting started: ' + title);
  }
  m.body.append(body, h('div', { class: 'modal-actions' }, dots, back, next));
  render();
  return m;
}

export function shortcutsDialog(app) {
  const m = modal({ title: 'Keyboard and mouse shortcuts', width: 760 });
  if (app) m.body.append(h('div', { style: { marginBottom: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap' } }, button({ label: 'Show the getting-started guide', cls: 'btn-outline', onClick: () => { m.close(); welcomeDialog(app); } }),
    button({ label: 'Every tool explained (opens the website)', cls: 'btn-outline', onClick: () => platform.openExternal(HELP_URL) })));
  m.body.append(h('div', { class: 'shortcut-cols' }, SHORTCUTS.map(([title, rows]) =>
    h('div', { class: 'shortcut-group' }, h('h4', {}, title), rows.map(([a, b]) => h('div', { class: 'shortcut-row' }, h('span', {}, a), h('span', { class: 'kbd' }, b)))))));
}

export function statsDialog(app) {
  const ed = app.editor;
  const sel = ed.selectedNodes();
  const nodes = (sel.length ? sel : ed.doc.nodes).filter((n) => !n.hidden);
  const m = modal({ title: sel.length ? 'Selection details' : 'Design details', width: 420 });
  const u = ed.units;
  const b = ed.bounds(nodes);
  const info = ed.measureNodes(nodes);
  const cm3 = info.volume / 1000;
  const size = b.isEmpty() ? '—' : `${formatLength(b.max.x - b.min.x, u)} × ${formatLength(b.max.y - b.min.y, u)} × ${formatLength(b.max.z - b.min.z, u)} ${u === 'brick' ? 'bricks' : u}`;
  const rows = [
    ['Objects', nodes.length], ['Primitive shapes', countShapes(nodes)], ['Triangles', info.triangles.toLocaleString()],
    ['Bounding size (W × L × H)', size], ['Volume', cm3.toFixed(2) + ' cm³'], ['Surface area', (info.area / 100).toFixed(2) + ' cm²'],
    ['Weight in PLA (solid)', (cm3 * 1.24).toFixed(1) + ' g'], ['Weight in PETG (solid)', (cm3 * 1.27).toFixed(1) + ' g'], ['Weight in ABS (solid)', (cm3 * 1.04).toFixed(1) + ' g'],
  ];
  m.body.append(h('div', { class: 'stat-grid' }, rows.flatMap(([k, v]) => [h('span', {}, k), h('span', {}, String(v))])),
    h('p', { class: 'insp-note', style: { marginTop: '14px' } }, 'Holes are ignored. Overlapping ungrouped shapes are counted separately; group them for an exact volume. Weights assume 100% infill.'));
}

export function patternDialog(app) {
  const ed = app.editor;
  if (!ed.selection.size) { toast('Select a shape to repeat'); return; }
  const m = modal({ title: 'Pattern', width: 440 });
  const type = h('select', { class: 'select' }, h('option', { value: 'linear' }, 'Linear (rows)'), h('option', { value: 'circular' }, 'Circular (around the workplane origin)'));
  const num = (value, step = 1) => h('input', { class: 'input', type: 'number', value, step });
  const count = num(4), dx = num(25), dy = num(0), dz = num(0), angle = num(360);
  const linear = h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, 'Step X (mm)'), dx), h('label', { class: 'field' }, h('span', {}, 'Step Y (mm)'), dy), h('label', { class: 'field' }, h('span', {}, 'Step Z (mm)'), dz));
  const circular = h('label', { class: 'field', style: { display: 'none' } }, h('span', {}, 'Total angle (degrees)'), angle);
  type.addEventListener('change', () => { linear.style.display = type.value === 'linear' ? '' : 'none'; circular.style.display = type.value === 'circular' ? '' : 'none'; });
  m.body.addEventListener('keydown', (e) => e.stopPropagation());
  m.body.append(h('label', { class: 'field' }, h('span', {}, 'Type'), type), h('label', { class: 'field' }, h('span', {}, 'Total copies (including the original)'), count), linear, circular,
    h('div', { class: 'modal-actions' }, button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
      button({ label: 'Create pattern', cls: 'btn-primary', onClick: () => {
        const n = Math.min(200, Math.max(2, Math.round(parseFloat(count.value) || 2)));
        ed.pattern({ type: type.value, count: n, dx: parseFloat(dx.value) || 0, dy: parseFloat(dy.value) || 0, dz: parseFloat(dz.value) || 0, angle: parseFloat(angle.value) || 360 });
        m.close();
      } })));
}

/** Create or edit a note. Resolves to text, '' (delete) or null (cancel). */
export function noteDialog(text = '', isNew = true) {
  return new Promise((resolve) => {
    let result = null;
    const m = modal({ title: isNew ? 'New note' : 'Edit note', width: 420, onClose: () => resolve(result) });
    const ta = h('textarea', { class: 'input', style: { width: '100%', height: '96px', padding: '8px', resize: 'vertical' }, placeholder: 'Write a note…' });
    ta.value = text;
    ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { result = ta.value.trim(); m.close(); } if (e.key === 'Escape') m.close(); });
    m.body.append(ta, h('div', { class: 'modal-actions' },
      !isNew ? button({ label: 'Delete note', cls: 'btn-danger', onClick: () => { result = ''; m.close(); } }) : null,
      h('span', { style: { flex: 1 } }),
      button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
      button({ label: 'Save', cls: 'btn-primary', onClick: () => { result = ta.value.trim(); m.close(); } })));
    setTimeout(() => ta.focus(), 30);
  });
}

/** Ask what to do with unsaved changes (auto-save off). Resolves to 'save', 'discard' or null (cancel). */
export function saveChangesDialog(name) {
  return new Promise((resolve) => {
    let result = null;
    const m = modal({ title: 'Save changes?', width: 440, onClose: () => resolve(result) });
    const pick = (r) => { result = r; m.close(); };
    const save = button({ label: 'Save', cls: 'btn-primary', onClick: () => pick('save') });
    m.body.append(
      h('p', { class: 'modal-text' }, `“${name || 'Untitled'}” has changes that have not been saved.`),
      h('div', { class: 'modal-actions' },
        button({ label: 'Don’t save', cls: 'btn-outline', onClick: () => pick('discard') }),
        h('span', { style: { flex: 1 } }),
        button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
        save));
    setTimeout(() => save.focus(), 30);
  });
}

const THIRD_PARTY = [
  ['Electron', 'MIT'], ['three.js', 'MIT'], ['three-mesh-bvh', 'MIT'], ['three-bvh-csg', 'MIT'], ['Manifold', 'Apache 2.0'], ['opentype.js', 'MIT'],
  ['qrcode-generator', 'MIT'], ['Clipper (clipper-lib)', 'Boost Software License 1.0'], ['Roboto font (Fontsource)', 'SIL Open Font License 1.1'],
  ['Open CASCADE Technology (occt-import-js)', 'LGPL 2.1'],
];

export function aboutDialog(app) {
  const m = modal({ title: 'About DabbleCAD', width: 480 });
  const link = h('a', { href: 'https://github.com/DJMcNewgent', target: '_blank', rel: 'noreferrer', class: 'about-link' }, 'github.com/DJMcNewgent');
  m.body.append(
    h('div', { class: 'about-head' }, app.logoMark(), h('div', {}, h('div', { class: 'about-name' }, 'DabbleCAD'), h('div', { class: 'insp-note' }, `Version ${app.settings.version || '1.0.0'}`))),
    h('p', { class: 'modal-text' }, `${isDesktop ? 'A desktop app' : 'An app'} for 3D design and laser work: build with shapes, holes and groups, then export for printing or send jobs to a laser.`),
    h('div', { class: 'stat-grid' },
      h('span', {}, 'Created by'), h('span', {}, 'DJMcNewgent'),
      h('span', {}, 'GitHub'), h('span', {}, link),
      h('span', {}, 'License'), h('span', {}, 'Apache License 2.0 (open source)')),
    h('p', { class: 'modal-text', style: { marginTop: '14px' } },
      'Copyright © 2026 DJMcNewgent. DabbleCAD is free and open-source software released under the Apache License, Version 2.0: you may use, copy, modify and share it, provided the copyright, license and notice files are kept and changes are marked. It comes with no warranty.'),
    h('details', { class: 'about-third' }, h('summary', {}, 'Open-source components'),
      h('div', { class: 'stat-grid' }, THIRD_PARTY.flatMap(([n, l]) => [h('span', {}, n), h('span', {}, l)]))),
    h('div', { class: 'modal-actions' }, isDesktop ? button({ label: 'Check for updates', cls: 'btn-outline', onClick: () => { m.close(); updateDialog(app); } }) : null, button({ label: 'Close', cls: 'btn-primary', onClick: () => m.close() })));
}

export { clear };
