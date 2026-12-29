// Parametric generators: functional parts built directly with the solid kernel, so every
// result is a closed, printable mesh. Dimensions are real millimetres at scale 1.
import * as THREE from 'three';
import { kernel, fromSolid, toSolid, withSolid } from './solid.js';

const R = (key, label, min, max, step, def) => ({ key, label, type: 'range', min, max, step, def });
const S = (key, label, options, def) => ({ key, label, type: 'select', options, def });
// a clearance: a new shape starts with it moved to suit the printer's measured fit (see printer.js)
const FIT = (def) => ({ ...def, fit: true });

/** Run a kernel build; every intermediate registered with `k()` is freed afterwards. */
function make(fn, fallback = [20, 20, 20]) {
  const api = kernel();
  if (!api) return new THREE.BoxGeometry(...fallback);
  const made = [];
  const k = (x) => { made.push(x); return x; };
  try {
    const out = k(fn(api, k));
    if (out.isEmpty() || out.status() !== 'NoError') return new THREE.BoxGeometry(...fallback);
    return fromSolid(out);
  } catch (err) {
    console.warn('Generator failed', err);
    return new THREE.BoxGeometry(...fallback);
  } finally {
    for (const m of new Set(made)) { try { m.delete(); } catch { /* freed */ } }
  }
}

const hexPoints = (acrossFlats) => {
  const r = acrossFlats / 2 / Math.cos(Math.PI / 6);
  return [0, 1, 2, 3, 4, 5].map((i) => [r * Math.cos((i * Math.PI) / 3), r * Math.sin((i * Math.PI) / 3)]);
};

/** Rounded printable thread: an off-centre circle swept along a helix. */
function threadSolid(api, k, diameter, pitch, length) {
  const depth = Math.min(0.6 * pitch, diameter * 0.2);
  const core = diameter / 2 - depth / 2;
  const profile = k(k(api.CrossSection.circle(core, 40)).translate(depth / 2, 0));
  const turns = length / pitch;
  // 24 steps a turn, eased to no fewer than 12 on very long fine threads
  const divisions = Math.max(8, Math.min(Math.ceil(turns * 24), Math.max(900, Math.ceil(turns * 12))));
  return k(api.Manifold.extrude(profile, length, divisions, 360 * turns));
}

/** Cylinder along +Y starting at y0, centred on (x, z). */
function cylY(api, k, radius, y0, len, x, z, segs = 40) {
  return k(k(k(api.Manifold.cylinder(len, radius, radius, segs)).rotate(-90, 0, 0)).translate(x, y0, z));
}

function roundedRect(api, k, w, d, r) {
  const rr = Math.max(0, Math.min(r, Math.min(w, d) / 2 - 0.01));
  if (rr < 0.01) return k(api.CrossSection.square([w, d], true));
  return k(k(api.CrossSection.square([w - 2 * rr, d - 2 * rr], true)).offset(rr, 'Round', 2, 32));
}


// ------------------------------------------------------------------ gears
/** Outline of an involute spur gear: module m, z teeth, pressure angle in degrees. */
export function involuteGearPoints(m, z, pressureDeg = 20, backlash = 0) {
  const pa = (pressureDeg * Math.PI) / 180;
  const r = (m * z) / 2, rb = r * Math.cos(pa), ra = r + m, rf = Math.max(r - 1.25 * m, 0.2 * r);
  const inv = (a) => Math.tan(a) - a;
  const half = Math.PI / (2 * z) - backlash / (2 * r);
  // half the tooth's angle at radius rr (it narrows towards the tip)
  const theta = (rr) => half + inv(pa) - inv(Math.acos(Math.min(1, rb / rr)));
  const r0 = Math.max(rb, rf);
  // a tooth that would come to a point before the tip circle stops there
  let tip = ra;
  if (theta(tip) < 0.002) { let lo = r0, hi = ra; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (theta(mid) > 0.002) lo = mid; else hi = mid; } tip = lo; }
  const steps = 8, pts = [];
  const at = (rr, a) => [rr * Math.cos(a), rr * Math.sin(a)];
  for (let i = 0; i < z; i++) {
    const c = (i / z) * Math.PI * 2;
    const flank = [];
    for (let j = 0; j <= steps; j++) { const rr = r0 + ((tip - r0) * j) / steps; flank.push([rr, theta(rr)]); }
    if (rf < r0 - 1e-6) pts.push(at(rf, c - flank[0][1]));
    for (const [rr, t] of flank) pts.push(at(rr, c - t));
    for (const [rr, t] of flank.reverse()) pts.push(at(rr, c + t));
    if (rf < r0 - 1e-6) pts.push(at(rf, c + flank[flank.length - 1][1]));
    pts.push(at(rf, c + Math.PI / z)); // keeps the root round between teeth
  }
  return pts;
}

/** Outline of a rack that meshes with involuteGearPoints, teeth pointing +Y, base below y = 0. */
function rackPoints(m, teeth, pressureDeg, base) {
  const pa = (pressureDeg * Math.PI) / 180, p = Math.PI * m, add = m, ded = 1.25 * m;
  const tipHalf = p / 4 - add * Math.tan(pa), rootHalf = p / 4 + ded * Math.tan(pa);
  const pts = [[0, -ded - base], [teeth * p, -ded - base], [teeth * p, -ded]];
  for (let i = teeth - 1; i >= 0; i--) {
    const c = (i + 0.5) * p;
    pts.push([c + rootHalf, -ded], [c + Math.max(0.05, tipHalf), add], [c - Math.max(0.05, tipHalf), add], [c - rootHalf, -ded]);
  }
  pts.push([0, -ded]);
  return pts;
}

// ------------------------------------------------------------------ Gridfinity-style storage
const GRID = 42, GRID_Z = 7;
/** A thin plate of a rounded rectangle at height z: two of them hulled make a chamfered step. */
function plate(api, k, w, d, r, z, side = 0) {
  // side: 1 sits on z, -1 hangs under it, 0 straddles it, so a stack starts and ends exactly on its levels
  return k(k(api.Manifold.extrude(roundedRect(api, k, w, d, r), 0.01)).translate(0, 0, side > 0 ? z : side < 0 ? z - 0.01 : z - 0.005));
}
/** A stack of chamfered or straight steps through [z, width, depth, corner radius] levels. */
function stack(api, k, levels) {
  const parts = [];
  for (let i = 0; i < levels.length - 1; i++) {
    const [z0, w0, d0, r0] = levels[i], [z1, w1, d1, r1] = levels[i + 1];
    parts.push(k(api.Manifold.hull([plate(api, k, w0, d0, r0, z0, i === 0 ? 1 : 0), plate(api, k, w1, d1, r1, z1, i === levels.length - 2 ? -1 : 0)])));
  }
  return parts.length === 1 ? parts[0] : k(api.Manifold.union(parts));
}
const cells = (nx, ny) => { const out = []; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) out.push([(i - (nx - 1) / 2) * GRID, (j - (ny - 1) / 2) * GRID]); return out; };

const SCREWS = {
  // clearance hole, cap head diameter, head height, countersunk head diameter, nut across flats, nut height
  M2: [2.4, 3.8, 2, 4.4, 4, 1.6], 'M2.5': [2.9, 4.5, 2.5, 5.5, 5, 2], M3: [3.4, 5.5, 3, 6.5, 5.5, 2.4], M4: [4.5, 7, 4, 8.6, 7, 3.2],
  M5: [5.5, 8.5, 5, 10.6, 8, 4.7], M6: [6.6, 10, 6, 12.6, 10, 5.2], M8: [9, 13, 8, 16.6, 13, 6.8],
};

