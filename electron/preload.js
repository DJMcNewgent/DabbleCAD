// DabbleCAD - preload bridge. Exposes a small, explicit API to the renderer.
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const smokeShotDirArg = process.argv.find((arg) => arg.startsWith('--dabble-smoke-shot-dir='));
if (smokeShotDirArg) {
  contextBridge.exposeInMainWorld('__shotDir', smokeShotDirArg.slice('--dabble-smoke-shot-dir='.length));
}

contextBridge.exposeInMainWorld('dabbleNative', {
  getSettings: call('settings:get'),
  setSettings: call('settings:set'),
  relaunch: call('app:relaunch'),
  gpuInfo: call('gpu:info'),
  listDesigns: call('designs:list'),
  loadDesign: call('designs:load'),
  saveDesign: call('designs:save'),
  patchDesignMeta: call('designs:meta'),
  deleteDesign: call('designs:delete'),
  openDesignsFolder: call('designs:folder'),
  openDialog: call('dialog:open'),
  saveDialog: call('dialog:save'),
  reveal: call('shell:reveal'),
  openInSlicer: call('slicer:open'),
  pickApp: call('dialog:pick-app'),
  pickFolder: call('dialog:pick-folder'),
  downloadsInfo: call('downloads:info'),
  openDownloads: call('downloads:open'),
  checkUpdate: call('update:check'),
  downloadUpdate: call('update:download'),
  installUpdate: call('update:install'),
  onUpdateProgress: (fn) => ipcRenderer.on('update:progress', (_e, p) => fn(p)),
  openExternal: call('shell:open-external'),
  modelStatus: call('model:status'),
  modelDownload: call('model:download'),
  modelCancel: call('model:cancel'),
  modelRead: call('model:read'),
  modelRemove: call('model:remove'),
  onModelProgress: (fn) => ipcRenderer.on('model:progress', (_e, p) => fn(p)),
  listFonts: call('fonts:list'),
  loadFont: call('fonts:load'),
  pendingFile: call('app:pending-file'),
  onOpenFile: (fn) => ipcRenderer.on('app:open-file', (_e, file) => fn(file)),
  onBeforeClose: (fn) => ipcRenderer.on('app:before-close', () => fn()),
  closeReady: () => ipcRenderer.send('app:close-ready'),
  closeHold: () => ipcRenderer.send('app:close-hold'),
  closeCancel: () => ipcRenderer.send('app:close-cancel'),
  smokeShot: call('smoke:shot'),
  smokeRightClick: call('smoke:right-click'),
  onSerialPorts: (fn) => ipcRenderer.on('serial:ports', (_e, ports) => fn(ports)),
  chooseSerialPort: (id) => ipcRenderer.send('serial:choose', id),
  tcpConnect: call('tcp:connect'),
  tcpWrite: (bytes) => ipcRenderer.send('tcp:write', bytes),
  tcpClose: call('tcp:close'),
  onTcpData: (fn) => { ipcRenderer.removeAllListeners('tcp:data'); ipcRenderer.on('tcp:data', (_e, bytes) => fn(bytes)); },
  onTcpClose: (fn) => { ipcRenderer.removeAllListeners('tcp:closed'); ipcRenderer.on('tcp:closed', (_e, msg) => fn(msg)); },
});
