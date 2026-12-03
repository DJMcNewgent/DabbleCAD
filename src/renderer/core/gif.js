// A small animated GIF writer: frames of RGBA pixels in, one looping .gif out.
// The colours of all frames are reduced to one shared table of up to 256 (median cut).

/** Choose up to `max` colours that cover the frames well. Returns { palette: Uint8Array(rgb...), lookup(r, g, b) }. */
export function buildPalette(frames, max = 256) {
  // count colours at 5 bits a channel
  const counts = new Uint32Array(32768);
  for (const px of frames) {
    const step = Math.max(1, Math.floor(px.length / 4 / 60000)) * 4; // a sample is enough
    for (let i = 0; i < px.length; i += step) counts[((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3)] += 1;
  }
  let bins = [];
  for (let i = 0; i < 32768; i++) if (counts[i]) bins.push(i);
  const chan = (bin, c) => (c === 0 ? bin >> 10 : c === 1 ? (bin >> 5) & 31 : bin & 31);
  const boxes = [bins];
  const span = (box) => {
    let best = 0, axis = 0;
    for (let c = 0; c < 3; c++) {
      let lo = 31, hi = 0;
      for (const b of box) { const v = chan(b, c); if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi - lo > best) { best = hi - lo; axis = c; }
    }
    return { best, axis };
  };
  while (boxes.length < max) {
    // split the box with the widest spread of colour
    let pick = -1, info = null;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].length < 2) continue;
      const s = span(boxes[i]);
      if (!info || s.best * Math.sqrt(boxes[i].length) > info.best * Math.sqrt(boxes[pick].length)) { pick = i; info = s; }
    }
    if (pick < 0 || info.best === 0) break;
    const box = boxes[pick].sort((a, b) => chan(a, info.axis) - chan(b, info.axis));
    let total = 0;
    for (const b of box) total += counts[b];
    let run = 0, cut = 1;
    for (let i = 0; i < box.length - 1; i++) { run += counts[box[i]]; if (run >= total / 2) { cut = i + 1; break; } cut = i + 1; }
    boxes.splice(pick, 1, box.slice(0, cut), box.slice(cut));
  }
  bins = null;
  const n = boxes.length;
  const palette = new Uint8Array(n * 3);
  boxes.forEach((box, i) => {
    let r = 0, g = 0, b = 0, w = 0;
    for (const bin of box) { const c = counts[bin]; r += chan(bin, 0) * c; g += chan(bin, 1) * c; b += chan(bin, 2) * c; w += c; }
    palette[i * 3] = Math.round(((r / w) * 255) / 31); palette[i * 3 + 1] = Math.round(((g / w) * 255) / 31); palette[i * 3 + 2] = Math.round(((b / w) * 255) / 31);
  });
  const cache = new Int16Array(32768).fill(-1);
  const lookup = (r, g, b) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let at = cache[key];
    if (at >= 0) return at;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const dr = palette[i * 3] - r, dg = palette[i * 3 + 1] - g, db = palette[i * 3 + 2] - b;
      const d = dr * dr * 2 + dg * dg * 4 + db * db; // the eye is keenest on green
      if (d < best) { best = d; at = i; }
    }
    cache[key] = at;
    return at;
  };
  return { palette, count: n, lookup };
}

/** GIF's flavour of LZW: `indices` (one byte a pixel) -> the data sub-blocks for one image. */
function lzw(indices, minBits, out) {
  const clear = 1 << minBits, end = clear + 1;
  let bits = minBits + 1, next = end + 1;
  let table = new Map();
  let acc = 0, accBits = 0;
  const block = new Uint8Array(255);
  let fill = 0;
  const emit = (code) => {
    acc |= code << accBits; accBits += bits;
    while (accBits >= 8) {
      block[fill++] = acc & 255; acc >>>= 8; accBits -= 8;
      if (fill === 255) { out.push(255, ...block); fill = 0; }
    }
  };
  out.push(minBits);
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const c = indices[i], key = (prefix << 8) | c;
    const found = table.get(key);
    if (found !== undefined) { prefix = found; continue; }
    emit(prefix);
    if (next < 4096) {
      table.set(key, next++);
      if (next > (1 << bits) && bits < 12) bits += 1;
    } else {
      emit(clear);
      table = new Map(); bits = minBits + 1; next = end + 1;
    }
    prefix = c;
  }
  emit(prefix);
  emit(end);
  if (accBits > 0) { block[fill++] = acc & 255; }
  if (fill) out.push(fill, ...block.subarray(0, fill));
  out.push(0);
}

/**
 * frames: [Uint8ClampedArray | Uint8Array] of RGBA pixels, each width x height. delay: time for
 * one frame in milliseconds. Returns the file as a Uint8Array.
 */
export function encodeGif(frames, width, height, { delay = 80, loop = true } = {}) {
  if (!frames.length) throw new Error('No frames to save');
  const { palette, count, lookup } = buildPalette(frames);
  let depth = 1;
  while ((1 << depth) < count) depth += 1;
  const size = 1 << depth;
  const out = [];
  const word = (v) => out.push(v & 255, (v >> 8) & 255);
  out.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61); // GIF89a
  word(width); word(height);
  out.push(0x80 | (depth - 1) | ((depth - 1) << 4), 0, 0);
  for (let i = 0; i < size; i++) out.push(i < count ? palette[i * 3] : 0, i < count ? palette[i * 3 + 1] : 0, i < count ? palette[i * 3 + 2] : 0);
  if (loop) out.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  const cs = Math.max(2, Math.round(delay / 10)); // browsers play anything quicker than 2/100 s at a crawl
  const indices = new Uint8Array(width * height);
  const chunks = [Uint8Array.from(out)];
  for (const px of frames) {
    const part = [0x21, 0xf9, 4, 0, cs & 255, (cs >> 8) & 255, 0, 0, 0x2c, 0, 0, 0, 0, width & 255, (width >> 8) & 255, height & 255, (height >> 8) & 255, 0];
    for (let i = 0, p = 0; i < indices.length; i++, p += 4) indices[i] = lookup(px[p], px[p + 1], px[p + 2]);
    lzw(indices, Math.max(2, depth), part);
    chunks.push(Uint8Array.from(part));
  }
  chunks.push(Uint8Array.from([0x3b]));
  let total = 0;
  for (const c of chunks) total += c.length;
  const file = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { file.set(c, at); at += c.length; }
  return file;
}