// the hole a brass heat-set insert is melted into (typical sizes; check the maker's sheet for yours)
const INSERTS = { M2: 3.2, 'M2.5': 4, M3: 4, M4: 5.6, M5: 6.4, M6: 8, M8: 9.7 };

const LOFT_SHAPES = ['circle', 'square', 'triangle', 'hexagon', 'octagon', 'star'];
/** How far the edge of an outline is from its middle in the direction `ang` (size 1 = across its corners). */
function loftRadius(shape, ang) {
  if (shape === 'circle') return 1;
  const star = shape === 'star';
  const n = star ? 10 : { square: 4, triangle: 3, hexagon: 6, octagon: 8 }[shape] || 4;
  const start = shape === 'square' ? Math.PI / 4 : shape === 'triangle' || star ? Math.PI / 2 : 0;
  const step = (2 * Math.PI) / n;
  let t = (ang - start) % (2 * Math.PI);
  if (t < 0) t += 2 * Math.PI;
  const i = Math.min(n - 1, Math.floor(t / step + 1e-9));
  const ra = star && i % 2 ? 0.5 : 1, rb = star && (i + 1) % 2 ? 0.5 : 1;
  const a0 = i * step, a1 = a0 + step;
  // where the ray meets the side from corner i to corner i + 1
  const ax = ra * Math.cos(a0), ay = ra * Math.sin(a0), bx = rb * Math.cos(a1), by = rb * Math.sin(a1);
  const dx = Math.cos(t), dy = Math.sin(t);
  const den = dx * (by - ay) - dy * (bx - ax);
  return Math.abs(den) < 1e-12 ? ra : (ax * (by - ay) - ay * (bx - ax)) / den;
}

/** A closed solid that blends from one outline at the bottom to another at the top. */
function loftGeometry(p, inset = 0, z0 = 0, z1 = p.height) {
  const N = 120, K = Math.max(2, Math.min(96, Math.round(p.height / 1.5) + 8));
  const twist = ((p.twist || 0) * Math.PI) / 180, bulge = (p.bulge || 0) / 100;
  const ring = (lvl) => {
    const t = lvl / K, z = z0 + (z1 - z0) * t, tz = p.height > 0 ? z / p.height : 0;
    const s = tz * tz * (3 - 2 * tz); // ease from the bottom outline into the top one
    const rad = [], pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 2 * Math.PI;
      rad.push(((1 - s) * (p.bottom / 2) * loftRadius(p.from, a) + s * (p.top / 2) * loftRadius(p.to, a)) * (1 + bulge * Math.sin(Math.PI * tz)));
    }
    const at = (i) => { const j = (i + N) % N, a = (j / N) * 2 * Math.PI; return [rad[j] * Math.cos(a), rad[j] * Math.sin(a)]; };
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 2 * Math.PI, b = a + twist * tz;
      let rr = rad[i];
      if (inset > 0) {
        // the wall is measured square to the side, so a slanting side is stepped in further along the
        // line from the middle (at a corner, the more slanted of its two sides decides)
        let square = 1;
        for (const j of [i - 1, i]) {
          const q0 = at(j), q1 = at(j + 1), ex = q1[0] - q0[0], ey = q1[1] - q0[1], len = Math.hypot(ex, ey);
          if (len > 1e-9) square = Math.min(square, (ey * Math.cos(a) - ex * Math.sin(a)) / len);
        }
        rr -= inset / Math.max(0.25, square);
      }
      rr = Math.max(0.05, rr);
      pts.push([rr * Math.cos(b), rr * Math.sin(b), z]);
    }
    return pts;
  };
  const tri = [];
  let prev = ring(0);
  const cap = (pts, z, up) => { for (let i = 0; i < N; i++) { const a = pts[i], b = pts[(i + 1) % N]; if (up) tri.push(0, 0, z, ...a, ...b); else tri.push(0, 0, z, ...b, ...a); } };
  cap(prev, z0, false);
  for (let l = 1; l <= K; l++) {
    const cur = ring(l);
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      tri.push(...prev[i], ...prev[j], ...cur[j], ...prev[i], ...cur[j], ...cur[i]);
    }
    prev = cur;
  }
  cap(prev, z1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tri), 3));
  return g;
}

