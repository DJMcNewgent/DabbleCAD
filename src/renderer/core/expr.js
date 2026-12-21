// Small calculator for number boxes: "25.4*2", "10+5/2", "sqrt(2)*10", "1/4in", "3 cm".
// A hand-written parser, so nothing typed into a box is ever run as code.

const FUNCS = {
  sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil,
  sin: (d) => Math.sin((d * Math.PI) / 180), cos: (d) => Math.cos((d * Math.PI) / 180), tan: (d) => Math.tan((d * Math.PI) / 180),
  asin: (v) => (Math.asin(v) * 180) / Math.PI, acos: (v) => (Math.acos(v) * 180) / Math.PI, atan: (v) => (Math.atan(v) * 180) / Math.PI,
  min: Math.min, max: Math.max,
};
// length units, in millimetres
const UNITS = { mm: 1, cm: 10, m: 1000, in: 25.4, inch: 25.4, inches: 25.4, '"': 25.4, ft: 304.8, "'": 304.8, mil: 0.0254, thou: 0.0254 };

/** Words the calculator already knows, which a named value cannot take. */
export const RESERVED_NAMES = new Set(['pi', ...Object.keys(FUNCS), ...Object.keys(UNITS).filter((u) => /^[a-z]+$/.test(u))]);

// the named values of the design that is open ("wall", "gap"...): every number box can use them
let scope = {};
/** Give the calculator the named values of the design: { name: number }, names in lower case. */
export function setScope(vars) { scope = vars || {}; }

/**
 * Work out a typed number. Returns { value, unit, names } where `unit` is true when a length unit
 * was written (the value is then in millimetres) and `names` lists the named values the sum
 * used, or null when the text is not a sum.
 */
export function evaluate(text, vars = scope) {
  const src = String(text == null ? '' : text).trim().replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!src) return null;
  let i = 0, usedUnit = false;
  const names = [];
  const ws = () => { while (i < src.length && /\s/.test(src[i])) i += 1; };
  const fail = () => { throw new Error('bad expression'); };

  const number = () => {
    const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
    if (!m) fail();
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const unit = (v) => {
    ws();
    const m = /^(inches|inch|thou|mil|mm|cm|in|ft|m|"|')(?![a-z])/i.exec(src.slice(i));
    if (!m) return v;
    i += m[0].length;
    usedUnit = true;
    return v * UNITS[m[0].toLowerCase()];
  };
  const primary = () => {
    ws();
    const ch = src[i];
    if (ch === '(') {
      i += 1;
      const v = sum();
      ws();
      if (src[i] !== ')') fail();
      i += 1;
      return unit(v);
    }
    if (/[a-z]/i.test(ch || '')) {
      const m = /^[a-z_][a-z0-9_]*/i.exec(src.slice(i));
      const name = m[0].toLowerCase();
      i += name.length;
      if (name === 'pi') return unit(Math.PI);
      const fn = FUNCS[name];
      ws();
      if (!fn || src[i] !== '(') {
        // a named value of the design
        if (fn || !vars || !(name in vars) || !isFinite(vars[name])) fail();
        if (!names.includes(name)) names.push(name);
        return +vars[name];
      }
      i += 1;
      const args = [sum()];
      ws();
      while (src[i] === ';') { i += 1; args.push(sum()); ws(); }
      if (src[i] !== ')') fail();
      i += 1;
      return unit(fn(...args));
    }
    return unit(number());
  };
  const unary = () => {
    ws();
    if (src[i] === '-') { i += 1; return -unary(); }
    if (src[i] === '+') { i += 1; return unary(); }
    return primary();
  };
  const power = () => {
    const base = unary();
    ws();
    if (src[i] === '^') { i += 1; return base ** power(); }
    return base;
  };
  const product = () => {
    let v = power();
    for (;;) {
      ws();
      if (src[i] === '*') { i += 1; v *= power(); }
      else if (src[i] === '/') { i += 1; v /= power(); }
      else return v;
    }
  };
  function sum() {
    let v = product();
    for (;;) {
      ws();
      if (src[i] === '+') { i += 1; v += product(); }
      else if (src[i] === '-') { i += 1; v -= product(); }
      else return v;
    }
  }

  // "1/4in" means a quarter of an inch: a single unit at the very end covers the whole sum
  const tail = /^(.*[\d.)\s])\s*(inches|inch|thou|mil|mm|cm|in|ft|m|"|')$/i.exec(src);
  if (tail) {
    const inner = evaluate(tail[1], vars);
    if (inner && !inner.unit) return { value: inner.value * UNITS[tail[2].toLowerCase()], unit: true, names: inner.names };
  }
  try {
    const value = sum();
    ws();
    if (i < src.length || !isFinite(value)) return null;
    return { value, unit: usedUnit, names };
  } catch {
    return null;
  }
}

/** A typed number, or NaN. Units, when written, give millimetres. */
export function evalNumber(text) {
  const r = evaluate(text);
  return r ? r.value : NaN;
}

/**
 * Let a number box take sums. Browsers refuse letters and operators in type="number"
 * boxes, so the box becomes a text box that still shows the numeric keypad on touch screens.
 * The sum is worked out just before the box's own change handler runs.
 */
export function calcInput(input) {
  input.type = 'text';
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.spellcheck = false;
  if (!input.title) input.title = 'You can type a sum, such as 25.4*2 or 10+2.5, or the name of a value';
  input.addEventListener('change', () => {
    const r = evaluate(input.value);
    // a sum that used a named value is kept, so the box can follow the value later
    if (r && r.names.length) input.dataset.formula = input.value.trim(); else delete input.dataset.formula;
    if (r) input.value = String(Math.round(r.value * 1e6) / 1e6);
  }, true);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  return input;
}
