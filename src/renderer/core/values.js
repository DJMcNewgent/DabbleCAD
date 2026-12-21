// Named values: "wall = 2" is given a name once and used in any size box as "wall" or
// "wall*2 + 1". A box that was filled with a name remembers the sum (a link), so the size
// follows when the value is changed. Whoever opens the design changes the values with sliders.
import { KINDS } from './shapes.js';
import { getGeometry, paramScale } from './geometry.js';
import { evaluate, RESERVED_NAMES } from './expr.js';

/** Is this a name a value can have? Letters, digits and _; not a unit or a function of the calculator. */
export function validName(name) {
  return /^[a-z_][a-z0-9_]{0,23}$/i.test(String(name || '')) && !RESERVED_NAMES.has(String(name).toLowerCase());
}

/** The values of a design as the calculator wants them: { name: number }. */
export function scopeOf(doc) {
  const out = {};
  for (const v of (doc && doc.values) || []) if (validName(v.name) && isFinite(v.value)) out[v.name.toLowerCase()] = +v.value;
  return out;
}

/** A sensible slider range for a value that has none of its own. */
export function rangeOf(v) {
  const value = +v.value || 0;
  const min = isFinite(v.min) ? +v.min : 0;
  const max = isFinite(v.max) && v.max > min ? +v.max : Math.max(10, Math.ceil((Math.abs(value) * 2.5) / 5) * 5);
  const step = isFinite(v.step) && v.step > 0 ? +v.step : max - min > 50 ? 1 : max - min > 5 ? 0.5 : 0.1;
  return { min, max, step };
}

/** Remember (or with no formula, forget) the sum behind one size of a shape. Returns a new node. */
export function withLink(node, key, formula) {
  const links = { ...(node.links || {}) };
  if (formula) links[key] = String(formula).trim(); else delete links[key];
  const out = { ...node };
  if (Object.keys(links).length) out.links = links; else delete out.links;
  return out;
}

const sizeOf = (node, axis) => {
  const g = getGeometry(node);
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox, m = node.matrix, ext = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z][axis];
  return ext * Math.hypot(m[axis * 4], m[axis * 4 + 1], m[axis * 4 + 2]);
};

/**
 * Work out every link again and give the shapes their new sizes. Link keys:
 *   p:<setting>  a setting as it is stored,   r:<setting>  a length setting in real millimetres,
 *   s:0|1|2      width, length or height in millimetres,   d  the diameter of a round shape.
 * Returns { nodes, changed, failed }: new nodes where something changed (the rest are the same
 * objects), how many sizes changed, and the links that could not be worked out.
 */
export function applyLinks(nodes, scope) {
  let changed = 0;
  const failed = [];
  const redo = (node) => {
    let out = node;
    if (node.children) {
      const kids = node.children.map(redo);
      if (kids.some((k, i) => k !== node.children[i])) out = { ...node, children: kids };
    }
    if (!node.links || node.type !== 'shape') return out;
    for (const [key, formula] of Object.entries(node.links)) {
      const r = evaluate(formula, scope);
      if (!r || !isFinite(r.value)) { failed.push({ id: node.id, name: node.name || '', key, formula }); continue; }
      const v = r.value;
      if (key[1] === ':' && (key[0] === 'p' || key[0] === 'r')) {
        const def = KINDS[out.kind] && KINDS[out.kind].params.find((d) => d.key === key.slice(2));
        if (!def) continue;
        let next = key[0] === 'r' ? v / paramScale(out, def) : v;
        next = Math.min(def.max, Math.max(def.min, next));
        if (Math.abs((out.params[def.key] ?? def.def) - next) < 1e-9) continue;
        out = { ...out, params: { ...out.params, [def.key]: next } };
        changed += 1;
      } else if (key[0] === 's' || key === 'd') {
        if (!(v > 0.001)) { failed.push({ id: node.id, name: node.name || '', key, formula }); continue; }
        const m = out.matrix.slice();
        if (key === 'd') {
          const f = v / (20 * (Math.hypot(m[0], m[1], m[2]) || 1));
          if (Math.abs(f - 1) < 1e-9) continue;
          for (let k = 0; k < 8; k++) if (k % 4 < 3) m[k] *= f;
        } else {
          const axis = +key.slice(2), cur = sizeOf(out, axis);
          if (!(cur > 1e-9) || Math.abs(cur - v) < 1e-9) continue;
          for (let k = 0; k < 3; k++) m[axis * 4 + k] *= v / cur;
        }
        out = { ...out, matrix: m };
        changed += 1;
      }
    }
    return out;
  };
  const next = nodes.map(redo);
  return { nodes: next, changed, failed };
}

/** How many sizes in the design use each value: { name: count }. */
export function usesOf(nodes) {
  const out = {};
  const visit = (list) => {
    for (const n of list) {
      for (const formula of Object.values(n.links || {})) {
        const r = evaluate(formula, new Proxy({}, { has: () => true, get: () => 1 }));
        for (const name of (r && r.names) || []) out[name] = (out[name] || 0) + 1;
      }
      if (n.children) visit(n.children);
    }
  };
  visit(nodes);
  return out;
}