const MORE_KINDS = {
  loft: {
    name: 'Loft / Vase',
    params: [S('from', 'Bottom outline', LOFT_SHAPES, 'square'), R('bottom', 'Bottom size (mm)', 2, 300, 0.5, 30), S('to', 'Top outline', LOFT_SHAPES, 'circle'), R('top', 'Top size (mm)', 2, 300, 0.5, 40),
      R('height', 'Height (mm)', 2, 400, 0.5, 60), R('twist', 'Twist (degrees)', -360, 360, 1, 0), R('bulge', 'Belly (%)', -60, 150, 1, 0), R('wall', 'Wall (mm, 0 = solid)', 0, 20, 0.1, 0)],
    build: (p) => {
      const outer = loftGeometry(p);
      const wall = Math.min(p.wall, Math.min(p.bottom, p.top) / 2 - 0.3, p.height - 0.4);
      if (!(wall > 0.05)) return outer;
      // hollow: the same form made smaller, taken out from the floor to above the rim
      const g = withSolid(outer, (api, s, keep) => { const inner = toSolid(loftGeometry(p, wall, wall, p.height + 1)); if (!inner) return null; keep(inner); return s.subtract(inner); });
      return g || outer;
    },
  },
  boxshell: {
    name: 'Box Shell',
    // sized: built at its real size, so the wall and corners stay in millimetres when it is resized
    sized: true,
    params: [R('wall', 'Wall Thickness', 0.4, 50, 0.1, 2), R('radius', 'Corner Radius', 0, 50, 0.1, 0), R('floor', 'Bottom Thickness', 0, 50, 0.1, 0)],
    build: (p, s = [1, 1, 1]) => {
      const w = 20 * s[0], d = 20 * s[1], h = 20 * s[2];
      return make((api, k) => {
        const t = Math.max(0.1, Math.min(Number(p.wall) || 0, Math.min(w, d) / 2 - 0.05));
        const r = Math.max(0, Math.min(Number(p.radius) || 0, Math.min(w, d) / 2 - 0.01));
        const f = Math.max(0, Math.min(Number(p.floor) || 0, h - 0.05));
        const outer = k(api.Manifold.extrude(roundedRect(api, k, w, d, r), h));
        // open at both ends without a bottom; with one, the hole stops at its top face
        const z0 = f > 0.001 ? f : -1;
        const hole = k(k(api.Manifold.extrude(roundedRect(api, k, w - 2 * t, d - 2 * t, r - t), h + 1 - z0)).translate(0, 0, z0));
        return outer.subtract(hole);
      }, [w, d, h]);
    },
  },
  spurgear: {
    name: 'Spur Gear',
    params: [R('module', 'Module (tooth size, mm)', 0.5, 6, 0.05, 1.5), R('teeth', 'Teeth', 6, 150, 1, 20), R('thickness', 'Thickness (mm)', 1, 80, 0.5, 6), R('bore', 'Bore (mm)', 0, 60, 0.1, 5),
      R('pressure', 'Pressure angle (°)', 14.5, 25, 0.5, 20), R('helix', 'Helix angle (°)', -45, 45, 1, 0), R('backlash', 'Backlash (mm)', 0, 0.6, 0.01, 0.1)],
    build: (p) => make((api, k) => {
      const z = Math.round(p.teeth), r = (p.module * z) / 2;
      const pts = involuteGearPoints(p.module, z, p.pressure, p.backlash);
      // a helical gear is the same outline turned as it rises
      const twist = p.helix ? ((p.thickness * Math.tan((p.helix * Math.PI) / 180)) / r) * (180 / Math.PI) : 0;
      const body = k(api.Manifold.extrude([pts], p.thickness, twist ? Math.max(2, Math.ceil(Math.abs(twist) / 2)) : 0, twist));
      const bore = Math.min(p.bore, 2 * (r - 1.25 * p.module) - 2);
      if (!(bore > 0.2)) return body;
      return k(body.subtract(k(k(api.Manifold.cylinder(p.thickness + 2, bore / 2, bore / 2, 48)).translate(0, 0, -1))));
    }),
  },
  gearrack: {
    name: 'Gear Rack',
    params: [R('module', 'Module (tooth size, mm)', 0.5, 6, 0.05, 1.5), R('teeth', 'Teeth', 2, 80, 1, 10), R('thickness', 'Thickness (mm)', 1, 80, 0.5, 6), R('base', 'Base height (mm)', 1, 40, 0.5, 4), R('pressure', 'Pressure angle (°)', 14.5, 25, 0.5, 20)],
    build: (p) => make((api, k) => k(api.Manifold.extrude([rackPoints(p.module, Math.round(p.teeth), p.pressure, p.base)], p.thickness)), [40, 8, 6]),
  },
  gridbin: {
    name: 'Grid Bin',
    params: [R('nx', 'Width (42 mm units)', 1, 6, 1, 1), R('ny', 'Depth (42 mm units)', 1, 6, 1, 1), R('hu', 'Height (7 mm units)', 2, 15, 1, 3), R('wall', 'Wall (mm)', 0.8, 3, 0.05, 1.2),
      S('lip', 'Stacking lip', ['yes', 'no'], 'yes'), S('magnets', 'Magnet holes', ['none', '6 x 2 mm'], 'none')],
    build: (p) => make((api, k) => {
      const nx = Math.round(p.nx), ny = Math.round(p.ny), H = Math.round(p.hu) * GRID_Z, w = p.wall;
      const W = nx * GRID - 0.5, D = ny * GRID - 0.5, R0 = 3.75, lip = p.lip !== 'no';
      // every cell stands on a stepped foot that drops into the base plate
      const foot = stack(api, k, [[0, 35.6, 35.6, 0.8], [0.8, 37.2, 37.2, 1.6], [2.6, 37.2, 37.2, 1.6], [4.75, 41.5, 41.5, R0]]);
      const feet = cells(nx, ny).map(([x, y]) => k(foot.translate(x, y, 0)));
      const top = lip ? H + 4.4 : H;
      const body = k(k(api.Manifold.extrude(roundedRect(api, k, W, D, R0), top - 4.7)).translate(0, 0, 4.7));
      // the inside: straight walls, then (with a lip) the stepped seat the next bin's feet sit in
      const lvl = (z, inset) => [z, W - 2 * inset, D - 2 * inset, Math.max(0.2, R0 - inset)];
      const levels = [lvl(GRID_Z, w)];
      if (lip) {
        const under = Math.max(GRID_Z + 0.2, H - Math.max(0, 2.6 - w)); // a 45 degree slope holds the lip up
        levels.push(lvl(under, w), lvl(H, Math.max(w, 2.6)), lvl(H + 0.7, 1.9), lvl(H + 2.5, 1.9), lvl(H + 4.15, 0.25), lvl(H + 5, 0.25));
      } else levels.push(lvl(H + 1, w));
      let out = k(k(api.Manifold.union([body, ...feet])).subtract(stack(api, k, levels)));
      if (p.magnets !== 'none') {
        const holes = [];
        for (const [x, y] of cells(nx, ny)) for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) holes.push(k(k(api.Manifold.cylinder(2.4 + 1, 3.25, 3.25, 32)).translate(x + sx * 13, y + sy * 13, -1)));
        out = k(out.subtract(k(api.Manifold.union(holes))));
      }
      return out;
    }, [41.5, 41.5, 21]),
  },
  gridbase: {
    name: 'Grid Base Plate',
    params: [R('nx', 'Width (42 mm units)', 1, 8, 1, 2), R('ny', 'Depth (42 mm units)', 1, 8, 1, 2)],
    build: (p) => make((api, k) => {
      const nx = Math.round(p.nx), ny = Math.round(p.ny), T = 4.65;
      const plateBody = k(api.Manifold.extrude(roundedRect(api, k, nx * GRID, ny * GRID, 4), T));
      const lvl = (z, inset) => [z, GRID - 2 * inset, GRID - 2 * inset, Math.max(0.2, 4 - inset)];
      const pocket = stack(api, k, [lvl(-1, 2.85), lvl(0, 2.85), lvl(0.7, 2.15), lvl(2.5, 2.15), lvl(T, 0.1), lvl(T + 1, 0.1)]);
      return k(plateBody.subtract(k(api.Manifold.union(cells(nx, ny).map(([x, y]) => k(pocket.translate(x, y, 0)))))));
    }, [84, 84, 4.65]),
  },
  knob: {
    name: 'Knob',
    params: [R('diameter', 'Diameter (mm)', 8, 100, 0.5, 30), R('height', 'Height (mm)', 4, 60, 0.5, 14), R('flutes', 'Grip flutes', 0, 36, 1, 8), R('shaft', 'Shaft hole (mm)', 0, 20, 0.05, 6),
      S('shaftType', 'Shaft', ['D shaft', 'round', 'hex'], 'D shaft'), R('depth', 'Hole depth (mm)', 2, 60, 0.5, 10), FIT(R('clearance', 'Clearance (mm)', 0, 0.6, 0.05, 0.15))],
    build: (p) => make((api, k) => {
      const Rk = p.diameter / 2, H = p.height, ch = Math.min(1.5, H / 4, Rk / 4);
      const disc = (r, z) => k(k(api.Manifold.cylinder(0.01, r, r, 96)).translate(0, 0, z <= 0 ? 0 : z >= H ? H - 0.01 : z - 0.005));
      let body = k(api.Manifold.union([
        k(api.Manifold.hull([disc(Rk - ch * 0.5, 0), disc(Rk, ch * 0.5)])),
        k(api.Manifold.hull([disc(Rk, ch * 0.5), disc(Rk, H - ch)])),
        k(api.Manifold.hull([disc(Rk, H - ch), disc(Rk - ch, H)])),
      ]));
      const n = Math.round(p.flutes);
      if (n > 0) {
        // scallops around the rim, starting above a plain skirt so the knob sits flat
        const fr = Math.min((Math.PI * Rk) / n * 0.55, Rk * 0.45), skirt = Math.min(2, H / 5);
        const cuts = [];
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; cuts.push(k(k(api.Manifold.cylinder(H, fr, fr, 32)).translate((Rk + fr * 0.55) * Math.cos(a), (Rk + fr * 0.55) * Math.sin(a), skirt))); }
        body = k(body.subtract(k(api.Manifold.union(cuts))));
      }
      const d = Math.min(p.shaft, p.diameter - 4) + 2 * p.clearance, depth = Math.min(p.depth, H - 1);
      if (!(p.shaft > 0.2) || !(depth > 0.2)) return body;
      let hole;
      if (p.shaftType === 'hex') hole = k(api.Manifold.extrude([hexPoints(d)], depth + 1));
      else {
        hole = k(api.Manifold.cylinder(depth + 1, d / 2, d / 2, 48));
        // a D shaft has a flat a quarter of the way in
        if (p.shaftType === 'D shaft') hole = k(hole.subtract(k(k(api.Manifold.cube([d, d, depth + 3])).translate(d * 0.25, -d / 2, -1))));
      }
      return k(body.subtract(k(hole.translate(0, 0, -1))));
    }, [30, 30, 14]),
  },
  screwhole: {
    name: 'Screw Hole',
    params: [S('size', 'Screw', Object.keys(SCREWS), 'M3'), S('head', 'Top', ['countersunk', 'counterbore', 'nut trap', 'heat-set insert', 'screw bites in', 'plain'], 'countersunk'), R('length', 'Length (mm)', 2, 120, 0.5, 12), FIT(R('extra', 'Extra clearance (mm)', 0, 1, 0.05, 0))],
    build: (p) => make((api, k) => {
      const [clear, capD, capH, sunkD, nutAF, nutH] = SCREWS[p.size] || SCREWS.M3;
      const L = p.length, nominal = parseFloat(String(p.size).slice(1)) || 3;
      // a screw that cuts its own thread in the plastic needs a hole a little under its size
      const d = p.head === 'screw bites in' ? nominal * 0.85 + p.extra : clear + p.extra;
      const shank = k(api.Manifold.cylinder(L, d / 2, d / 2, 40));
      let top = null;
      if (p.head === 'heat-set insert') { const dd = (INSERTS[p.size] || nominal * 1.33) + p.extra, h = Math.min(L, nominal * 1.5 + 1); top = k(k(api.Manifold.cylinder(h, dd / 2, dd / 2, 48)).translate(0, 0, L - h)); }
      if (p.head === 'countersunk') { const h = Math.min(L, (sunkD - d) / 2); top = k(k(api.Manifold.cylinder(h, d / 2, (d + 2 * h) / 2, 48)).translate(0, 0, L - h)); }
      else if (p.head === 'counterbore') { const h = Math.min(L, capH + 0.3), dd = capD + 0.6 + p.extra; top = k(k(api.Manifold.cylinder(h, dd / 2, dd / 2, 48)).translate(0, 0, L - h)); }
      else if (p.head === 'nut trap') { const h = Math.min(L, nutH + 0.3); top = k(k(api.Manifold.extrude([hexPoints(nutAF + 0.3 + p.extra)], h)).translate(0, 0, L - h)); }
      return top ? k(shank.add(top)) : shank;
    }, [4, 4, 12]),
  },
  bracket: {
    name: 'Corner Bracket',
    params: [R('width', 'Width (mm)', 8, 150, 1, 24), R('legA', 'Bottom leg (mm)', 10, 200, 1, 40), R('legB', 'Upright leg (mm)', 10, 200, 1, 40), R('thickness', 'Thickness (mm)', 1.6, 12, 0.2, 4),
      R('hole', 'Hole diameter (mm)', 0, 12, 0.1, 4.5), R('holes', 'Holes on each leg', 1, 5, 1, 2), S('gusset', 'Side ribs', ['yes', 'no'], 'yes')],
    build: (p) => make((api, k) => {
      const W = p.width, A = p.legA, B = p.legB, t = Math.min(p.thickness, A / 2, B / 2);
      // drawn as the side view in X-Y, then stood up: X stays, the drawing's Y becomes height
      const stand = (pts, wide, y0) => k(k(k(api.Manifold.extrude([pts], wide)).rotate(90, 0, 0)).translate(0, y0 + wide, 0));
      let out = stand([[0, 0], [A, 0], [A, t], [t, t], [t, B], [0, B]], W, 0);
      if (p.gusset !== 'no' && W >= 4 * t) {
        const rib = [[t - 0.01, t - 0.01], [t + (A - t) * 0.7, t - 0.01], [t - 0.01, t + (B - t) * 0.7]];
        out = k(k(out.add(stand(rib, t, 0))).add(stand(rib, t, W - t)));
      }
      const n = Math.round(p.holes), d = p.hole;
      if (d > 0.2 && W > d + 2) {
        const cuts = [];
        for (let i = 0; i < n; i++) {
          const f = (i + 0.5) / n;
          cuts.push(k(k(api.Manifold.cylinder(t + 2, d / 2, d / 2, 32)).translate(t + (A - t) * f, W / 2, -1)));
          cuts.push(k(k(k(api.Manifold.cylinder(t + 2, d / 2, d / 2, 32)).rotate(0, 90, 0)).translate(-1, W / 2, t + (B - t) * f)));
        }
        out = k(out.subtract(k(api.Manifold.union(cuts))));
      }
      return out;
    }, [40, 24, 40]),
  },
  ventpanel: {
    name: 'Honeycomb Panel',
    params: [R('width', 'Width (mm)', 10, 300, 1, 80), R('depth', 'Depth (mm)', 10, 300, 1, 60), R('thickness', 'Thickness (mm)', 0.6, 20, 0.2, 2), R('cell', 'Cell size (mm)', 2, 40, 0.5, 8), R('wall', 'Wall between cells (mm)', 0.6, 10, 0.1, 1.2), R('border', 'Border (mm)', 0, 40, 0.5, 4)],
    build: (p) => make((api, k) => {
      const W = p.width, D = p.depth, pitch = p.cell + p.wall, row = pitch * Math.sin(Math.PI / 3);
      const hex = hexPoints(p.cell).map(([x, y]) => [y, x]).reverse(); // points up, so the rows nest (reversed to stay anticlockwise)
      const iw = W - 2 * p.border, id = D - 2 * p.border;
      const outer = k(api.CrossSection.square([W, D], true));
      if (!(iw > p.cell / 2 && id > p.cell / 2)) return k(api.Manifold.extrude(outer, p.thickness));
      const holes = [];
      const rows = Math.ceil(id / row / 2) + 1, cols = Math.ceil(iw / pitch / 2) + 1;
      if ((2 * rows + 1) * (2 * cols + 1) > 6000) return k(api.Manifold.extrude(outer, p.thickness));
      for (let j = -rows; j <= rows; j++) for (let i = -cols; i <= cols; i++) {
        const cx = i * pitch + (j & 1 ? pitch / 2 : 0), cy = j * row;
        holes.push(hex.map(([x, y]) => [x + cx, y + cy]));
      }
      const field = k(k(new api.CrossSection(holes, 'Positive')).intersect(k(api.CrossSection.square([iw, id], true))));
      return k(api.Manifold.extrude(k(outer.subtract(field)), p.thickness));
    }, [80, 60, 2]),
  },
};

