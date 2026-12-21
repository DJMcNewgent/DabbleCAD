// Colours for printing. A multi-colour printer needs one closed body for each colour, and a
// printer with one nozzle can only change colour at a height. This turns a design into those:
// bodies by colour (from shapes, from the parts of a multi-colour group, and from paint on a
// mesh), colour bands by height, and the list of colour changes a stacked design needs.
import * as THREE from 'three';
import { kernel, toSolid, fromSolid } from './solid.js';
import { bakedWorldGeometry } from './geometry.js';
import { ownColors } from './doc.js';
import { nodeToMesh, meshNode, solidToMesh, vertexNormals } from './meshops.js';

const free = (list) => { for (const s of list) { try { s.delete(); } catch { /* already freed */ } } };
const hexOf = (c) => String(c || '#cccccc').toLowerCase();
const mul = (parent, m) => (parent ? new THREE.Matrix4().fromArray(parent).multiply(new THREE.Matrix4().fromArray(m)).toArray() : [...m]);

const NAMES = [['Black', 0x11, 0x11, 0x11], ['White', 0xff, 0xff, 0xff], ['Grey', 0x90, 0x90, 0x90], ['Red', 0xe0, 0x30, 0x30], ['Orange', 0xf5, 0x8a, 0x1f], ['Yellow', 0xf5, 0xd4, 0x1f], ['Green', 0x3a, 0xa6, 0x4a], ['Blue', 0x2f, 0x6f, 0xd6], ['Purple', 0x8e, 0x44, 0xc8], ['Pink', 0xf0, 0x7a, 0xb0], ['Brown', 0x8a, 0x5a, 0x3a], ['Teal', 0x2a, 0xa6, 0xa0]];
const rgbOf = (hex) => { const v = parseInt(hexOf(hex).replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

/** A plain name for a colour: '#e53935' -> 'Red'. */
export function colorName(hex) {
  const [r, g, b] = rgbOf(hex);
  let best = NAMES[0], bd = Infinity;
  for (const n of NAMES) { const d = (n[1] - r) ** 2 + (n[2] - g) ** 2 + (n[3] - b) ** 2; if (d < bd) { bd = d; best = n; } }
  return best[0];
}

/**
 * The pieces of a design that have a colour of their own: [{ node, color, clip, painted }].
 * `node` carries its world matrix. A multi-colour group gives one piece for each part, cut to
 * the group's own result (`clip`, so holes in the group still count); a painted mesh is `painted`.
 */
export function colorPieces(nodes, parent = null, inherit = null, clip = null, out = []) {
  for (const node of nodes) {
    if (node.hidden || node.hole) continue;
    const world = { ...node, matrix: mul(parent, node.matrix) };
    if (node.type === 'group' && (node.mode === 'bundle' || node.multicolor)) {
      const one = inherit || (node.multicolor ? null : node.color);
      colorPieces(node.children, world.matrix, one, clip || (node.mode === 'bundle' ? null : world), out);
    } else {
      out.push({ node: world, color: hexOf(inherit || node.color), clip, painted: !inherit && node.type === 'shape' && ownColors(node) });
    }
  }
  return out;
}

/** Every solid shape on its own, with groups that only bundle shapes together opened up (world matrices). */
export function openBundles(nodes) {
  const out = [];
  const visit = (list, parent, inherit) => {
    for (const node of list) {
      if (node.hidden || node.hole) continue;
      const world = { ...node, matrix: mul(parent, node.matrix) };
      if (inherit) world.color = inherit;
      if (node.type === 'group' && node.mode === 'bundle') visit(node.children, world.matrix, inherit || (node.multicolor ? null : node.color));
      else out.push(world);
    }
  };
  visit(nodes, null, null);
  return out;
}

// ------------------------------------------------------------------ paint on a mesh, as bodies
/**
 * The colours painted on a mesh, as a short list, and which one each triangle has.
 * Returns { colors: ['#rrggbb'], tri: Uint8Array } with the most used colour first. At most `max` colours.
 */
export function paintedColors(M, max = 8) {
  const nt = M.t.length / 3, tri = new Uint8Array(nt);
  if (!M.c) return { colors: [], tri };
  const count = new Map(), key = new Int32Array(nt);
  // colours are stored in linear light, 0..1: to the 16 steps a channel that a person can tell apart
  const q = (v) => Math.max(0, Math.min(15, Math.round(Math.pow(Math.max(0, v), 1 / 2.2) * 15)));
  const corner = new Int32Array(M.v.length / 3);
  for (let i = 0; i < corner.length; i++) corner[i] = (q(M.c[i * 3]) << 8) | (q(M.c[i * 3 + 1]) << 4) | q(M.c[i * 3 + 2]);
  for (let i = 0; i < nt; i++) {
    // a triangle takes the colour two of its corners agree on, so the edge of a painted patch stays one colour or the other
    const a = corner[M.t[i * 3]], b = corner[M.t[i * 3 + 1]], c = corner[M.t[i * 3 + 2]];
    key[i] = b === c ? b : a;
    count.set(key[i], (count.get(key[i]) || 0) + 1);
  }
  const ranked = [...count.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
  // the soft edge of a brush leaves a few triangles in in-between shades: those join the colour nearest to them
  const kept = ranked.filter((k, i) => i === 0 || count.get(k) >= nt * 0.01).slice(0, max);
  const rgb = (k) => [((k >> 8) & 15) * 17, ((k >> 4) & 15) * 17, (k & 15) * 17];
  const slot = new Map(kept.map((k, i) => [k, i]));
  // a colour used too little to keep goes to the kept colour nearest to it
  for (const k of ranked.filter((x) => !kept.includes(x))) {
    const [r, g, b] = rgb(k);
    let best = 0, bd = Infinity;
    kept.forEach((kk, i) => { const [x, y, z] = rgb(kk); const d = (x - r) ** 2 + (y - g) ** 2 + (z - b) ** 2; if (d < bd) { bd = d; best = i; } });
    slot.set(k, best);
  }
  for (let i = 0; i < nt; i++) tri[i] = slot.get(key[i]);
  return { colors: kept.map((k) => toHex(...rgb(k))), tri };
}

/**
 * Paint as bodies: each painted colour becomes a skin `depth` millimetres deep, cut out of the
 * body. Returns [{ color, solid }] with the unpainted rest first. The caller frees the solids.
 */
function paintedSolids(api, M, body, depth, limit = 40000) {
  const { colors, tri } = paintedColors(M);
  if (colors.length < 2) return [{ color: colors[0] || null, solid: body }];
  const painted = tri.reduce((n, s) => n + (s ? 1 : 0), 0);
  if (painted > limit) throw new Error(`The paint covers ${painted.toLocaleString()} triangles, which is too many to turn into bodies. Simplify the mesh first.`);
  const N = vertexNormals(M);
  const out = [], temp = [];
  try {
    let rest = body;
    for (let s = 1; s < colors.length; s++) {
      const blocks = [];
      for (let i = 0; i < tri.length; i++) {
        if (tri[i] !== s) continue;
        const pts = [];
        // a block from just outside the triangle to `depth` under it
        for (let k = 0; k < 3; k++) {
          const j = M.t[i * 3 + k] * 3;
          pts.push([M.v[j] + N[j] * 0.05, M.v[j + 1] + N[j + 1] * 0.05, M.v[j + 2] + N[j + 2] * 0.05], [M.v[j] - N[j] * depth, M.v[j + 1] - N[j + 1] * depth, M.v[j + 2] - N[j + 2] * depth]);
        }
        const block = api.Manifold.hull(pts);
        if (block.isEmpty()) block.delete(); else blocks.push(block);
      }
      if (!blocks.length) continue;
      temp.push(...blocks);
      const skin = api.Manifold.union(blocks); temp.push(skin);
      const part = skin.intersect(body);
      if (part.isEmpty()) { part.delete(); continue; }
      const next = rest.subtract(part);
      if (rest !== body) temp.push(rest);
      rest = next;
      out.push({ color: colors[s], solid: part });
    }
    out.unshift({ color: colors[0], solid: rest });
    return out;
  } catch (err) { free(out.map((o) => o.solid)); throw err; } finally { free(temp); }
}

// ------------------------------------------------------------------ one body for each colour
/**
 * One closed body for each colour of the design: [{ color, solid }], in the order the colours
 * first appear. Bodies do not overlap: where two colours share space the earlier one keeps it.
 * The caller frees the solids. Throws when a shape is not a closed solid.
 */
export function colorSolids(nodes, { paintDepth = 1 } = {}) {
  const api = kernel();
  if (!api) throw new Error('The solid kernel is not ready');
  const pieces = colorPieces(nodes);
  if (!pieces.length) throw new Error('There is nothing to print');
  const temp = [], clips = new Map(), byColor = new Map();
  const add = (color, solid) => { if (!byColor.has(color)) byColor.set(color, []); byColor.get(color).push(solid); };
  const solidOf = (node) => {
    const s = toSolid(bakedWorldGeometry(node, false));
    if (!s) throw new Error(`“${node.name || 'A shape'}” is not a closed solid. Repair it in the Mesh tools first.`);
    return s;
  };
  const result = [];
  try {
    for (const piece of pieces) {
      let solid = solidOf(piece.node);
      if (piece.clip) {
        if (!clips.has(piece.clip.id)) { const c = solidOf(piece.clip); clips.set(piece.clip.id, c); temp.push(c); }
        const cut = solid.intersect(clips.get(piece.clip.id));
        solid.delete();
        solid = cut;
      }
      if (piece.painted) {
        const parts = paintedSolids(api, nodeToMesh(piece.node), solid, paintDepth);
        for (const p of parts) { temp.push(p.solid); add(p.color || piece.color, p.solid); }
        if (!parts.some((p) => p.solid === solid)) temp.push(solid);
      } else { temp.push(solid); add(piece.color, solid); }
    }
    let taken = null;
    for (const [color, list] of byColor) {
      const all = list.length === 1 ? list[0] : api.Manifold.union(list);
      if (list.length > 1) temp.push(all);
      const mine = taken ? all.subtract(taken) : all.translate(0, 0, 0);
      if (!mine.isEmpty()) result.push({ color, solid: mine }); else mine.delete();
      const next = taken ? taken.add(all) : all.translate(0, 0, 0);
      if (taken) temp.push(taken);
      taken = next;
    }
    if (taken) temp.push(taken);
    return result;
  } catch (err) { free(result.map((r) => r.solid)); throw err; } finally { free(temp); }
}

/**
 * The design as one body for each colour, ready to write to a file:
 * [{ color, name, geometry, volume, minZ, maxZ }].
 */
export function colorParts(nodes, options = {}) {
  const solids = colorSolids(nodes, options);
  try {
    const used = new Map();
    return solids.map(({ color, solid }) => {
      const bb = solid.boundingBox();
      const base = colorName(color), n = (used.get(base) || 0) + 1;
      used.set(base, n);
      return { color, name: n > 1 ? `${base} ${n}` : base, geometry: fromSolid(solid), volume: solid.volume(), minZ: bb.min[2], maxZ: bb.max[2] };
    });
  } finally { free(solids.map((s) => s.solid)); }
}

/** The whole design as one kernel solid (the caller frees it). Throws when a shape is not closed. */
export function designSolid(nodes) {
  const api = kernel();
  if (!api) throw new Error('The solid kernel is not ready');
  const list = [];
  try {
    for (const node of openBundles(nodes)) {
      const s = toSolid(bakedWorldGeometry(node, false));
      if (!s) throw new Error(`“${node.name || 'A shape'}” is not a closed solid, so the design cannot be sliced. Repair it in the Mesh tools first.`);
      list.push(s);
    }
    if (!list.length) throw new Error('There is nothing to print');
    return list.length === 1 ? list.pop() : api.Manifold.union(list);
  } finally { free(list); }
}

/**
 * The colour changes a design needs when its colours lie in layers, one above the other.
 * parts: from colorParts(). Returns { stacked, changes: [{ z, color, name }] }: z is measured
 * up from the bottom of the design. `stacked` is false when two colours share a height, which
 * takes a multi-colour printer.
 */
export function heightChanges(parts, slack = 0.02) {
  if (parts.length < 2) return { stacked: true, changes: [] };
  const list = parts.slice().sort((a, b) => a.minZ - b.minZ), z0 = list[0].minZ;
  const changes = [];
  for (let i = 1; i < list.length; i++) {
    if (list[i].minZ < list[i - 1].maxZ - slack) return { stacked: false, changes: [] };
    changes.push({ z: list[i].minZ - z0, color: list[i].color, name: list[i].name || colorName(list[i].color) });
  }
  return { stacked: true, changes };
}

// ------------------------------------------------------------------ colour bands by height
/**
 * Cut a shape into layers of colour. bands: [{ from, color }], `from` in millimetres above the
 * shape's lowest point; the first band starts at 0. Returns mesh nodes, lowest first.
 */
export function bandNodes(node, bands) {
  const api = kernel();
  const whole = toSolid(bakedWorldGeometry(node, false));
  if (!api || !whole) throw new Error('Only a closed solid can be cut into colour bands. Repair it in the Mesh tools first.');
  const temp = [whole];
  try {
    const bb = whole.boundingBox(), z0 = bb.min[2], top = bb.max[2] - z0;
    const list = bands.map((b) => ({ from: Math.max(0, +b.from || 0), color: hexOf(b.color) })).sort((a, b) => a.from - b.from).filter((b) => b.from < top - 0.01);
    if (!list.length || list[0].from > 0.01) list.unshift({ from: 0, color: hexOf(node.color) });
    const out = [];
    let rest = whole;
    for (let i = 0; i < list.length; i++) {
      let piece = rest;
      if (i + 1 < list.length) {
        const [above, below] = rest.splitByPlane([0, 0, 1], z0 + list[i + 1].from);
        temp.push(above, below);
        piece = below; rest = above;
      }
      if (piece.isEmpty()) continue;
      const made = meshNode(solidToMesh(piece), { color: list[i].color }, { name: `${node.name || 'Shape'} (${colorName(list[i].color).toLowerCase()})` });
      made.color = list[i].color;
      out.push(made);
    }
    return out;
  } finally { free(temp); }
}
