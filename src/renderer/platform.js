// Bridge to the desktop shell. When DabbleCAD runs in a plain browser (vite dev)
// the same API is backed by localStorage / downloads so the editor still works.
// The Android and iPad apps are the browser version plus a small native plugin (android/,
// iOS/) that keeps designs as files and saves exports through the system file picker.

import { t } from './i18n.js';

const native = window.dabbleNative || null;
export const isDesktop = !!native;
const cap = window.Capacitor || null;
const capPlatform = !native && cap && typeof cap.getPlatform === 'function' ? cap.getPlatform() : '';
export const isAndroid = capPlatform === 'android';
export const isIOS = capPlatform === 'ios';
/** Android or iPad: the app keeps its own files, and there is no window to close. */
export const isMobileApp = isAndroid || isIOS;
/** What the machine is called in the app's own wording. */
export const deviceName = isIOS ? 'iPad' : isAndroid ? 'device' : 'computer';
const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.0.0';

const LS = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; /* quota */ } },
  del(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } },
};

const BROWSER_DEFAULTS = {
  theme: 'system', gpu: 'auto', gpuAutoDisabled: false, antialias: true, shadows: true, edges: false,
  zoomInvert: false, orbitSpeed: 1, zoomSpeed: 1, autosave: true, units: 'mm', snap: 1, showDims: true,
  projection: 'perspective', hardwareAcceleration: true, platform: capPlatform === 'android' || capPlatform === 'ios' ? capPlatform : 'browser', version: VERSION,
};

const PICTURES = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'heic', 'heif', 'tif', 'tiff']);

function pickFiles({ filters = [], multi = false } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multi;
    const exts = filters.flatMap((f) => f.extensions || []).filter((e) => e !== '*');
    // The pickers of Android and iPadOS go by kinds of file, not by endings, and would grey out
    // files such as .stl or .dabble. Pictures are a kind both know: asking for them also lets an
    // iPad offer its photo library and camera.
    if (exts.length && !isMobileApp) input.accept = exts.map((e) => '.' + e).join(',');
    else if (isIOS && exts.length && exts.every((e) => PICTURES.has(e.toLowerCase()))) input.accept = 'image/*';
    // (in the page while the picker is open: Safari forgets an input that is nowhere)
    input.style.display = 'none';
    document.body.appendChild(input);
    const done = (files) => { input.remove(); resolve(files); };
    input.onchange = async () => {
      const out = [];
      for (const f of input.files) out.push({ name: f.name, path: f.name, data: await f.arrayBuffer() });
      done(out);
    };
    input.oncancel = () => done([]);
    input.click();
  });
}