// ------------------------------------------------------------------ more hardware
const BELTS = {
  // pitch, how far the belt's pitch line sits outside the pulley, groove radius, groove depth
  'GT2 (2 mm)': [2, 0.254, 0.6, 0.75],
  'GT3 (3 mm)': [3, 0.381, 0.92, 1.14],
};
const SELF_TAP = { 'M2.5': [2.1, 2.9, 5], M3: [2.5, 3.4, 6], M4: [3.3, 4.5, 8] }; // pilot hole, clearance hole, post diameter

/**
 * A pipe, or a solid rod, that runs straight, turns through an angle and runs straight again. It lies
 * flat: the bend is in the X-Y plane. The bend radius is measured to the middle of the pipe.
 */
function bentPipe(p) {
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const ro = Math.max(0.5, num(p.diameter, 20) / 2);
  const wall = num(p.wall, 2);
  // no wall, or one that would close the hole, makes a solid rod
  const ri = wall > 0.01 && ro - wall > 0.05 ? ro - wall : 0;
  // the inside of the bend cannot be tighter than the pipe itself
  const Rb = Math.max(num(p.radius, 25), ro + 0.05);
  const ang = (Math.min(180, Math.max(0, num(p.angle, 90))) * Math.PI) / 180;
  const sides = Math.round(Math.min(128, Math.max(8, num(p.sides, 48))));
  let start = Math.max(0, num(p.start, 20)), end = Math.max(0, num(p.end, 20));
  if (ang < 1e-6 && start + end < 0.01) end = 2 * ro; // nothing but a point: a short straight piece instead
  // stations along the middle line: [x, y, outward x, outward y], outward pointing away from the bend's centre
  const st = [];
  if (start > 0.001) st.push([Rb, -start, 1, 0]);
  const steps = ang > 1e-6 ? Math.max(1, Math.ceil((ang / (2 * Math.PI)) * sides)) : 0;
  for (let i = 0; i <= steps; i++) { const a = steps ? (ang * i) / steps : 0, c = Math.cos(a), s = Math.sin(a); st.push([Rb * c, Rb * s, c, s]); }
  if (end > 0.001) { const c = Math.cos(ang), s = Math.sin(ang); st.push([Rb * c - s * end, Rb * s + c * end, c, s]); }
  const ring = ([x, y, nx, ny], r) => { const out = []; for (let j = 0; j < sides; j++) { const a = (j / sides) * 2 * Math.PI, c = r * Math.cos(a); out.push([x + nx * c, y + ny * c, r * Math.sin(a)]); } return out; };
  const outer = st.map((s) => ring(s, ro)), inner = ri ? st.map((s) => ring(s, ri)) : null;
  const tri = [];
  const last = st.length - 1;
  for (let i = 0; i < last; i++) {
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      tri.push(...outer[i][j], ...outer[i + 1][j], ...outer[i + 1][k], ...outer[i][j], ...outer[i + 1][k], ...outer[i][k]);
      if (inner) tri.push(...inner[i][j], ...inner[i + 1][k], ...inner[i + 1][j], ...inner[i][j], ...inner[i][k], ...inner[i + 1][k]);
    }
  }
  for (let j = 0; j < sides; j++) {
    const k = (j + 1) % sides;
    if (inner) {
      // the ends are flat rings
      tri.push(...outer[0][j], ...outer[0][k], ...inner[0][k], ...outer[0][j], ...inner[0][k], ...inner[0][j]);
      tri.push(...outer[last][j], ...inner[last][k], ...outer[last][k], ...outer[last][j], ...inner[last][j], ...inner[last][k]);
    } else {
      tri.push(st[0][0], st[0][1], 0, ...outer[0][j], ...outer[0][k]);
      tri.push(st[last][0], st[last][1], 0, ...outer[last][k], ...outer[last][j]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tri), 3));
  return g;
}

