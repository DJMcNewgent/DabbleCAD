// Depth from a photo. An ordinary photo is not a height map: its brightness says little about how
// far away things are. An optional model (Depth Anything V2 Small, Apache 2.0) works the depth out
// instead. It is downloaded once, on request, and runs on this computer: the picture goes nowhere.
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

const native = () => (typeof window !== 'undefined' && window.dabbleNative && window.dabbleNative.modelStatus ? window.dabbleNative : null);
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225], PATCH = 14;
let session = null, loading = null;
const hooks = { estimate: null, status: null, download: null }; // set by the automated checks

/** Only the desktop app can fetch and keep the model. */
export const available = () => !!(native() || hooks.status);
export const status = async () => (hooks.status ? hooks.status() : native() ? native().modelStatus('depth') : { known: false });
export const remove = async () => { session = null; loading = null; return native() ? native().modelRemove('depth') : false; };
export const cancelDownload = () => (native() ? native().modelCancel() : null);
let progressFn = null, hooked = false;
export async function download(onProgress) {
  if (hooks.download) return hooks.download(onProgress);
  const n = native();
  if (!n) return { ok: false, error: 'The model can only be downloaded in the desktop app' };
  if (!hooked) { hooked = true; n.onModelProgress((p) => { if (progressFn) progressFn(p); }); }
  progressFn = onProgress || null;
  try { return await n.modelDownload('depth'); } finally { progressFn = null; }
}

async function getSession() {
  if (session) return session;
  if (!loading) {
    loading = (async () => {
      const bytes = await native().modelRead('depth');
      if (!bytes) throw new Error('The depth model is not on this computer yet');
      const ort = await import('onnxruntime-web/wasm');
      ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, window.location.href).href };
      // several threads only where the page is allowed shared memory
      ort.env.wasm.numThreads = window.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
      const s = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      session = { ort, s };
      return session;
    })().catch((err) => { loading = null; throw err; });
  }
  return loading;
}

/** The picture as the model wants it: at most `size` on its long side, both sides a multiple of 14. */
export function prepare(img, size = 518) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const k = size / Math.max(iw, ih);
  const w = Math.max(PATCH, Math.round((iw * k) / PATCH) * PATCH), hgt = Math.max(PATCH, Math.round((ih * k) / PATCH) * PATCH);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = hgt;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.imageSmoothingQuality = 'high';
  cx.fillStyle = '#808080'; cx.fillRect(0, 0, w, hgt); // see-through parts become plain grey
  cx.drawImage(img, 0, 0, w, hgt);
  const px = cx.getImageData(0, 0, w, hgt).data, n = w * hgt, data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) data[c * n + i] = (px[i * 4 + c] / 255 - MEAN[c]) / STD[c];
  return { data, w, h: hgt };
}

/** Stretch what the model gives (bigger = nearer) to 0..1. */
export function normalise(values) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < values.length; i++) { const v = values[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const out = new Float32Array(values.length), span = hi - lo;
  if (span > 1e-12) for (let i = 0; i < values.length; i++) out[i] = (values[i] - lo) / span;
  return out;
}

/** Resize a grid of values evenly (no steps between the points). */
export function resample(src, sw, sh, dw, dh) {
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const fy = Math.max(0, Math.min(sh - 1, ((y + 0.5) * sh) / dh - 0.5)), y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < dw; x++) {
      const fx = Math.max(0, Math.min(sw - 1, ((x + 0.5) * sw) / dw - 0.5)), x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      out[y * dw + x] = (src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x1] * tx) * (1 - ty) + (src[y1 * sw + x0] * (1 - tx) + src[y1 * sw + x1] * tx) * ty;
    }
  }
  return out;
}

/** How near each part of a photo is: { w, h, data } with data 0 (far) to 1 (near). */
export async function estimateDepth(img, { size = 518 } = {}) {
  if (hooks.estimate) return hooks.estimate(img, size);
  const { ort, s } = await getSession();
  const p = prepare(img, size);
  const input = new ort.Tensor('float32', p.data, [1, 3, p.h, p.w]);
  const res = await s.run({ [s.inputNames[0]]: input });
  const out = res[s.outputNames[0]], dims = out.dims;
  const h = dims[dims.length - 2], w = dims[dims.length - 1];
  return { w, h, data: normalise(out.data) };
}

export const _test = { hooks };
