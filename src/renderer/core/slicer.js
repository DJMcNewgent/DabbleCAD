// A basic slicer: turns a closed solid into layers of tool paths and G-code for a filament
// printer. It makes walls, solid tops and bottoms, line infill, a skirt or brim, retractions and
// colour-change stops. It does not make supports, and it knows nothing about a particular
// printer beyond the facts in "My printer": for a hard print, a full slicer does more.
import { kernel, toSolid } from './solid.js';
import { MATERIALS } from './printer.js';

/** The settings a slice starts from, for this printer. */
export function sliceSettings(printer, over = {}) {
  const mat = MATERIALS[printer.material] || MATERIALS.PLA;
  const layer = printer.layer;
  const skin = Math.max(2, Math.ceil(0.8 / layer - 1e-9));
  return {
    layer, // mm
    first: +Math.max(layer, Math.min(0.3, printer.nozzle * 0.6)).toFixed(2), // first layer height, mm
    width: +(printer.nozzle * 1.125).toFixed(3), // width of one line of plastic, mm
    walls: printer.walls,
    infill: printer.infill, // percent
    top: skin, bottom: skin, // solid layers
    speed: 50, firstSpeed: 20, travel: 150, // mm/s
    nozzleTemp: mat.nozzle, bedTemp: mat.bed, fan: mat.fan, // degrees C, percent
    retract: 0.8, retractSpeed: 35, // mm, mm/s
    edge: 'skirt', // 'skirt', 'brim' or 'none'
    brim: 5, // mm wide
    filament: 1.75, // mm
    flow: 1,
    center: true, // put the design in the middle of the bed
    changes: [], // colour changes: [{ z, name }], each stops the print at that height
    ...over,
  };
}

// ------------------------------------------------------------------ outlines
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * Straight lines that fill a set of outlines (outer loops and holes together, even-odd), `spacing`
 * apart at `angle` degrees. Returns [[x1, y1, x2, y2], ...] in the order a nozzle would draw
 * them: line by line, back and forth.
 */
export function fillLines(polys, spacing, angle = 0, minLength = 0.2) {
  if (!polys.length || !(spacing > 0.01)) return [];
  const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const rows = new Map();
  let k0 = Infinity, k1 = -Infinity;
  for (const poly of polys) {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      // turned so the fill lines run along X
      const px = p[0] * c + p[1] * s, py = -p[0] * s + p[1] * c, qx = q[0] * c + q[1] * s, qy = -q[0] * s + q[1] * c;
      if (py === qy) continue;
      const lo = Math.min(py, qy), hi = Math.max(py, qy);
      // rows sit at (k + 0.5) * spacing, so the same rows are used on every layer
      const from = Math.ceil(lo / spacing - 0.5), to = Math.ceil(hi / spacing - 0.5) - 1;
      for (let k = from; k <= to; k++) {
        const y = (k + 0.5) * spacing;
        const x = px + ((y - py) / (qy - py)) * (qx - px);
        let row = rows.get(k);
        if (!row) { row = []; rows.set(k, row); }
        row.push(x);
        if (k < k0) k0 = k;
        if (k > k1) k1 = k;
      }
    }
  }
  const out = [];
  let forward = true;
  for (let k = k0; k <= k1; k++) {
    const row = rows.get(k);
    if (!row || row.length < 2) continue;
    row.sort((p, q) => p - q);
    const y = (k + 0.5) * spacing, segs = [];
    for (let i = 0; i + 1 < row.length; i += 2) if (row[i + 1] - row[i] >= minLength) segs.push([row[i], row[i + 1]]);
    if (!segs.length) continue;
    if (!forward) segs.reverse();
    for (const [x0, x1] of segs) {
      const xa = forward ? x0 : x1, xb = forward ? x1 : x0;
      // turned back
      out.push([xa * c - y * s, xa * s + y * c, xb * c - y * s, xb * s + y * c]);
    }
    forward = !forward;
  }
  return out;
}

const polysOf = (cs) => (cs.isEmpty() ? [] : cs.toPolygons().map((poly) => poly.map((p) => [p[0], p[1]])).filter((poly) => poly.length >= 3));
const lengthOf = (pts, closed) => { let l = 0; for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]); return closed && pts.length > 1 ? l + dist(pts[pts.length - 1], pts[0]) : l; };

/** A closed loop, started from its corner nearest to `at`. */
function startNear(poly, at) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < poly.length; i++) { const d = dist(poly[i], at); if (d < bd) { bd = d; best = i; } }
  return best ? [...poly.slice(best), ...poly.slice(0, best)] : poly;
}