const EXTRA_KINDS = {
  bentpipe: {
    name: 'Bent Pipe',
    params: [R('diameter', 'Outside diameter (mm)', 2, 200, 0.5, 20), R('wall', 'Wall (mm, 0 = solid)', 0, 50, 0.1, 2), R('radius', 'Bend radius (mm)', 1, 300, 0.5, 25), R('angle', 'Bend angle (°)', 0, 180, 1, 90),
      R('start', 'Straight start (mm)', 0, 500, 0.5, 20), R('end', 'Straight end (mm)', 0, 500, 0.5, 20), R('sides', 'Smoothness', 8, 128, 1, 48)],
    build: (p) => bentPipe(p),
  },
  pulley: {
    name: 'Timing Pulley',
    params: [S('belt', 'Belt', Object.keys(BELTS), 'GT2 (2 mm)'), R('teeth', 'Teeth', 10, 120, 1, 20), R('width', 'Belt width (mm)', 3, 30, 0.5, 6), R('bore', 'Bore (mm)', 0, 30, 0.1, 5), S('flanges', 'Flanges', ['both', 'bottom', 'none'], 'both'), FIT(R('clearance', 'Groove clearance (mm)', 0, 0.4, 0.01, 0.08))],
    build: (p) => make((api, k) => {
      const [pitch, pld, gr, gd] = BELTS[p.belt] || BELTS['GT2 (2 mm)'];
      const n = Math.round(p.teeth), od = (n * pitch) / Math.PI - 2 * pld, ro = od / 2, r = gr + p.clearance;
      const grooves = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, c = ro - gd + r; grooves.push(k(k(api.CrossSection.circle(r, 20)).translate(c * Math.cos(a), c * Math.sin(a)))); }
      const rim = k(k(api.CrossSection.circle(ro, Math.max(96, n * 6))).subtract(k(api.CrossSection.compose(grooves))));
      const fl = 1, hasBottom = p.flanges !== 'none', hasTop = p.flanges === 'both';
      const parts = [k(k(api.Manifold.extrude(rim, p.width + 1)).translate(0, 0, hasBottom ? fl : 0))];
      if (hasBottom) parts.push(k(api.Manifold.cylinder(fl + 0.01, ro + 1.5, ro + 1.5, 96)));
      if (hasTop) parts.push(k(k(api.Manifold.cylinder(fl, ro + 1.5, ro + 1.5, 96)).translate(0, 0, fl + p.width + 1 - 0.01)));
      const body = parts.length === 1 ? parts[0] : k(api.Manifold.union(parts));
      const bore = Math.min(p.bore, od - 2 * gd - 2);
      if (!(bore > 0.2)) return body;
      return k(body.subtract(k(k(api.Manifold.cylinder(p.width + 10, bore / 2, bore / 2, 48)).translate(0, 0, -1))));
    }, [12, 12, 9]),
  },
  coilspring: {
    name: 'Coil Spring',
    params: [R('outer', 'Outside diameter (mm)', 4, 100, 0.5, 16), R('wire', 'Wire thickness (mm)', 0.8, 10, 0.1, 2), R('length', 'Length (mm)', 5, 200, 1, 30), R('coils', 'Coils', 1, 40, 0.5, 6), S('ends', 'Ends', ['flat rings', 'open'], 'flat rings')],
    build: (p) => make((api, k) => {
      const wire = Math.min(p.wire, p.outer / 2 - 0.5), mid = p.outer / 2 - wire / 2;
      const coils = Math.max(0.5, p.coils), rings = p.ends !== 'open';
      const span = rings ? Math.max(1, p.length - 2 * wire) : p.length;
      // the wire's section, off centre, turning as it rises
      const section = k(k(api.CrossSection.circle(wire / 2, 20)).translate(mid, 0));
      const coil = k(k(api.Manifold.extrude(section, span, Math.max(8, Math.ceil(coils * 30)), 360 * coils)).translate(0, 0, rings ? wire : 0));
      if (!rings) return coil;
      // a flat ring at each end, so the spring stands up and has something to push against
      const ring = k(api.Manifold.extrude(k(k(api.CrossSection.circle(p.outer / 2, 72)).subtract(k(api.CrossSection.circle(p.outer / 2 - wire, 72)))), wire + 0.05));
      return k(api.Manifold.union([coil, ring, k(ring.translate(0, 0, p.length - wire - 0.05))]));
    }, [16, 16, 30]),
  },
  enclosure: {
    name: 'Project Box',
    params: [R('width', 'Width (mm)', 20, 250, 1, 80), R('depth', 'Depth (mm)', 20, 250, 1, 50), R('height', 'Height (mm)', 8, 150, 1, 25), R('wall', 'Wall (mm)', 1.2, 5, 0.1, 2), R('radius', 'Corner radius (mm)', 0, 20, 0.5, 3),
      S('screw', 'Lid screws', Object.keys(SELF_TAP), 'M3'), FIT(R('clearance', 'Lid clearance (mm)', 0, 0.8, 0.05, 0.2)), S('part', 'Part', ['both', 'box', 'lid'], 'both')],
    build: (p) => make((api, k) => {
      const W = p.width, D = p.depth, H = p.height, w = Math.min(p.wall, Math.min(W, D) / 6), c = p.clearance;
      const [pilot, clear, postD] = SELF_TAP[p.screw] || SELF_TAP.M3;
      const outer = roundedRect(api, k, W, D, p.radius), inner = roundedRect(api, k, W - 2 * w, D - 2 * w, Math.max(0, p.radius - w));
      // a post in every corner, set into the walls, takes a self-tapping screw
      const px = W / 2 - w - postD / 2 + 0.6, py = D / 2 - w - postD / 2 + 0.6;
      const corners = [[px, py], [px, -py], [-px, py], [-px, -py]];
      const at = (solid, [x, y], z = 0) => k(solid.translate(x, y, z));
      const shell = k(k(api.Manifold.extrude(outer, H)).subtract(k(k(api.Manifold.extrude(inner, H)).translate(0, 0, w))));
      const post = k(api.Manifold.cylinder(H - w, postD / 2, postD / 2, 32));
      const hole = k(api.Manifold.cylinder(Math.min(H - w - 1, 14) + 1, pilot / 2, pilot / 2, 24));
      let box = k(api.Manifold.union([shell, ...corners.map((q) => at(post, q, w - 0.01))]));
      box = k(k(box.intersect(k(api.Manifold.extrude(outer, H)))).subtract(k(api.Manifold.union(corners.map((q) => at(hole, q, H - Math.min(H - w - 1, 14)))))));
      // the lid: a plate with a rim that drops inside the walls, cut away around the posts
      const lipH = Math.min(3, H / 3);
      const rimOuter = roundedRect(api, k, W - 2 * w - 2 * c, D - 2 * w - 2 * c, Math.max(0, p.radius - w - c));
      const rimInner = roundedRect(api, k, W - 4 * w - 2 * c, D - 4 * w - 2 * c, Math.max(0, p.radius - 2 * w - c));
      let rim = k(k(api.Manifold.extrude(k(rimOuter.subtract(rimInner)), lipH)).translate(0, 0, w - 0.01));
      rim = k(rim.subtract(k(api.Manifold.union(corners.map((q) => at(k(api.Manifold.cylinder(lipH + 2, postD / 2 + c + 0.3, postD / 2 + c + 0.3, 32)), q, w - 1))))));
      const through = k(api.Manifold.cylinder(w + 2, clear / 2, clear / 2, 24));
      // the screw heads sit in shallow countersinks on the outside (the lid is printed outside face down)
      const sink = k(api.Manifold.cylinder(Math.min(w * 0.6, 1.4), clear / 2 + Math.min(w * 0.6, 1.4), clear / 2, 24));
      const lid = k(k(k(api.Manifold.extrude(outer, w)).add(rim)).subtract(k(api.Manifold.union(corners.flatMap((q) => [at(through, q, -1), at(sink, q, 0)])))));
      if (p.part === 'box') return box;
      if (p.part === 'lid') return lid;
      return k(api.Manifold.compose([box, k(lid.translate(W + 8, 0, 0))]));
    }, [80, 50, 25]),
  },
  wallhook: {
    name: 'Wall Hook',
    params: [R('width', 'Width (mm)', 6, 80, 1, 18), R('height', 'Plate height (mm)', 20, 200, 1, 55), R('reach', 'Hook opening (mm)', 4, 80, 1, 16), R('thickness', 'Thickness (mm)', 2, 12, 0.2, 4), R('tip', 'Tip height (mm)', 0, 60, 1, 10), R('hole', 'Screw hole (mm)', 0, 8, 0.1, 4), R('holes', 'Screw holes', 1, 3, 1, 2)],
    build: (p) => make((api, k) => {
      const t = p.thickness, r = p.reach / 2, cx = t + r, cy = t + r, H = Math.max(p.height, cy + 6);
      // drawn from the side: x is out from the wall, y is up
      const cs = api.CrossSection;
      const ringHalf = k(k(k(k(cs.circle(r + t, 64)).subtract(k(cs.circle(r, 64)))).translate(cx, cy)).intersect(k(k(cs.square([2 * (r + t) + 2, r + t + 1], false)).translate(-1, -1))));
      const plate = k(k(cs.square([t, H - cy], false)).translate(0, cy));
      const shapes = [ringHalf, plate];
      if (p.tip > 0.05) shapes.push(k(k(cs.square([t, p.tip], false)).translate(t + 2 * r, cy)), k(k(cs.circle(t / 2, 24)).translate(t + 2 * r + t / 2, cy + p.tip)));
      const side = k(cs.union(shapes));
      let out = k(k(k(api.Manifold.extrude(side, p.width)).rotate(90, 0, 0)).translate(0, p.width, 0));
      const n = Math.round(p.holes), d = Math.min(p.hole, p.width - 2);
      if (d > 0.2) {
        const lo = cy + r + d, hi = H - d - 1, cuts = [];
        for (let i = 0; i < n; i++) {
          const z = n === 1 ? (lo + hi) / 2 : lo + ((hi - lo) * i) / (n - 1);
          if (!(z > cy + r && z < H - d / 2)) continue;
          // countersunk from the front, so a screw head sits flush
          cuts.push(k(k(k(api.Manifold.cylinder(t + 2, d / 2, d / 2, 28)).rotate(0, 90, 0)).translate(-1, p.width / 2, z)));
          cuts.push(k(k(k(api.Manifold.cylinder(Math.min(t * 0.5, d / 2), d / 2, d / 2 + Math.min(t * 0.5, d / 2), 28)).rotate(0, 90, 0)).translate(t - Math.min(t * 0.5, d / 2) + 0.01, p.width / 2, z)));
        }
        if (cuts.length) out = k(out.subtract(k(api.Manifold.union(cuts))));
      }
      return out;
    }, [24, 18, 55]),
  },
  cableclip: {
    name: 'Cable Clip',
    params: [R('cable', 'Cable diameter (mm)', 2, 40, 0.5, 6), R('wall', 'Wall (mm)', 1, 5, 0.1, 1.6), R('width', 'Width (mm)', 4, 40, 0.5, 10), R('gap', 'Opening (% of the cable)', 30, 95, 5, 70), R('tab', 'Screw tab length (mm)', 0, 40, 1, 10), R('hole', 'Screw hole (mm)', 0, 6, 0.1, 3.4)],
    build: (p) => make((api, k) => {
      const cs = api.CrossSection, r = p.cable / 2, w = p.wall, R1 = r + w;
      // drawn from the end of the cable: the ring sits on a flat foot, open at the top to push the cable in
      const ring = k(k(cs.circle(R1, 64)).subtract(k(cs.circle(r, 64))));
      const slot = k(k(cs.square([p.cable * (p.gap / 100), R1 + 1], false)).translate((-p.cable * (p.gap / 100)) / 2, 0));
      const foot = k(k(cs.square([2 * R1 + p.tab, w], false)).translate(-R1, -R1));
      // fill the hollow between the round ring and the flat foot
      const fill = k(k(k(cs.square([2 * R1 * 0.8, R1], false)).translate(-R1 * 0.8, -R1)).subtract(k(cs.circle(r + 0.01, 64))));
      const side = k(k(cs.union([k(ring.subtract(slot)), foot, fill])).subtract(k(k(cs.square([p.cable * (p.gap / 100), R1 + 1], false)).translate((-p.cable * (p.gap / 100)) / 2, r * 0.5))));
      let out = k(k(k(api.Manifold.extrude(side, p.width)).rotate(90, 0, 0)).translate(0, p.width, R1));
      const d = Math.min(p.hole, p.width - 2);
      if (p.tab >= d + 2 && d > 0.2) out = k(out.subtract(k(k(api.Manifold.cylinder(w + 2, d / 2, d / 2, 28)).translate(R1 + p.tab / 2, p.width / 2, -1))));
      return out;
    }, [20, 10, 10]),
  },
};

