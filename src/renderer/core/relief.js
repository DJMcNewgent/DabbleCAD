// Picture to solid: a lithophane (dark areas thick, so they block more light) or a relief
// (bright areas high). The result is a closed, printable mesh with a flat back.
import { makeShape, uid } from './doc.js';

/** Decode an image file into brightness values 0..1 (row 0 at the top), at most maxSide samples on its long side. */
export async function imageToHeights(buffer, maxSide = 300) {
  const url = URL.createObjectURL(new Blob([buffer]));
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the picture'));
      el.src = url;
    });
    const k = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(2, Math.round(img.width * k)), h = Math.max(2, Math.round(img.height * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // see-through areas count as white
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const data = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) data[i] = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255;
    return { data, w, h };
  } finally { URL.revokeObjectURL(url); }
}

/** Box blur, repeated: takes the speckle out of a photo so it prints cleanly. */
export function smoothHeights({ data, w, h }, passes = 1) {
  let src = data;
  for (let p = 0; p < passes; p++) {
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        sum += src[yy * w + xx]; n += 1;
      }
      out[y * w + x] = sum / n;
    }
    src = out;
  }
  return { data: src, w, h };
}

/**
 * Triangles (Float32Array of positions) for a slab whose top follows the picture.
 * width: size along X in mm (the depth follows the picture's proportions).
 * thin / thick: the slab's thickness at the lowest and highest points.
 * darkHigh: true for a lithophane (dark = thick), false for a relief (bright = high).
 */
export function reliefTriangles(heights, { width = 100, thin = 0.8, thick = 3, darkHigh = true, frame = 0, curve = 0 } = {}) {
  // the thickness at every point, with a full-thickness border added for a frame
  const sw = heights.w, sh = heights.h, cell0 = width / (sw - 1);
  const f = frame > 0 ? Math.max(1, Math.round(frame / cell0)) : 0;
  const w = sw + 2 * f, h = sh + 2 * f;
  const T = new Float32Array(w * h).fill(thick);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const v = heights.data[y * sw + x];
    T[(y + f) * w + x + f] = thin + (thick - thin) * Math.min(1, Math.max(0, darkHigh ? 1 - v : v));
  }
  const dx = (width + 2 * frame) / (w - 1), dy = dx;
  const z = (i, r) => T[(h - 1 - r) * w + i]; // r counts rows from the front (bottom of the picture)
  // curved: the sheet is wrapped part of the way round an upright cylinder, picture facing out
  const arc = Math.min(340, Math.max(0, curve)) * (Math.PI / 180), bent = arc > 0.01;
  const radius = bent ? (width + 2 * frame) / arc : 0;
  const perimeter = 2 * (w - 1) + 2 * (h - 1);
  const pos = new Float32Array(((w - 1) * (h - 1) * (bent ? 4 : 2) + perimeter * (bent ? 2 : 3)) * 9);
  let o = 0;
  const put = bent
    ? (x, y, zz) => { const a = (x / (dx * (w - 1)) - 0.5) * arc, rad = radius + zz; pos[o++] = rad * Math.sin(a); pos[o++] = -rad * Math.cos(a); pos[o++] = y; }
    : (x, y, zz) => { pos[o++] = x; pos[o++] = y; pos[o++] = zz; };
  // top
  for (let r = 0; r < h - 1; r++) for (let i = 0; i < w - 1; i++) {
    const x0 = i * dx, x1 = (i + 1) * dx, y0 = r * dy, y1 = (r + 1) * dy;
    const a = z(i, r), b = z(i + 1, r), c = z(i + 1, r + 1), d = z(i, r + 1);
    put(x0, y0, a); put(x1, y0, b); put(x1, y1, c);
    put(x0, y0, a); put(x1, y1, c); put(x0, y1, d);
    // a curved back cannot be one flat fan: it is a grid like the front
    if (bent) { put(x0, y0, 0); put(x1, y1, 0); put(x1, y0, 0); put(x0, y0, 0); put(x0, y1, 0); put(x1, y1, 0); }
  }
  // the rim, walked anticlockwise seen from above
  const rim = [];
  for (let i = 0; i < w - 1; i++) rim.push([i, 0]);
  for (let r = 0; r < h - 1; r++) rim.push([w - 1, r]);
  for (let i = w - 1; i > 0; i--) rim.push([i, h - 1]);
  for (let r = h - 1; r > 0; r--) rim.push([0, r]);
  const cx = ((w - 1) * dx) / 2, cy = ((h - 1) * dy) / 2;
  for (let k = 0; k < rim.length; k++) {
    const [i0, r0] = rim[k], [i1, r1] = rim[(k + 1) % rim.length];
    const x0 = i0 * dx, y0 = r0 * dy, x1 = i1 * dx, y1 = r1 * dy;
    // wall
    put(x0, y0, 0); put(x1, y1, 0); put(x1, y1, z(i1, r1));
    put(x0, y0, 0); put(x1, y1, z(i1, r1)); put(x0, y0, z(i0, r0));
    // flat back, as a fan around its middle
    if (!bent) { put(cx, cy, 0); put(x1, y1, 0); put(x0, y0, 0); }
  }
  return pos;
}

/** A ready-to-place shape for a picture. */
export function reliefNode(heights, options = {}, name = 'Picture relief') {
  const positions = reliefTriangles(heights, options);
  const node = makeShape('mesh', { mesh: { id: uid('m'), positions, smooth: true } }, options.darkHigh === false ? '#b0bec5' : '#ffffff', name);
  return node;
}