/** Loops in the order that keeps the moves between them short, from `at`. Returns the loops and where the last one ends. */
function orderLoops(loops, at) {
  const left = loops.slice(), out = [];
  let here = at;
  while (left.length) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < left.length; i++) {
      for (let j = 0; j < left[i].length; j += Math.max(1, Math.floor(left[i].length / 24))) { const d = dist(left[i][j], here); if (d < bd) { bd = d; best = i; } }
    }
    const loop = startNear(left.splice(best, 1)[0], here);
    out.push(loop);
    here = loop[0];
  }
  return { loops: out, at: here };
}

// ------------------------------------------------------------------ slicing
/**
 * Slice a solid (a kernel solid in millimetres, Z up) for a printer.
 * Returns { layers: [{ z, height, paths: [{ type, pts, closed }] }], size, shift, settings, warnings }.
 * Path types: 'skirt', 'outer', 'inner', 'solid', 'sparse'. The solid is not freed.
 * onProgress(fraction) is called as the layers are made; return false from it to stop (resolves to null).
 */
export async function sliceSolid(solid, printer, settings, { onProgress = null } = {}) {
  const api = kernel();
  if (!api) throw new Error('The solid kernel is not ready');
  const st = settings, w = st.width;
  const made = [];
  const k = (x) => { made.push(x); return x; };
  const free = (list) => { for (const x of list) { try { x.delete(); } catch { /* already gone */ } } };
  try {
    const bb = solid.boundingBox();
    const size = [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]];
    if (!(size[2] > 0.05)) throw new Error('There is nothing to slice');
    const bed = printer.bed, corner = printer.origin !== 'center';
    // where the design goes on the bed: its middle on the bed's middle, or where it stands on the workplane
    const mid = corner ? [bed.x / 2, bed.y / 2] : [0, 0];
    const shift = st.center
      ? [mid[0] - (bb.min[0] + bb.max[0]) / 2, mid[1] - (bb.min[1] + bb.max[1]) / 2, -bb.min[2]]
      : [mid[0], mid[1], -bb.min[2]];
    const body = k(solid.translate(shift));
    const warnings = [];
    if (size[0] > bed.x + 0.01 || size[1] > bed.y + 0.01 || size[2] > bed.z + 0.01) warnings.push('The design is bigger than the printer');
    else {
      const lo = [bb.min[0] + shift[0], bb.min[1] + shift[1]], hi = [bb.max[0] + shift[0], bb.max[1] + shift[1]];
      const b0 = corner ? [0, 0] : [-bed.x / 2, -bed.y / 2], b1 = corner ? [bed.x, bed.y] : [bed.x / 2, bed.y / 2];
      if (lo[0] < b0[0] - 0.01 || lo[1] < b0[1] - 0.01 || hi[0] > b1[0] + 0.01 || hi[1] > b1[1] + 0.01) warnings.push('The design hangs over the edge of the bed where it stands. Turn on "Middle of the bed".');
    }

    // layer heights
    const heights = [];
    let z = 0;
    while (z < size[2] - 0.02 && heights.length < 6000) {
      const hgt = heights.length ? st.layer : st.first;
      heights.push({ bottom: z, height: hgt });
      z += hgt;
    }
    const n = heights.length;
    // the outline of every layer, taken through its middle
    const cuts = [];
    for (let i = 0; i < n; i++) {
      const at = Math.min(heights[i].bottom + heights[i].height / 2, size[2] - 0.005);
      cuts.push(k(body.slice(at)));
      if (i % 40 === 39) { await new Promise((r) => setTimeout(r)); if (onProgress && onProgress((i / n) * 0.3) === false) return null; }
    }
    const walls = Math.max(1, Math.round(st.walls));
    const layers = [];
    let here = [mid[0], mid[1]];
    for (let i = 0; i < n; i++) {
      const cs = cuts[i], temp = [], t = (x) => { temp.push(x); return x; };
      const paths = [];
      // lines of plastic have round sides that bed into each other, so they sit a little closer than their width
      const sp = w - heights[i].height * (1 - Math.PI / 4);
      try {
        if (!cs.isEmpty()) {
          // skirt or brim, on the plate only
          if (i === 0 && st.edge !== 'none') {
            const rings = st.edge === 'brim' ? Math.max(1, Math.round(st.brim / w)) : 2;
            const away = st.edge === 'brim' ? 0 : 5;
            for (let r = rings - 1; r >= 0; r--) {
              const ring = polysOf(t(cs.offset(away + w * (r + 0.5), 'Round', 2, 24)));
              // a brim goes round the outside only; holes keep their size
              const outer = ring.filter((p) => signedArea(p) > 0);
              const ord = orderLoops(outer, here);
              here = ord.at;
              for (const loop of ord.loops) paths.push({ type: 'skirt', pts: loop, closed: true });
            }
          }
          // walls: the inside ones first, the outside one last
          for (let r = walls - 1; r >= 0; r--) {
            const loops = polysOf(t(cs.offset(-(w / 2 + r * sp), 'Miter', 2)));
            const ord = orderLoops(loops, here);
            here = ord.at;
            for (const loop of ord.loops) paths.push({ type: r === 0 ? 'outer' : 'inner', pts: loop, closed: true });
          }
          // what is left inside the walls: solid near a top or a bottom, thin infill elsewhere
          const inner = t(cs.offset(-(w / 2 + (walls - 1) * sp + sp / 2 - w * 0.12), 'Miter', 2));
          if (!inner.isEmpty()) {
            let core = null;
            if (i >= st.bottom && i + st.top < n) {
              core = inner;
              for (let j = i - st.bottom; j <= i + st.top && !core.isEmpty(); j++) if (j !== i) core = t(core.intersect(cuts[j]));
            }
            const skin = core ? t(inner.subtract(core)) : inner;
            const angle = i % 2 ? 135 : 45;
            const draw = (lines, type, gap) => {
              let prev = null;
              let run = null;
              for (const [x1, y1, x2, y2] of lines) {
                // neighbouring lines are joined at their ends into one zigzag
                if (run && prev && dist(prev, [x1, y1]) <= gap * 1.6) run.pts.push([x1, y1], [x2, y2]);
                else { run = { type, pts: [[x1, y1], [x2, y2]], closed: false }; paths.push(run); }
                prev = [x2, y2];
              }
              if (prev) here = prev;
            };
            if (!skin.isEmpty()) draw(fillLines(polysOf(skin), sp, angle, w * 0.6), 'solid', sp);
            const sparseGap = st.infill > 0 ? sp / Math.min(1, st.infill / 100) : 0;
            if (core && sparseGap && !core.isEmpty()) draw(fillLines(polysOf(core), sparseGap, angle, w), 'sparse', sparseGap);
          }
        }
      } finally { free(temp); }
      layers.push({ z: heights[i].bottom + heights[i].height, height: heights[i].height, paths });
      if (i % 8 === 7) { await new Promise((r) => setTimeout(r)); if (onProgress && onProgress(0.3 + (i / n) * 0.7) === false) return null; }
    }
    if (onProgress) onProgress(1);
    return { layers, size, shift, settings: st, warnings };
  } finally { free(made); }
}

