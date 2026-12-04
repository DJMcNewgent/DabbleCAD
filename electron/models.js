// DabbleCAD - optional models. Nothing here is fetched unless the user asks for it: a model is
// downloaded once, checked against a known SHA-256, and kept in the user-data folder. The pictures
// it is used on never leave the computer.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

// Depth Anything V2 Small (Apache 2.0), at one fixed revision so the checksum always fits.
const MODELS = {
  depth: {
    name: 'Depth Anything V2 Small',
    file: 'depth-anything-v2-small.onnx',
    url: 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model.onnx',
    size: 99060839,
    sha256: 'afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c',
  },
};

function registerModels({ ipcMain, app, net, getWindow }) {
  const dir = () => path.join(app.getPath('userData'), 'models');
  const fileOf = (m) => path.join(dir(), m.file);
  const present = (m) => { try { return fs.statSync(fileOf(m)).size === m.size; } catch { return false; } };
  let busy = false, stop = null;

  ipcMain.handle('model:status', (_e, id) => {
    const m = MODELS[id];
    return m ? { known: true, name: m.name, size: m.size, present: present(m), busy } : { known: false };
  });

  ipcMain.handle('model:download', async (_e, id) => {
    const m = MODELS[id];
    if (!m) return { ok: false, error: 'Unknown model' };
    if (present(m)) return { ok: true };
    if (busy) return { ok: false, error: 'A download is already running' };
    busy = true;
    const part = fileOf(m) + '.part';
    const ctl = new AbortController();
    stop = () => ctl.abort();
    try {
      fs.mkdirSync(dir(), { recursive: true });
      const res = await net.fetch(m.url, { headers: { 'User-Agent': 'DabbleCAD' }, signal: ctl.signal });
      if (!res.ok || !res.body) throw new Error(`The download failed with status ${res.status}`);
      const total = Number(res.headers.get('content-length')) || m.size;
      const hash = crypto.createHash('sha256');
      const out = fs.createWriteStream(part);
      const reader = res.body.getReader();
      let received = 0, lastSent = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        hash.update(value);
        if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
        received += value.length;
        const now = Date.now(), win = getWindow();
        if (win && now - lastSent > 150) { lastSent = now; win.webContents.send('model:progress', { id, received, total }); }
      }
      await new Promise((resolve, reject) => { out.on('error', reject); out.end(resolve); });
      if (hash.digest('hex') !== m.sha256) throw new Error('The download did not match its checksum and was discarded');
      fs.renameSync(part, fileOf(m));
      return { ok: true, bytes: received };
    } catch (err) {
      try { fs.rmSync(part, { force: true }); } catch { /* nothing to clean */ }
      const cancelled = ctl.signal.aborted;
      return { ok: false, cancelled, error: cancelled ? 'The download was cancelled' : String(err && err.message ? err.message : err) };
    } finally { busy = false; stop = null; }
  });

  ipcMain.handle('model:cancel', () => { if (stop) stop(); return true; });

  ipcMain.handle('model:read', async (_e, id) => {
    const m = MODELS[id];
    if (!m || !present(m)) return null;
    return fs.promises.readFile(fileOf(m));
  });

  ipcMain.handle('model:remove', (_e, id) => {
    const m = MODELS[id];
    if (!m || busy) return false;
    try { fs.rmSync(fileOf(m), { force: true }); return true; } catch { return false; }
  });
}

module.exports = { registerModels, MODELS };
