// Interface languages.
//
// English is the text in the code. A language file (lang/es.json, lang/ru.json...) gives each
// English text its translation, and this module swaps the text as it reaches the page: the words
// inside elements, and their tooltips, placeholders and spoken labels. Nothing else in the app has
// to know which language is showing, and a text with no translation simply stays in English.
//
// A text with values in it is one entry with {0}, {1}... where the values go: "{0} shapes
// selected". In a translation, {1|one|many} picks a word, or an ending, by whether the English
// value there was the ending for one ("") or for several ("s"): "{0} forma{1||s}".
//
// To add a language: copy lang/template.json, fill it in, and either load the file in Settings
// (no build needed) or save it as lang/<code>.json and run  node tools/lang.js.
import index from './lang/index.json';

const files = import.meta.glob(['./lang/*.json', '!./lang/template.json', '!./lang/index.json']);
const CUSTOM_KEY = 'dabble.languages'; // language files a person loaded themselves: { code: file }
const ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'label'];
const SKIP = 'script, style, textarea, code, pre, [translate="no"], [contenteditable="true"]';
// the English ending or word that goes with one thing, where a text is written for one or several
const ONE = new Set(['', 'is', 'was', 'has', 'it', 'its', 'this', 'a', 'an', 'one']);

let code = 'en';
let exact = new Map(); // English -> translation
let patterns = []; // texts with values: { re, probe, to }
let byKey = new Map(); // every entry, as written in the language file
let cache = new Map();
let observer = null;
const listeners = new Set();
// what each text node and attribute said in English, and what was put in its place
const srcText = new WeakMap(), outText = new WeakMap(), srcAttr = new WeakMap(), outAttr = new WeakMap();

const customFiles = () => { try { return JSON.parse(localStorage.getItem(CUSTOM_KEY) || '{}') || {}; } catch { return {}; } };

/** Every language that can be chosen: English, the ones that come with the app, and loaded files. */
export function languages() {
  const out = [{ code: 'en', name: 'English', done: 100 }];
  const custom = customFiles();
  for (const l of index.languages) if (!custom[l.code]) out.push({ ...l });
  for (const [c, file] of Object.entries(custom)) out.push({ code: c, name: file.language || c, custom: true });
  return out;
}

export const language = () => code;

/** The language the device is set to, if the app has it and it is not English. */
export function deviceLanguage() {
  for (const tag of navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']) {
    const base = String(tag).toLowerCase().split('-')[0];
    if (base === 'en') return null;
    if (index.languages.some((l) => l.code === base)) return base;
  }
  return null;
}