export const GENERATOR_KINDS = {
  bolt: {
    name: 'Bolt',
    params: [R('diameter', 'Diameter (mm)', 3, 30, 0.5, 8), R('pitch', 'Thread pitch (mm)', 0.8, 5, 0.05, 1.5), R('length', 'Thread length (mm)', 4, 120, 1, 20), S('head', 'Head', ['hex', 'round', 'none'], 'hex')],
    build: (p) => make((api, k) => {
      const d = p.diameter, len = p.length;
      const rod = threadSolid(api, k, d, p.pitch, len);
      if (p.head === 'none') return rod;
      const hh = Math.max(2, d * 0.65);
      const head = p.head === 'round' ? k(api.Manifold.cylinder(hh, d * 0.85, d * 0.85, 48)) : k(api.Manifold.extrude([hexPoints(d * 1.6)], hh));
      return k(head.add(k(rod.translate(0, 0, hh - 0.01))));
    }),
  },
  nut: {
    name: 'Nut',
    params: [R('diameter', 'Thread diameter (mm)', 3, 30, 0.5, 8), R('pitch', 'Thread pitch (mm)', 0.8, 5, 0.05, 1.5), R('height', 'Height (mm)', 2, 30, 0.5, 6.5), FIT(R('clearance', 'Clearance (mm)', 0, 0.8, 0.05, 0.3))],
    build: (p) => make((api, k) => {
      const body = k(api.Manifold.extrude([hexPoints(p.diameter * 1.7)], p.height));
      const cutter = k(threadSolid(api, k, p.diameter + 2 * p.clearance, p.pitch, p.height + 2).translate(0, 0, -1));
      return k(body.subtract(cutter));
    }),
  },
  standoff: {
    name: 'Standoff',
    params: [S('style', 'Style', ['hex', 'round'], 'hex'), R('outer', 'Outer size (mm)', 3, 40, 0.5, 8), R('hole', 'Hole diameter (mm)', 0, 30, 0.1, 3.2), R('height', 'Height (mm)', 1, 100, 0.5, 12)],
    build: (p) => make((api, k) => {
      const body = p.style === 'round' ? k(api.Manifold.cylinder(p.height, p.outer / 2, p.outer / 2, 64)) : k(api.Manifold.extrude([hexPoints(p.outer)], p.height));
      const hole = Math.min(p.hole, p.outer - 1);
      if (hole < 0.2) return body;
      return k(body.subtract(k(k(api.Manifold.cylinder(p.height + 2, hole / 2, hole / 2, 40)).translate(0, 0, -1))));
    }),
  },
  hinge: {
    name: 'Hinge',
    params: [R('width', 'Width (mm)', 10, 150, 1, 40), R('leaf', 'Leaf length (mm)', 6, 80, 1, 20), R('thickness', 'Thickness (mm)', 1.2, 8, 0.1, 2.4), R('knuckles', 'Knuckles', 3, 9, 2, 5), R('pin', 'Pin diameter (mm)', 1, 6, 0.05, 1.75), FIT(R('clearance', 'Clearance (mm)', 0.1, 0.8, 0.05, 0.3))],
    build: (p) => make((api, k) => {
      const W = p.width, L = p.leaf, t = p.thickness, c = p.clearance;
      const n = Math.max(3, Math.round(p.knuckles) | 1);
      const Rk = Math.max(t, p.pin / 2 + c + 1.4);
      const seg = W / n;
      const leaves = [];
      for (const side of [0, 1]) {
        const sign = side ? 1 : -1;
        let leaf = k(k(api.Manifold.cube([L, W, t])).translate(side ? Rk + c : -L - Rk - c, 0, 0));
        for (let i = 0; i < n; i++) {
          if (i % 2 !== side) continue;
          const y0 = i * seg + (i ? c / 2 : 0), y1 = (i + 1) * seg - (i < n - 1 ? c / 2 : 0);
          const barrel = cylY(api, k, Rk, y0, y1 - y0, 0, Rk);
          // a web ties the barrel to its leaf
          const web = k(k(api.Manifold.cube([Rk + c + 0.02, y1 - y0, Math.min(t, Rk)])).translate(side ? 0 : -(Rk + c + 0.02), y0, 0));
          leaf = k(k(leaf.add(barrel)).add(web));
        }
        leaves.push(leaf);
        void sign;
      }
      const both = k(api.Manifold.compose(leaves));
      const hole = cylY(api, k, p.pin / 2 + c / 2, -1, W + 2, 0, Rk, 32);
      return k(both.subtract(hole));
    }, [40, 40, 4]),
  },
  snapclip: {
    name: 'Snap Clip',
    params: [R('length', 'Arm length (mm)', 5, 80, 0.5, 18), R('width', 'Width (mm)', 2, 40, 0.5, 6), R('thickness', 'Arm thickness (mm)', 0.8, 6, 0.1, 1.6), R('hook', 'Hook height (mm)', 0.4, 6, 0.1, 1.4), R('base', 'Base length (mm)', 0, 30, 0.5, 6)],
    build: (p) => make((api, k) => {
      const L = p.length, t = p.thickness, hk = p.hook, b = p.base;
      const hl = Math.min(Math.max(hk * 2, 2.5), L); // the hook cannot be longer than the arm it sits on
      const baseH = t + hk + 1.5;
      const pts = [[-b, 0], [L, 0], [L, t + 0.2 * hk], [L - 0.6 * hl, t + hk], [L - hl, t + hk], [L - hl, t], [0, t]];
      if (b > 0) pts.push([0, baseH], [-b, baseH]);
      // drawn in X-Y as the side view, then stood up so the arm runs along X and flexes in Z
      return k(k(api.Manifold.extrude([pts], p.width)).rotate(90, 0, 0));
    }, [20, 6, 4]),
  },
  lidbox: {
    name: 'Box with Lid',
    params: [R('width', 'Width (mm)', 10, 250, 1, 60), R('depth', 'Depth (mm)', 10, 250, 1, 40), R('height', 'Height (mm)', 5, 200, 1, 30), R('wall', 'Wall (mm)', 0.8, 6, 0.1, 1.6), R('radius', 'Corner radius (mm)', 0, 30, 0.5, 4), R('lip', 'Lid lip (mm)', 1, 20, 0.5, 4), FIT(R('clearance', 'Lid clearance (mm)', 0, 1, 0.05, 0.2)), S('part', 'Part', ['both', 'box', 'lid'], 'both')],
    build: (p) => make((api, k) => {
      const W = p.width, D = p.depth, H = p.height, w = Math.min(p.wall, Math.min(W, D) / 4, H - 0.4), r = p.radius, c = p.clearance;
      const outer = roundedRect(api, k, W, D, r);
      const inner = roundedRect(api, k, W - 2 * w, D - 2 * w, Math.max(0, r - w));
      const box = k(k(api.Manifold.extrude(outer, H)).subtract(k(k(api.Manifold.extrude(inner, H)).translate(0, 0, w))));
      const lipOuter = roundedRect(api, k, W - 2 * w - 2 * c, D - 2 * w - 2 * c, Math.max(0, r - w - c));
      // on a small box with thick walls there is no room for a hollow lip: it is left solid
      const iw = W - 4 * w - 2 * c, id = D - 4 * w - 2 * c;
      let ring = k(api.Manifold.extrude(lipOuter, p.lip));
      if (iw > 0.2 && id > 0.2) ring = k(ring.subtract(k(k(api.Manifold.extrude(roundedRect(api, k, iw, id, Math.max(0, r - 2 * w - c)), p.lip + 2)).translate(0, 0, -1))));
      ring = k(ring.translate(0, 0, w - 0.01));
      const lid = k(k(api.Manifold.extrude(outer, w)).add(ring));
      if (p.part === 'box') return box;
      if (p.part === 'lid') return lid;
      return k(api.Manifold.compose([box, k(lid.translate(W + 8, 0, 0))]));
    }, [60, 40, 30]),
  },
  fittest: {
    name: 'Fit Test',
    params: [R('gap', 'Smallest gap (mm)', 0, 0.4, 0.05, 0.1), R('step', 'Step between holes (mm)', 0.05, 0.2, 0.05, 0.05), R('count', 'Holes', 3, 8, 1, 6),
      R('pin', 'Pin diameter (mm)', 4, 20, 0.5, 8), R('thickness', 'Thickness (mm)', 3, 12, 0.5, 5)],
    build: (p) => make((api, k) => {
      const gaps = fitTestGaps(p), n = gaps.length, r = p.pin / 2, T = p.thickness;
      const pitch = p.pin + 2 * gaps[n - 1] + 5, label = 8, L = n * pitch + 3, Wd = label + pitch + 1;
      let plate = k(k(api.Manifold.extrude(roundedRect(api, k, L, Wd, 2), T)).translate(L / 2, Wd / 2, 0));
      const cuts = [];
      gaps.forEach((g, i) => {
        const x = 1.5 + pitch * (i + 0.5), y = label + pitch / 2, hr = r + g;
        // a hole the pin is tried in; the bottom edge is eased so a spread first layer does not spoil the reading
        cuts.push(k(k(api.Manifold.cylinder(T + 2, hr, hr, 72)).translate(x, y, -1)));
        cuts.push(k(k(api.Manifold.cylinder(0.5, hr + 0.5, hr, 72)).translate(x, y, -0.01)));
        // its gap in hundredths of a millimetre, cut into the top: 15 is 0.15 mm
        const text = String(Math.round(g * 100)).padStart(2, '0'), dw = 2.6, sp = 0.9, tw = text.length * dw + (text.length - 1) * sp;
        [...text].forEach((ch, c) => cuts.push(k(k(api.Manifold.extrude(digitOutline(api, k, ch, dw, 5, 0.7), 0.8)).translate(x - tw / 2 + c * (dw + sp), 1.6, T - 0.6))));
      });
      plate = k(plate.subtract(k(api.Manifold.union(cuts))));
      // the pin stands on a wider foot, which is also what you hold it by
      const foot = k(api.Manifold.cylinder(2, r + 3, r + 3, 72)), h = T + 6;
      const pin = k(k(k(api.Manifold.cylinder(h - 0.6, r, r, 72)).add(k(k(api.Manifold.cylinder(0.6, r, r - 0.5, 72)).translate(0, 0, h - 0.6)))).translate(0, 0, 2));
      return k(api.Manifold.compose([plate, k(k(foot.add(pin)).translate(L + 5 + r + 3, Wd / 2, 0))]));
    }, [70, 24, 5]),
  },
};

