// DabbleCAD - Electron main process
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, nativeTheme, net } = require('electron');
const { spawn } = require('node:child_process');
const netSocket = require('node:net');
const { registerUpdater } = require('./updater');
const { registerModels } = require('./models');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const argv = process.argv.slice(1);
const argValue = (name) => {
  const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return null;
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : true;
};
const SMOKE = argValue('smoke');
const SHOT = argValue('shot');
const DEV_URL = argValue('dev-url');

if (SMOKE) {
  // Keep test runs away from the user's real designs and settings. Process numbers come round again,
  // so a folder left by an earlier run is emptied first, and this run's folder is removed when it ends.
  const smokeDir = path.join(os.tmpdir(), 'dabblecad-smoke-' + process.pid);
  try { fs.rmSync(smokeDir, { recursive: true, force: true }); } catch { /* in use: carry on with it */ }
  app.setPath('userData', smokeDir);
  process.on('exit', () => { try { fs.rmSync(smokeDir, { recursive: true, force: true }); } catch { /* still locked: the next run with this number clears it */ } });
}

// ---------------------------------------------------------------- settings
const DEFAULT_SETTINGS = {
  theme: 'system', // 'system' follows the desktop's light / dark setting
  gpu: 'auto', // 'auto' = use the GPU when present, 'off' = software rendering
  gpuAutoDisabled: false,
  antialias: true,
  shadows: true,
  edges: false,
  zoomInvert: false,
  orbitSpeed: 1,
  zoomSpeed: 1,
  autosave: true,
  units: 'mm',
  snap: 1,
  showDims: true,
  projection: 'perspective',
  window: { width: 1500, height: 940, maximized: false },
};

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { ...DEFAULT_SETTINGS };

function loadSettings() {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    settings = { ...DEFAULT_SETTINGS, ...raw, window: { ...DEFAULT_SETTINGS.window, ...(raw.window || {}) } };
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  } catch (err) {
    console.error('Could not save settings', err);
  }
}

loadSettings();
if (argValue('software')) settings.gpu = 'off';

// GPU policy has to be decided before the app is ready.
// Chromium only falls back to a software WebGL context (SwiftShader) when asked to; without
// this, a machine with no usable GPU (a VM, a remote desktop, a blocklisted driver) cannot
// start the app. The app renders its own bundled files, never remote content.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
const hardwareAcceleration = settings.gpu !== 'off';
if (!hardwareAcceleration) {
  app.disableHardwareAcceleration();
} else {
  // Prefer the discrete / high-performance adapter on multi-GPU machines.
  app.commandLine.appendSwitch('force_high_performance_gpu');
}

// 'system' leaves light / dark to the desktop's own setting
const themeSource = (theme) => (theme === 'light' || theme === 'dark' ? theme : 'system');

// ---------------------------------------------------------------- designs
const designsDir = () => path.join(app.getPath('userData'), 'designs');
const safeId = (id) => String(id).replace(/[^a-zA-Z0-9_-]/g, '');
const designPath = (id) => path.join(designsDir(), safeId(id) + '.dabble');
const metaPath = (id) => path.join(designsDir(), safeId(id) + '.meta.json');

function listDesigns() {
  fs.mkdirSync(designsDir(), { recursive: true });
  const out = [];
  for (const file of fs.readdirSync(designsDir())) {
    if (!file.endsWith('.meta.json')) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(designsDir(), file), 'utf8'));
      if (fs.existsSync(designPath(meta.id))) out.push(meta);
    } catch { /* skip unreadable entries */ }
  }
  out.sort((a, b) => (b.modified || 0) - (a.modified || 0));
  return out;
}

// ---------------------------------------------------------------- fonts
function fontDirs() {
  const dirs = [];
  if (process.platform === 'win32') {
    dirs.push(path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts'));
    if (process.env.LOCALAPPDATA) dirs.push(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts'));
  } else if (process.platform === 'darwin') {
    dirs.push('/System/Library/Fonts/Supplemental', '/Library/Fonts', path.join(os.homedir(), 'Library/Fonts'));
  } else {
    dirs.push('/usr/share/fonts', '/usr/local/share/fonts', path.join(os.homedir(), '.fonts'));
  }
  return dirs;
}

let fontIndex = null;
function listFonts() {
  if (fontIndex) return fontIndex;
  const found = [];
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth < 3) walk(full, depth + 1); continue; }
      if (/\.(ttf|otf)$/i.test(e.name)) found.push({ name: e.name.replace(/\.(ttf|otf)$/i, ''), file: full });
    }
  };
  for (const d of fontDirs()) walk(d, 0);
  found.sort((a, b) => a.name.localeCompare(b.name));
  fontIndex = found;
  return found;
}