async function loadFile(c) {
  const custom = customFiles();
  if (custom[c]) return custom[c];
  const load = files[`./lang/${c}.json`];
  if (!load) return null;
  const mod = await load();
  return mod.default || mod;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function build(strings) {
  exact = new Map();
  patterns = [];
  cache = new Map();
  byKey = new Map();
  for (const [from, to] of Object.entries(strings || {})) {
    if (typeof to !== 'string' || !to || to === from) continue;
    byKey.set(from, to);
    if (!/\{\d+\}/.test(from)) { exact.set(from, to); continue; }
    // "{0} shapes in {1}" -> /^(.*?) shapes in (.*?)$/, remembering which value each group holds
    const order = [];
    const literal = from.split(/\{\d+\}/);
    const re = new RegExp('^' + from.replace(/\{(\d+)\}|[^{]+|\{/g, (m, n) => { if (n != null) { order.push(+n); return '([\\s\\S]*?)'; } return esc(m); }) + '$');
    const probe = literal.reduce((a, b) => (b.length > a.length ? b : a), '');
    if (probe.trim().length < 2) continue; // nearly all values: it would match anything
    patterns.push({ re, probe, to, order, weight: literal.join('').length });
  }
  patterns.sort((a, b) => b.weight - a.weight);
}

/** A translation with its values put in. */
function fill(to, values, depth) {
  return to.replace(/\{(\d+)(?:\|([^|}]*)\|([^}]*))?\}/g, (m, n, one, many) => {
    const v = values[+n];
    if (v == null) return '';
    if (one != null) return ONE.has(String(v).trim().toLowerCase()) ? one : many;
    return depth < 2 ? lookup(String(v), depth + 1) ?? String(v) : String(v);
  });
}

/** The translation of a text as it stands on the page, or null if there is none. */
function lookup(text, depth = 0) {
  if (code === 'en' || !text) return null;
  const lead = text.match(/^\s*/)[0], core = text.slice(lead.length).replace(/\s+$/, '');
  if (core.length < 2 || !/\p{L}{2}/u.test(core)) return null;
  const tail = text.slice(lead.length + core.length);
  const key = core.replace(/\s+/g, ' ');
  let out = exact.get(key);
  if (out === undefined) {
    if (cache.has(key)) out = cache.get(key);
    else {
      out = null;
      for (const p of patterns) {
        if (!key.includes(p.probe)) continue;
        const m = p.re.exec(key);
        if (!m) continue;
        const values = [];
        p.order.forEach((n, i) => { values[n] = m[i + 1]; });
        out = fill(p.to, values, depth);
        break;
      }
      if (cache.size > 4000) cache.clear();
      cache.set(key, out);
    }
  }
  return out == null ? null : lead + out + tail;
}

/**
 * Translate a text from code that draws or sends it itself (a canvas, a file dialog) instead of
 * putting it on the page. Values fill {0}, {1}...:  t('{0} shapes', 3)
 */
export function t(text, ...values) {
  if (!values.length) return lookup(text) ?? text;
  return fill((code !== 'en' && byKey.get(text)) || text, values, 0);
}

/** The English that an element's words stand for, whatever language they are shown in. */
export function original(el) {
  let out = '';
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out += outText.has(n) && outText.get(n) === n.data ? srcText.get(n) : n.data;
  return out;
}

// ---------------------------------------------------------------- the page
function doText(node) {
  const now = node.data;
  // what is there is what was put there: go back to the English it stood for
  const src = outText.has(node) && outText.get(node) === now ? srcText.get(node) : now;
  const out = lookup(src) ?? src;
  srcText.set(node, src);
  outText.set(node, out);
  if (out === now) return;
  // a choice with no value of its own answers with its words: pin the English down first
  const p = node.parentElement;
  if (p && p.tagName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', original(p));
  node.data = out;
}

function doAttrs(el) {
  let src = srcAttr.get(el), out = outAttr.get(el);
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    if (a === 'label' && el.tagName !== 'OPTGROUP' && el.tagName !== 'OPTION') continue;
    const now = el.getAttribute(a);
    if (!src) { srcAttr.set(el, src = {}); outAttr.set(el, out = {}); }
    const from = a in out && out[a] === now ? src[a] : now;
    const to = lookup(from) ?? from;
    src[a] = from; out[a] = to;
    if (to !== now) el.setAttribute(a, to);
  }
}

const skipped = (node) => { const el = node.nodeType === 1 ? node : node.parentElement; return !!(el && el.closest(SKIP)); };

/** Translate (or, in English, put back) everything in and under a node. */
function doTree(root) {
  if (root.nodeType === 3) { if (!skipped(root)) doText(root); return; }
  if (root.nodeType !== 1 || skipped(root)) return;
  doAttrs(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
}

/** An element the app has just built: its own words and tooltips, before it is measured or shown. */
export function localize(el) {
  if (code === 'en') return;
  if (el.closest && el.closest(SKIP)) return;
  doAttrs(el);
  for (const c of el.childNodes) if (c.nodeType === 3) doText(c);
}

function watch() {
  if (observer) return;
  observer = new MutationObserver((records) => {
    if (code === 'en') return;
    for (const r of records) {
      if (r.type === 'childList') { for (const n of r.addedNodes) doTree(n); }
      else if (r.type === 'characterData') { if (!skipped(r.target) && outText.get(r.target) !== r.target.data) doText(r.target); }
      else if (!skipped(r.target)) doAttrs(r.target);
    }
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

/**
 * Show the app in a language. 'en', or a code nothing is known about, is English. The page changes
 * at once; code that draws its own text hears about it through onLanguage().
 */
export async function setLanguage(next) {
  let file = null;
  if (next && next !== 'en') { try { file = await loadFile(next); } catch (err) { console.warn('Language file could not be loaded', next, err); } }
  code = file ? next : 'en';
  build(file ? file.strings : null);
  document.documentElement.lang = code;
  if (code !== 'en') watch();
  if (observer) { observer.takeRecords(); doTree(document.documentElement); observer.takeRecords(); }
  for (const fn of listeners) { try { fn(code); } catch (err) { console.warn(err); } }
  return code;
}

/**
 * A few texts in a language that is not the one showing (to ask, in a person's own language,
 * whether they want it). Resolves to say(text, ...values).
 */
export async function phrases(c) {
  let file = null;
  try { file = await loadFile(c); } catch { /* English will do */ }
  const strings = (file && file.strings) || {};
  return (text, ...values) => (strings[text] || text).replace(/\{(\d+)\}/g, (m, n) => (values[+n] != null ? values[+n] : ''));
}

/** Call fn(code) whenever the language changes. */
export function onLanguage(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/**
 * Take a language file a person picked (the text of the .json). It is kept on this device and
 * replaces a language of the same code that came with the app. Returns its code, or throws with
 * a reason a person can read.
 */
export function addLanguageFile(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Error('This is not a language file: it is not valid JSON.'); }
  if (!file || typeof file !== 'object' || !file.strings || typeof file.strings !== 'object') throw new Error('This is not a language file: it has no list of texts.');
  const c = String(file.code || '').trim().toLowerCase();
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(c) || c === 'en') throw new Error('The language file needs a code, such as "es" or "pt-br".');
  const strings = {};
  for (const [k, v] of Object.entries(file.strings)) if (typeof v === 'string' && v) strings[k] = v;
  if (!Object.keys(strings).length) throw new Error('The language file has no translations in it yet.');
  const all = customFiles();
  all[c] = { language: String(file.language || c).slice(0, 40), code: c, strings };
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(all)); } catch { throw new Error('The language file is too large to keep on this device.'); }
  return c;
}

export function removeLanguageFile(c) {
  const all = customFiles();
  delete all[c];
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(all)); } catch { /* nothing to keep */ }
}

/**
 * The file a translator fills in: every English text, with the translations a language already
 * has (so a half-done language can be carried on with). Returns the text of the .json.
 */
export async function templateFor(c) {
  const template = (await import('./lang/template.json')).default;
  const file = c && c !== 'en' ? await loadFile(c) : null;
  const strings = {};
  for (const k of Object.keys(template.strings)) strings[k] = (file && file.strings[k]) || '';
  const out = file ? { language: file.language, code: file.code, help: template.help, strings } : { ...template, strings };
  return JSON.stringify(out, null, 1) + '\n';
}

/** How much of the app a language covers, as a whole number of per cent (for loaded files). */
export async function coverage(c) {
  const template = (await import('./lang/template.json')).default;
  const file = await loadFile(c);
  if (!file) return 0;
  const keys = Object.keys(template.strings);
  return Math.round((keys.filter((k) => file.strings[k]).length / keys.length) * 100);
}