function download({ defaultName = 'design', data }) {
  const blob = new Blob([data]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = defaultName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return defaultName;
}

const browser = {
  getSettings: async () => ({ ...BROWSER_DEFAULTS, ...LS.get('dabble.settings', {}), platform: BROWSER_DEFAULTS.platform, version: VERSION }),
  setSettings: async (patch) => {
    const next = { ...BROWSER_DEFAULTS, ...LS.get('dabble.settings', {}), ...patch };
    LS.set('dabble.settings', next);
    return next;
  },
  relaunch: async () => location.reload(),
  gpuInfo: async () => ({ hardwareAcceleration: true, featureStatus: {}, devices: [] }),
  listDesigns: async () => LS.get('dabble.designs', []).sort((a, b) => (b.modified || 0) - (a.modified || 0)),
  loadDesign: async (id) => localStorage.getItem('dabble.design.' + id),
  saveDesign: async (id, json, meta) => {
    try { localStorage.setItem('dabble.design.' + id, json); } catch { return false; }
    const list = LS.get('dabble.designs', []).filter((m) => m.id !== id);
    list.push({ ...meta, id });
    return LS.set('dabble.designs', list);
  },
  patchDesignMeta: async (id, patch) => {
    LS.set('dabble.designs', LS.get('dabble.designs', []).map((m) => (m.id === id ? { ...m, ...patch } : m)));
    return true;
  },
  deleteDesign: async (id) => {
    LS.del('dabble.design.' + id);
    LS.set('dabble.designs', LS.get('dabble.designs', []).filter((m) => m.id !== id));
    return true;
  },
  openDesignsFolder: async () => {},
  openDialog: pickFiles,
  saveDialog: async (opts) => download(opts),
  reveal: async () => {},
  openInSlicer: async () => ({ ok: false, error: 'Opening a slicer needs the desktop app' }),
  pickApp: async () => null,
  pickFolder: async () => null,
  downloadsInfo: async () => ({ chosen: '', folder: '' }),
  openDownloads: async () => {},
  checkUpdate: async (opts) => (opts && opts.manual ? { status: 'error', error: 'Updates are handled by the desktop app' } : null),
  downloadUpdate: async () => ({ ok: false, error: 'Updates are handled by the desktop app' }),
  installUpdate: async () => ({ ok: false }),
  onUpdateProgress: () => {},
  openExternal: async (url) => { window.open(url, '_blank', 'noopener'); },
  listFonts: async () => [],
  loadFont: async () => null,
  pendingFile: async () => null,
  onOpenFile: () => {},
  onBeforeClose: (fn) => window.addEventListener('beforeunload', (e) => fn(e)),
  closeReady: () => {},
  closeHold: () => {},
  closeCancel: () => {},
  onSerialPorts: () => {},
  chooseSerialPort: () => {},
  tcpConnect: null, // plain TCP needs the desktop app; the browser build falls back to WebSocket
};

// ---------------------------------------------------------------- Android and iPad
const plugin = (method, options = {}) => cap.nativePromise('DabbleNative', method, options);

function toBytes(data) {
  return typeof data === 'string' ? new TextEncoder().encode(data)
    : data instanceof ArrayBuffer ? new Uint8Array(data)
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function mobilePlatform() {
  const INDEX = 'designs/index.json';
  const file = (id) => 'designs/' + String(id).replace(/[^A-Za-z0-9_-]/g, '_') + '.json';
  const read = async (path) => (await plugin('readText', { path })).text;
  const readIndex = async () => { try { const t = await read(INDEX); return t ? JSON.parse(t) : []; } catch { return []; } };
  // index updates run one after another so two quick saves cannot overwrite each other
  let queue = Promise.resolve();
  const updateIndex = (fn) => {
    const run = queue.then(async () => { await plugin('writeText', { path: INDEX, text: JSON.stringify(fn(await readIndex())) }); return true; });
    queue = run.catch(() => {});
    return run.catch(() => false);
  };
  // Android: Back closes the top dialog or menu like Escape; with nothing open it leaves the app
  window.addEventListener('dabbleBack', () => {
    const open = document.querySelector('.modal-backdrop, .menu, .dashboard.open, .mode-banner:not(:empty)');
    if (!open) { plugin('minimize').catch(() => {}); return; }
    (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
  });
  return {
    ...browser,
    listDesigns: async () => (await readIndex()).sort((a, b) => (b.modified || 0) - (a.modified || 0)),
    loadDesign: async (id) => { try { return await read(file(id)); } catch { return null; } },
    saveDesign: async (id, json, meta) => {
      try { await plugin('writeText', { path: file(id), text: json }); } catch { return false; }
      return updateIndex((list) => [...list.filter((m) => m.id !== id), { ...meta, id }]);
    },
    patchDesignMeta: (id, patch) => updateIndex((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m))),
    deleteDesign: async (id) => {
      try { await plugin('remove', { path: file(id) }); } catch { /* already gone */ }
      return updateIndex((list) => list.filter((m) => m.id !== id));
    },
    // the system "save as" screen; resolves to the file name, or null when it is dismissed
    // The file goes across in pieces first and the call that opens the screen carries only its
    // name: Android stops an app that goes to the background holding more than about 1 MB in a call.
    saveDialog: async ({ defaultName = 'design', data }) => {
      const bytes = toBytes(data);
      const STEP = 384 * 1024; // a multiple of 3, so every piece is whole base64
      for (let i = 0; i === 0 || i < bytes.length; i += STEP) await plugin('stageFile', { data: toBase64(bytes.subarray(i, i + STEP)), first: i === 0 });
      const res = await plugin('saveFile', { name: defaultName });
      return res && res.name ? res.name : null;
    },
    openExternal: async (url) => { await plugin('openUrl', { url }); },
    // Android and iPadOS give no warning before they stop an app, so save whenever the app is left
    // (iPadOS also says so itself, in case the page is not told that it was hidden)
    onBeforeClose: (fn) => {
      const leave = () => fn({ preventDefault() {} });
      document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
      window.addEventListener('dabblePause', leave);
    },
  };
}

/** What the page itself has to do to sit well on an iPad. */
function setupIPad() {
  const root = document.documentElement;
  root.classList.add('ios');
  // The page reaches the edges of the screen and keeps clear of the status bar and the home
  // bar itself (styles.css, html.ios). It never zooms: Safari would otherwise zoom in on every
  // box that is typed in.
  const viewport = document.querySelector('meta[name=viewport]');
  if (viewport) viewport.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover');
  // the clock and battery at the top are drawn light on the dark theme and dark on the light one
  const bars = () => { cap.nativePromise('SystemBars', 'setStyle', { style: root.dataset.theme === 'light' ? 'LIGHT' : 'DARK' }).catch(() => {}); };
  new MutationObserver(bars).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  bars();
  // In a window on iPadOS 26 the window's own buttons sit at the top. The app measures the
  // space they need, because the page cannot always see it for itself (styles.css, --ipad-top).
  const setTop = (px) => { if (Number.isFinite(px)) root.style.setProperty('--ipad-top-native', Math.max(0, px) + 'px'); };
  window.addEventListener('dabbleInsets', (e) => setTop(e.top));
  cap.nativePromise('DabbleNative', 'insets', {}).then((r) => setTop(r && r.top)).catch(() => {});
  // the keyboard pushes the page up to show the box being typed in; put it back afterwards
  document.addEventListener('focusout', () => setTimeout(() => {
    const a = document.activeElement;
    if (!a || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) window.scrollTo(0, 0);
  }, 60));
}
if (isIOS) setupIPad();

const base = native || (isMobileApp ? mobilePlatform() : browser);

// Earlier versions of a design are stored like designs, marked with the design they belong
// to, so every platform keeps them without code of its own. They never show up as designs.
// the computer's own file windows get their title and file kinds in the app's language
const worded = (opts) => (opts ? { ...opts, title: opts.title ? t(opts.title) : opts.title, filters: opts.filters ? opts.filters.map((f) => ({ ...f, name: f.name ? t(f.name) : f.name })) : opts.filters } : opts);

export const platform = {
  ...base,
  openDialog: (opts) => base.openDialog(worded(opts)),
  saveDialog: (opts) => base.saveDialog(worded(opts)),
  pickFolder: (opts) => base.pickFolder(worded(opts)),
  listDesigns: async () => (await base.listDesigns()).filter((m) => !m.versionOf),
  listVersions: async (designId) => (await base.listDesigns()).filter((m) => m.versionOf === designId).sort((a, b) => (b.modified || 0) - (a.modified || 0)),
  saveVersion: (id, json, meta) => base.saveDesign(id, json, meta),
};