// ---------------------------------------------------------------- window
let win = null;
// a design, or a STEP model that gets a design of its own, given on the command line or by "Open with"
const OPENABLE = /\.(dabble|step|stp)$/i;
let pendingOpenFile = argv.find((a) => OPENABLE.test(a)) || null;

/** What the window is handed for such a file: a design as text, a STEP model as its bytes. */
function openedFile(p) {
  const file = { name: path.basename(p), path: p };
  if (/\.dabble$/i.test(p)) return { ...file, text: fs.readFileSync(p, 'utf8') };
  const buf = fs.readFileSync(p);
  return { ...file, data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
}

function createWindow() {
  const w = settings.window || {};
  nativeTheme.themeSource = themeSource(settings.theme);
  // the suites can ask for a window size (--size=800x1280) to check small-screen layouts
  const size = SMOKE ? /^(\d+)x(\d+)$/.exec(argValue('size') || '') : null;
  win = new BrowserWindow({
    width: size ? +size[1] : SMOKE ? 1500 : w.width || 1500,
    height: size ? +size[2] : SMOKE ? 940 : w.height || 940,
    useContentSize: !!size,
    minWidth: size ? 200 : 980,
    minHeight: size ? 200 : 620,
    show: false,
    title: 'DabbleCAD',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#16181d' : '#f3f5f8',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: SMOKE ? [`--dabble-smoke-shot-dir=${argValue('shots') || os.tmpdir()}`] : [],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });
  Menu.setApplicationMenu(null);
  if (w.maximized && !SMOKE) win.maximize();

  if (SMOKE && argValue('offline')) {
    win.webContents.session.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
      (_details, callback) => callback({ cancel: true }));
  }
  if (DEV_URL && typeof DEV_URL === 'string') win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  win.once('ready-to-show', () => { if (!SMOKE || argValue('show')) win.show(); });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      win.webContents.toggleDevTools();
      event.preventDefault();
    } else if (input.key === 'F5') {
      win.webContents.reload();
      event.preventDefault();
    } else if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });

  // Serial ports (laser controllers): allow access and let the renderer pick the port.
  const ses = win.webContents.session;
  ses.setPermissionCheckHandler(() => true);
  ses.setDevicePermissionHandler((details) => details.deviceType === 'serial');
  ses.on('select-serial-port', (event, portList, _wc, callback) => {
    event.preventDefault();
    pendingSerial = callback;
    win.webContents.send('serial:ports', portList.map((p) => ({ id: p.portId, name: p.portName, label: p.displayName || p.portName, vendorId: p.vendorId, productId: p.productId })));
  });

  // Right-click in a text box: the usual Cut / Copy / Paste menu. (The app has no menu bar, so
  // nothing else offers these by mouse.) Text that is only selected, not editable, gets Copy.
  win.webContents.on('context-menu', (_event, params) => {
    const template = textMenu(params);
    lastTextMenu = template.filter((i) => i.role).map((i) => i.role + (i.enabled === false ? ':off' : ''));
    if (!template.length || SMOKE) return;
    Menu.buildFromTemplate(template).popup({ window: win });
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Let the renderer flush unsaved work (or ask about it) before the window goes away.
  let closing = false, closeTimer = null;
  win.on('close', (event) => {
    if (!SMOKE) {
      const b = win.getNormalBounds();
      settings.window = { width: b.width, height: b.height, maximized: win.isMaximized() };
      saveSettings();
    }
    if (SMOKE) return;
    event.preventDefault();
    if (closing) return; // already saving or asking
    closing = true;
    win.webContents.send('app:before-close');
    closeTimer = setTimeout(() => { if (win && !win.isDestroyed()) win.destroy(); }, 2500);
  });
  ipcMain.removeAllListeners('app:close-ready');
  ipcMain.removeAllListeners('app:close-hold');
  ipcMain.removeAllListeners('app:close-cancel');
  ipcMain.on('app:close-ready', () => { clearTimeout(closeTimer); if (win && !win.isDestroyed()) win.destroy(); });
  // the renderer is showing a "Save changes?" prompt: wait for the user instead of force-closing
  ipcMain.on('app:close-hold', () => { clearTimeout(closeTimer); });
  ipcMain.on('app:close-cancel', () => { clearTimeout(closeTimer); closing = false; });
  win.on('closed', () => { win = null; });

  if (SMOKE) runSmoke();
}

/** The menu for a right-click at `params` (Electron's context-menu details): empty when there is nothing to offer. */
let lastTextMenu = null;
function textMenu(params) {
  const f = params.editFlags || {};
  if (params.isEditable) {
    return [
      { role: 'undo', enabled: !!f.canUndo },
      { role: 'redo', enabled: !!f.canRedo },
      { type: 'separator' },
      { role: 'cut', enabled: !!f.canCut },
      { role: 'copy', enabled: !!f.canCopy },
      { role: 'paste', enabled: !!f.canPaste },
      { role: 'delete', enabled: !!f.canDelete },
      { type: 'separator' },
      { role: 'selectAll', enabled: !!f.canSelectAll },
    ];
  }
  if (params.selectionText && params.selectionText.trim()) return [{ role: 'copy' }];
  return [];
}

// ---------------------------------------------------------------- GPU crash fallback
let gpuCrashes = 0;
app.on('child-process-gone', (_event, details) => {
  if (details.type !== 'GPU' || details.reason === 'clean-exit' || details.reason === 'killed') return;
  gpuCrashes += 1;
  if (gpuCrashes >= 2 && hardwareAcceleration && !SMOKE) {
    settings.gpu = 'off';
    settings.gpuAutoDisabled = true;
    saveSettings();
    app.relaunch();
    app.exit(0);
  }
});

// ---------------------------------------------------------------- IPC
let pendingSerial = null;
ipcMain.on('serial:choose', (_e, id) => {
  if (!pendingSerial) return;
  const cb = pendingSerial;
  pendingSerial = null;
  cb(id || '');
});
// Network CNC controllers (grblHAL telnet, serial-to-network bridges): one plain TCP connection at a time.
let tcp = null;
function tcpDrop(msg, tell = true) {
  if (!tcp) return;
  const sock = tcp;
  tcp = null;
  sock.removeAllListeners();
  sock.on('error', () => {});
  sock.destroy();
  if (tell && win && !win.isDestroyed()) win.webContents.send('tcp:closed', msg || '');
}
ipcMain.handle('tcp:connect', (_e, host, port) => new Promise((resolve) => {
  tcpDrop('', false);
  // a plain host name or address and a port: nothing else is passed on to the socket
  const h = String(host || '').trim(), p = Number(port);
  if (!/^[a-zA-Z0-9.-]{1,253}$/.test(h) || !(p > 0 && p < 65536)) { resolve({ ok: false, error: 'That address is not valid' }); return; }
  const sock = netSocket.createConnection({ host: h, port: p });
  let done = false;
  const fail = (err) => { if (done) return; done = true; sock.destroy(); resolve({ ok: false, error: String(err && err.message ? err.message : err) }); };
  sock.setTimeout(6000, () => fail('No answer from ' + h + ':' + p));
  sock.once('error', fail);
  sock.once('connect', () => {
    if (done) return;
    done = true;
    sock.setTimeout(0);
    sock.setNoDelay(true);
    tcp = sock;
    sock.on('data', (buf) => { if (win && !win.isDestroyed()) win.webContents.send('tcp:data', new Uint8Array(buf)); });
    sock.on('error', (err) => tcpDrop(String(err.message || err)));
    sock.on('close', () => tcpDrop(''));
    resolve({ ok: true });
  });
}));
ipcMain.on('tcp:write', (_e, bytes) => { if (tcp && bytes) tcp.write(Buffer.from(bytes)); });
ipcMain.handle('tcp:close', () => { tcpDrop('', false); return true; });
ipcMain.handle('settings:get', () => ({ ...settings, hardwareAcceleration, platform: process.platform, version: app.getVersion(), smoke: !!SMOKE }));
ipcMain.handle('settings:set', (_e, patch) => {
  settings = { ...settings, ...patch };
  if (patch && patch.theme) nativeTheme.themeSource = themeSource(settings.theme);
  if (patch && patch.gpu === 'auto') settings.gpuAutoDisabled = false;
  saveSettings();
  return { ...settings, hardwareAcceleration };
});
ipcMain.handle('app:relaunch', () => { app.relaunch(); app.exit(0); });
ipcMain.handle('gpu:info', async () => {
  let info = null;
  try { info = await app.getGPUInfo('basic'); } catch { /* not available */ }
  return { hardwareAcceleration, featureStatus: app.getGPUFeatureStatus(), devices: info && info.gpuDevice ? info.gpuDevice : [] };
});

ipcMain.handle('designs:list', () => listDesigns());
ipcMain.handle('designs:load', (_e, id) => fs.readFileSync(designPath(id), 'utf8'));
ipcMain.handle('designs:save', (_e, id, json, meta) => {
  fs.mkdirSync(designsDir(), { recursive: true });
  const tmp = designPath(id) + '.tmp';
  fs.writeFileSync(tmp, json);
  fs.renameSync(tmp, designPath(id));
  fs.writeFileSync(metaPath(id), JSON.stringify({ ...meta, id: safeId(id) }));
  return true;
});
ipcMain.handle('designs:meta', (_e, id, patch) => {
  const meta = JSON.parse(fs.readFileSync(metaPath(id), 'utf8'));
  fs.writeFileSync(metaPath(id), JSON.stringify({ ...meta, ...patch, id: safeId(id) }));
  return true;
});
ipcMain.handle('designs:delete', (_e, id) => {
  for (const p of [designPath(id), metaPath(id)]) { try { fs.unlinkSync(p); } catch { /* already gone */ } }
  return true;
});
ipcMain.handle('designs:folder', () => { fs.mkdirSync(designsDir(), { recursive: true }); shell.openPath(designsDir()); });

ipcMain.handle('dialog:open', async (_e, opts = {}) => {
  const res = await dialog.showOpenDialog(win, {
    title: opts.title || 'Open',
    filters: opts.filters || [],
    properties: ['openFile', ...(opts.multi ? ['multiSelections'] : [])],
  });
  if (res.canceled) return [];
  return res.filePaths.map((p) => {
    const buf = fs.readFileSync(p);
    return { name: path.basename(p), path: p, data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
  });
});
// Where exported files go: the folder chosen in Settings, or the system Downloads folder.
function isFolder(p) { try { return typeof p === 'string' && !!p && fs.statSync(p).isDirectory(); } catch { return false; } }
function chosenDownloadDir() { return isFolder(settings.downloadDir) ? settings.downloadDir : ''; }
function downloadDir() { return chosenDownloadDir() || app.getPath('downloads'); }
/** A name in that folder that does not overwrite anything: "part.stl", then "part (2).stl". */
function freeName(dir, name) {
  const clean = path.basename(String(name || 'design')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'design';
  const ext = path.extname(clean), stem = clean.slice(0, clean.length - ext.length);
  let file = path.join(dir, clean);
  for (let i = 2; fs.existsSync(file) && i < 10000; i++) file = path.join(dir, `${stem} (${i})${ext}`);
  return file;
}
ipcMain.handle('dialog:save', async (_e, opts = {}) => {
  const data = typeof opts.data === 'string' ? opts.data : Buffer.from(opts.data);
  if (settings.askWhereToSave === false) {
    // save straight into the downloads folder without asking
    const dir = downloadDir();
    fs.mkdirSync(dir, { recursive: true });
    const file = freeName(dir, opts.defaultName);
    fs.writeFileSync(file, data);
    return file;
  }
  const chosen = chosenDownloadDir();
  const res = await dialog.showSaveDialog(win, {
    title: opts.title || 'Save',
    defaultPath: chosen ? path.join(chosen, path.basename(opts.defaultName || 'design')) : opts.defaultName || 'design',
    filters: opts.filters || [],
  });
  if (res.canceled || !res.filePath) return null;
  fs.writeFileSync(res.filePath, data);
  return res.filePath;
});
ipcMain.handle('dialog:pick-folder', async (_e, opts = {}) => {
  const res = await dialog.showOpenDialog(win, {
    title: opts.title || 'Choose a folder',
    defaultPath: downloadDir(),
    properties: ['openDirectory', 'createDirectory'],
  });
  return res.canceled || !res.filePaths.length ? null : res.filePaths[0];
});
ipcMain.handle('downloads:info', () => ({ chosen: chosenDownloadDir(), folder: downloadDir() }));
ipcMain.handle('downloads:open', async () => { const dir = downloadDir(); fs.mkdirSync(dir, { recursive: true }); return shell.openPath(dir); });
// Hand an exported model to a slicer: the chosen app, or whatever opens that file type.
ipcMain.handle('slicer:open', async (_e, opts = {}) => {
  try {
    const dir = path.join(app.getPath('temp'), 'DabbleCAD');
    fs.mkdirSync(dir, { recursive: true });
    const name = String(opts.name || 'design.stl').replace(/[^\w .-]/g, '_');
    const file = path.join(dir, name);
    fs.writeFileSync(file, typeof opts.data === 'string' ? opts.data : Buffer.from(opts.data));
    const slicer = typeof settings.slicerPath === 'string' ? settings.slicerPath : '';
    if (slicer && fs.existsSync(slicer)) {
      const isMacApp = process.platform === 'darwin' && slicer.endsWith('.app');
      const child = isMacApp ? spawn('open', ['-a', slicer, file], { detached: true, stdio: 'ignore' }) : spawn(slicer, [file], { detached: true, stdio: 'ignore' });
      child.on('error', () => {});
      child.unref();
      return { ok: true, path: file, app: path.basename(slicer) };
    }
    const err = await shell.openPath(file);
    return err ? { ok: false, path: file, error: err } : { ok: true, path: file, app: null };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
});
ipcMain.handle('dialog:pick-app', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Choose your slicer',
    filters: process.platform === 'win32' ? [{ name: 'Programs', extensions: ['exe'] }] : [],
    properties: process.platform === 'darwin' ? ['openFile', 'openDirectory', 'treatPackageAsDirectory'] : ['openFile'],
  });
  return res.canceled || !res.filePaths.length ? null : res.filePaths[0];
});

registerUpdater({ ipcMain, app, net, shell, getWindow: () => win, getSettings: () => settings, getDownloadDir: () => chosenDownloadDir(), smoke: !!SMOKE, argValue });
registerModels({ ipcMain, app, net, getWindow: () => win });
ipcMain.handle('shell:open-external', (_e, url) => {
  if (typeof url === 'string' && /^https:\/\/github\.com\/DJMcNewgent\//.test(url)) shell.openExternal(url);
});
ipcMain.handle('shell:reveal', (_e, p) => { if (typeof p === 'string' && fs.existsSync(p)) shell.showItemInFolder(p); });

ipcMain.handle('fonts:list', () => listFonts().map((f) => f.name));
ipcMain.handle('fonts:load', (_e, name) => {
  const hit = listFonts().find((f) => f.name === name);
  if (!hit) return null;
  const buf = fs.readFileSync(hit.file);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
});
ipcMain.handle('app:pending-file', () => {
  if (!pendingOpenFile) return null;
  const p = pendingOpenFile;
  pendingOpenFile = null;
  try { return openedFile(p); } catch { return null; }
});

// ---------------------------------------------------------------- smoke test harness
ipcMain.handle('smoke:shot', async (_e, file) => {
  if (!SMOKE || !win) return false;
  await win.webContents.capturePage(); // the first capture of a hidden window can be a stale frame
  await new Promise((r) => setTimeout(r, 300));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(file, img.toPNG());
  return true;
});

// a real right-click at a point of the page; answers with the menu it would have opened
ipcMain.handle('smoke:right-click', async (_e, x, y) => {
  if (!SMOKE || !win) return null;
  lastTextMenu = null;
  const at = { x: Math.round(x), y: Math.round(y), button: 'right', clickCount: 1 };
  win.webContents.sendInputEvent({ type: 'mouseDown', ...at });
  win.webContents.sendInputEvent({ type: 'mouseUp', ...at });
  for (let i = 0; i < 20 && !lastTextMenu; i++) await new Promise((r) => setTimeout(r, 50));
  return lastTextMenu;
});

function runSmoke() {
  const logs = [];
  win.webContents.on('console-message', (e) => {
    const line = `[renderer:${e.level}] ${e.message}`;
    logs.push(line);
    console.log(line);
  });
  win.webContents.on('render-process-gone', (_e, d) => { console.log('[renderer gone]', d.reason); app.exit(3); });
  win.webContents.once('did-finish-load', async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    try {
      await wait(2500);
      // on a slow machine the first design is still being opened: a check that starts now would lose its shapes to it
      await win.webContents.executeJavaScript('Promise.race([window.dabbleStarted, new Promise((r) => setTimeout(r, 60000))]).then(() => true, () => false)', true);
      if (typeof SMOKE === 'string') {
        const script = fs.readFileSync(SMOKE, 'utf8');
        const result = await win.webContents.executeJavaScript(`(async () => { ${script}\n })()`, true);
        console.log('[smoke result]', JSON.stringify(result));
        if (Array.isArray(result?.fails) && result.fails.length) {
          throw new Error('Smoke assertions failed: ' + result.fails.join('; '));
        }
      }
      await wait(900);
      if (typeof SHOT === 'string') {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(SHOT, img.toPNG());
        console.log('[smoke] screenshot', SHOT);
      }
    } catch (err) {
      console.log('[smoke error]', err && err.stack ? err.stack : String(err));
      process.exitCode = 2;
    }
    app.exit(process.exitCode || 0);
  });
}

// ---------------------------------------------------------------- lifecycle
const gotLock = SMOKE ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, args) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const file = args.find((a) => OPENABLE.test(a));
    if (file) {
      try { win.webContents.send('app:open-file', openedFile(file)); } catch { /* ignore */ }
    }
  });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
