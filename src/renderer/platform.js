// Bridge to the desktop shell. When DabbleCAD runs in a plain browser (vite dev)
// the same API is backed by localStorage / downloads so the editor still works.
// The Android app is the browser version plus a small native plugin (android/) that
// keeps designs as files and saves exports through the system file picker.

const native = window.dabbleNative || null;
export const isDesktop = !!native;
const cap = window.Capacitor || null;
export const isAndroid = !native && !!cap && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'android';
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
  projection: 'perspective', hardwareAcceleration: true, platform: isAndroid ? 'android' : 'browser', version: VERSION,
};

function pickFiles({ filters = [], multi = false } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multi;
    const exts = filters.flatMap((f) => f.extensions || []).filter((e) => e !== '*');
    // Android's picker only knows MIME types and would hide files such as .stl or .dabble
    if (exts.length && !isAndroid) input.accept = exts.map((e) => '.' + e).join(',');
    input.onchange = async () => {
      const out = [];
      for (const f of input.files) out.push({ name: f.name, path: f.name, data: await f.arrayBuffer() });
      resolve(out);
    };
    input.oncancel = () => resolve([]);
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

// ---------------------------------------------------------------- Android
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

function androidPlatform() {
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
  // Back closes the top dialog or menu like Escape; with nothing open it leaves the app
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
    // Android gives no warning before it stops an app, so save whenever the app is left
    onBeforeClose: (fn) => document.addEventListener('visibilitychange', () => { if (document.hidden) fn({ preventDefault() {} }); }),
  };
}

const base = native || (isAndroid ? androidPlatform() : browser);

// Earlier versions of a design are stored like designs, marked with the design they belong
// to, so every platform keeps them without code of its own. They never show up as designs.
export const platform = {
  ...base,
  listDesigns: async () => (await base.listDesigns()).filter((m) => !m.versionOf),
  listVersions: async (designId) => (await base.listDesigns()).filter((m) => m.versionOf === designId).sort((a, b) => (b.modified || 0) - (a.modified || 0)),
  saveVersion: (id, json, meta) => base.saveDesign(id, json, meta),
};