/** The gap (mm, on each side) of each hole of a Fit Test piece, smallest first. */
export function fitTestGaps(p) {
  const n = Math.max(1, Math.round(p.count));
  return Array.from({ length: n }, (_, i) => Math.round((p.gap + i * p.step) * 1000) / 1000);
}

// which of the seven bars of a digit are lit: top, top right, bottom right, bottom, bottom left, top left, middle
const DIGIT_BARS = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
/** The outline of a digit drawn with seven bars, w wide and h tall, its lower left corner on the origin. */
function digitOutline(api, k, ch, w, h, t) {
  const m = h / 2, bar = { a: [0, h - t, w, t], b: [w - t, m, t, m], c: [w - t, 0, t, m], d: [0, 0, w, t], e: [0, 0, t, m], f: [0, m, t, m], g: [0, m - t / 2, w, t] };
  const on = DIGIT_BARS[ch] || 'g';
  return k(api.CrossSection.union([...on].map((key) => { const [x, y, bw, bh] = bar[key]; return k(k(api.CrossSection.square([bw, bh])).translate(x, y)); })));
}

Object.assign(GENERATOR_KINDS, MORE_KINDS, EXTRA_KINDS);

export const GENERATOR_CATALOG = [
  ['bolt', 'Bolt', '#90a4ae'], ['nut', 'Nut', '#90a4ae'], ['standoff', 'Standoff', '#b0bec5'],
  ['hinge', 'Hinge', '#546e7a'], ['snapclip', 'Snap Clip', '#e07a5f'], ['lidbox', 'Box with Lid', '#3fa7a3'],
  ['spurgear', 'Spur Gear', '#f2b134'], ['gearrack', 'Gear Rack', '#f2b134'], ['gridbin', 'Grid Bin', '#5b8def'], ['gridbase', 'Grid Base Plate', '#546e7a'],
  ['knob', 'Knob', '#37474f'], ['bracket', 'Corner Bracket', '#90a4ae'], ['ventpanel', 'Honeycomb Panel', '#4c9f70'], ['screwhole', 'Screw Hole', '#b0bec5', { hole: true }],
  ['pulley', 'Timing Pulley', '#b0bec5'], ['coilspring', 'Coil Spring', '#90a4ae'], ['enclosure', 'Project Box', '#5b8def'], ['wallhook', 'Wall Hook', '#e07a5f'], ['cableclip', 'Cable Clip', '#37474f'], ['loft', 'Loft / Vase', '#8e6fd8'],
  ['bentpipe', 'Bent Pipe', '#5f7adb', { keywords: 'tube elbow bend curved hose' }],
  ['fittest', 'Fit Test', '#f2b134', { keywords: 'tolerance clearance calibrate printer gap loose tight' }],
];