function signedArea(poly) {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

/** Slice a mesh geometry (world millimetres). Throws when it is not a closed solid. */
export async function sliceGeometry(geo, printer, settings, options = {}) {
  const solid = toSolid(geo);
  if (!solid) throw new Error('The design is not a closed solid, so it cannot be sliced. Repair it in the Mesh tools first.');
  try { return await sliceSolid(solid, printer, settings, options); } finally { solid.delete(); }
}

// ------------------------------------------------------------------ G-code
const SPEED = { skirt: 0.6, outer: 0.6, inner: 1, solid: 1, sparse: 1.2 };
const f3 = (v) => (Math.round(v * 1000) / 1000).toString();
const f5 = (v) => (Math.round(v * 100000) / 100000).toString();

export const START_GCODE = ['M140 S{bed} ; heat the bed', 'M104 S{nozzle} ; heat the nozzle', 'G28 ; home', 'M190 S{bed} ; wait for the bed', 'M109 S{nozzle} ; wait for the nozzle', 'G90 ; positions in millimetres from the origin', 'M83 ; plastic measured move by move', 'G92 E0'].join('\n');
export const END_GCODE = ['G1 F1800 E-2 ; pull the plastic back', 'G91', 'G1 Z10 F600 ; lift off the print', 'G90', 'M104 S0 ; nozzle off', 'M140 S0 ; bed off', 'M107 ; fan off', 'M84 ; motors off'].join('\n');

/**
 * G-code (Marlin style, also read by Klipper and RepRapFirmware) for a slice, with what it will
 * take. Returns { gcode, seconds, filamentMm, grams, layers, changes }.
 */
export function writeGcode(slice, printer, { start = START_GCODE, end = END_GCODE, title = 'design' } = {}) {
  const st = slice.settings, w = st.width;
  const mat = MATERIALS[printer.material] || MATERIALS.PLA;
  const fil = Math.PI * (st.filament / 2) ** 2;
  const out = [];
  const fill = (text) => text.replace(/\{bed\}/g, String(Math.round(st.bedTemp))).replace(/\{nozzle\}/g, String(Math.round(st.nozzleTemp)));
  out.push(`; ${title}`, '; sliced by DabbleCAD (basic slicer: no supports)', `; layer ${st.layer} mm, first ${st.first} mm, line ${w} mm, ${st.walls} walls, ${st.infill}% infill, ${printer.material}`, fill(start));
  let x = null, y = null, e = 0, seconds = 0, retracted = false;
  const changes = (st.changes || []).slice().sort((a, b) => a.z - b.z);
  let nextChange = 0;
  const done = [];
  const travelTo = (p, speed) => {
    const d = x === null ? 10 : Math.hypot(p[0] - x, p[1] - y);
    if (d < 1e-4) return;
    if (d > 2 && st.retract > 0 && !retracted) { out.push(`G1 E-${f5(st.retract)} F${Math.round(st.retractSpeed * 60)}`); retracted = true; seconds += st.retract / st.retractSpeed; }
    out.push(`G0 X${f3(p[0])} Y${f3(p[1])} F${Math.round(speed * 60)}`);
    seconds += d / speed;
    x = p[0]; y = p[1];
  };
  const lineTo = (p, perMm, speed) => {
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d < 1e-4) return;
    if (retracted) { out.push(`G1 E${f5(st.retract)} F${Math.round(st.retractSpeed * 60)}`); retracted = false; seconds += st.retract / st.retractSpeed; }
    const de = d * perMm;
    out.push(`G1 X${f3(p[0])} Y${f3(p[1])} E${f5(de)} F${Math.round(speed * 60)}`);
    e += de; seconds += d / speed;
    x = p[0]; y = p[1];
  };
  slice.layers.forEach((layer, i) => {
    while (nextChange < changes.length && changes[nextChange].z <= layer.z - layer.height + 1e-6) {
      const c = changes[nextChange++];
      if (i > 0) { out.push(`M600 ; change the filament (${c.name ? c.name + ', ' : ''}at ${f3(layer.z - layer.height)} mm)`); done.push({ z: layer.z - layer.height, layer: i + 1, name: c.name || '' }); seconds += 90; }
    }
    out.push(`;LAYER:${i}`, `G1 Z${f3(layer.z)} F600`);
    if (i === 1 && st.fan > 0) out.push(`M106 S${Math.round((255 * Math.min(100, st.fan)) / 100)} ; fan on`);
    // the cross-section of a line of plastic: a rectangle with round ends
    const area = (w - layer.height) * layer.height + Math.PI * (layer.height / 2) ** 2;
    const perMm = (area / fil) * st.flow;
    for (const path of layer.paths) {
      const base = i === 0 ? st.firstSpeed : st.speed * (SPEED[path.type] || 1);
      const speed = Math.max(5, i === 0 ? Math.min(st.firstSpeed, base) : base);
      travelTo(path.pts[0], st.travel);
      for (let j = 1; j < path.pts.length; j++) lineTo(path.pts[j], perMm, speed);
      if (path.closed) lineTo(path.pts[0], perMm, speed);
    }
  });
  out.push(fill(end));
  // moves take longer than length / speed: the head speeds up and slows down at every corner
  seconds = seconds * 1.15 + slice.layers.length * 0.5;
  const filamentMm = e;
  const grams = ((filamentMm * fil) / 1000) * mat.density;
  out.splice(2, 0, `; about ${formatTime(seconds)}, ${(filamentMm / 1000).toFixed(2)} m of filament (${grams.toFixed(1)} g)`);
  return { gcode: out.join('\n') + '\n', seconds, filamentMm, grams, layers: slice.layers.length, changes: done };
}

/** 3725 -> "1 h 2 min". */
export function formatTime(seconds) {
  const m = Math.max(1, Math.round(seconds / 60));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

/** The length of plastic line in a layer by kind, in millimetres (for the preview's key). */
export function layerLengths(layer) {
  const out = {};
  for (const p of layer.paths) out[p.type] = (out[p.type] || 0) + lengthOf(p.pts, p.closed);
  return out;
}
