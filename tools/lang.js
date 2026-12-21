// Translations: collect every piece of interface text from the source into the template that
// translators fill in, and report how complete each language is.
//
//   node tools/lang.js            rewrite src/renderer/lang/template.json and list what each language lacks
//   node tools/lang.js --check    change nothing; exit with an error if the template is out of date
//   node tools/lang.js --prune    also drop entries from the language files that the app no longer uses
//
// Text is found by reading the code, not by running it: a string, or a string with values in it
// (`${count} shapes` becomes "{0} shapes"), counts when it looks like words a person reads.
const fs = require('node:fs');
const path = require('node:path');
const { parseAst } = require('rolldown/parseAst');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src', 'renderer');
const langDir = path.join(srcDir, 'lang');

const files = [];
(function walk(dir) {
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) { if (name !== 'lang') walk(full); } else if (name.endsWith('.js')) files.push(full);
  }
})(srcDir);
// tests of the app itself, and code that only writes files (G-code, drawings), are not interface text
const SKIP_FILES = new Set(['ioscheck.js']);

// ---------------------------------------------------------------- what counts as text
const CODE_WORDS = new Set(['Escape', 'Enter', 'Shift', 'Control', 'Alt', 'Meta', 'Tab', 'Delete', 'Backspace', 'Home', 'End', 'PageUp', 'PageDown', 'Positive', 'NoError', 'Round', 'Square', 'Miter', 'Float32Array', 'Uint8Array', 'Object', 'Array', 'String', 'Number', 'Infinity', 'NaN', 'Process', 'Idle', 'Run', 'Hold', 'Jog', 'Alarm', 'Door', 'Check', 'Sleep']);
// words that are names, file formats or the vocabulary of a file being written, not interface text
const NOT_TEXT = new Set(["Grbl 1.1h ['$' for help]", 'xMinYMid meet', 'Electron', 'Manifold', 'DJMcNewgent', 'GitHub', 'Marlin', 'Floyd-Steinberg', 'Atkinson', 'Jarvis', 'Stucki', 'Cr', 'Rx', 'Ry', 'Children', 'Sans', 'Sans Bold', 'glTF binary']);
const SHOUTED = new Set(['TOP', 'FRONT', 'BACK', 'LEFT', 'RIGHT', 'BOTTOM', 'OK']); // the faces of the view cube, and OK
function looksLikeText(s, loose = false) {
  const t = s.trim();
  if (t.length < 2) return false;
  if (NOT_TEXT.has(t)) return false;
  if (/^(\[[A-Z]+:|%|\w+:\/\/)/.test(t) || /^[a-z]*[.#]?[\w-]+(,\s*[.#][\w-]+)+$/.test(t)) return false; // a controller message, an address, a CSS selector
  if (/\{\d+\}/.test(t) && !/\s/.test(t)) return false; // a file name or an id with a value in it
  if (/\bmatrix(3d)?\(/.test(t) || /^!|sans-serif|system-ui/.test(t)) return false;
  if (!/[A-Za-z]{2}/.test(t)) return false;
  if (/^(https?:|file:|data:|blob:|#|\.|--|\/|@)/.test(t)) return false;
  const plain = t.replace(/\{\d+\}/g, '');
  if (/[{}\\_^`]/.test(plain)) return false;
  // ; = < > | ~ belong to code, unless they stand in a sentence: a capital first, several words, and a space after the sign
  if (/[<>;=|~$]/.test(plain) && !(/^[A-Z0-9("'\[]/.test(t) && plain.trim().split(/\s+/).length >= 3 && !/[;=|~](?![\s)]|$)/.test(plain) && !/<\/?[a-z]|^[a-z-]+:\s/.test(plain))) return false;
  if (/^[MLHVCSQTAZmlhvcsqtaz][\d .,-]/.test(t) && !/[A-Za-z]{2}/.test(t)) return false; // an SVG path: one letter, then numbers ("A round hole" is a text)
  if (/^[b-hj-z] /.test(t)) return false; // the tail of a plural: "s were"
  if (/^[GM]\d+(\.\d+)?( [A-Z]\{?\d| ;|$)/.test(t)) return false; // a line of G-code: a machine reads it, so it stays as it is
  if (/\b\d+(px|rem|em|ms|deg)\b|var\(--|rgba?\(|translate\(|scale\(|rotate\(|calc\(/.test(t)) return false;
  if (/^[\w-]+\/[\w.+-]+$/.test(t)) return false; // a media type or a path
  if (/^\.?[\w-]+\.[a-z0-9]{2,5}$/.test(t)) return false; // a file name
  const bare = t.replace(/\{\d+\}/g, ' ').trim();
  if (!/[A-Za-z]{2}/.test(bare)) return false;
  const words = bare.split(/\s+/);
  if (words.length === 1) {
    if (CODE_WORDS.has(bare)) return false;
    if (/^[A-Z0-9]+$/.test(bare)) return SHOUTED.has(bare); // STL, CNC, IHDR...
    if (/^[A-Z][a-z]+[A-Z]/.test(bare) || /^[A-Za-z]+:\S/.test(bare)) return false; // CutIndex, Hold:0
    if (/^[a-z]+[A-Z]/.test(bare)) return false; // camelCase
    if (/^[A-Za-z]+\d/.test(bare) || /^\d/.test(bare)) return /\{\d+\}/.test(t) && /[A-Za-z]{3}/.test(bare); // G0, M3, 3mf...
    if (/^[a-z0-9]+([-:.][a-z0-9]+)+$/.test(bare)) return false; // kebab-case, name.space
    if (/^[a-z][a-z0-9]*[.:,]?$/.test(bare)) return loose || /\{\d+\}/.test(t); // a lower-case word: an id, unless it is a choice or a unit
    if (/^[A-Z]{2,}[a-z]/.test(bare) && !/^[A-Z][a-z]/.test(bare) && bare.length < 4) return false;
    return true;
  }
  // several words: not a list of CSS classes
  if (t.replace(/\{\d+\}/g, 'x').split(/\s+/).every((w) => /^[a-z0-9]+(-[a-z0-9]+)+$/.test(w))) return false;
  if (!words.some((w) => /[A-Za-z]{3}/.test(w)) && !/\b(mm|in|of|to|on|at|by|or|no|up)\b/i.test(bare)) return false;
  if (words.every((w) => /^[a-z0-9]+(-[a-z0-9]+)+$/.test(w) || /^[a-z]{1,4}$/.test(w)) && words.some((w) => w.includes('-')) && !loose) return false;
  return true;
}

// ---------------------------------------------------------------- reading the code
// calls whose text arguments are never shown
const SILENT_CALLS = new Set(['querySelector', 'querySelectorAll', 'addEventListener', 'removeEventListener', 'getElementById', 'createElement', 'createElementNS', 'getAttribute', 'removeAttribute', 'hasAttribute', 'closest', 'matches', 'getContext', 'emit', 'on', 'off', 'once', 'startsWith', 'endsWith', 'includes', 'indexOf', 'split', 'join', 'replace', 'replaceAll', 'match', 'test', 'require', 'add', 'remove', 'toggle', 'contains', 'getItem', 'setItem', 'removeItem', 'padStart', 'padEnd', 'getExtension', 'log', 'warn', 'error', 'info', 'debug', 'time', 'timeEnd', 'postMessage', 'invoke', 'send', 'handle', 'setProperty', 'getPropertyValue', 'toLocaleString', 'toFixed', 'localeCompare', 'icon', 'get', 'has', 'delete', 'setAttributeNS', 'RegExp', 'Event', 'CustomEvent', 'KeyboardEvent', 'PointerEvent', 'MouseEvent', 'WheelEvent', 'Worker', 'URL', 'Blob', 'TextDecoder', 'TextEncoder', 'importScripts', 'define', 'execCommand', 'getParameter', 'check', 'shot']);
// settings whose text is never shown
const SILENT_KEYS = new Set(['class', 'cls', 'className', 'type', 'id', 'key', 'ic', 'icon', 'kind', 'tag', 'cat', 'color', 'colour', 'fill', 'stroke', 'd', 'style', 'href', 'src', 'value', 'mode', 'tool', 'tab', 'name_', 'accept', 'ext', 'extension', 'mime', 'encoding', 'unit', 'units', 'axis', 'font', 'fontFamily', 'shortcut', 'method', 'role', 'for', 'htmlFor', 'inputMode', 'autocomplete', 'viewBox', 'transform', 'points', 'dataset', 'cursor', 'position', 'display', 'special', 'starter', 'pid', 'state', 'status', 'format', 'action', 'op', 'cmd', 'command', 'event', 'target', 'rel', 'lang', 'dir', 'textAlign', 'justify', 'direction', 'side', 'edge', 'edges', 'corner', 'anchor', 'origin', 'easing', 'blend', 'filter', 'pattern', 'regex', 'prefix', 'suffix_', 'sep', 'separator', 'delimiter', 'path', 'file', 'filename', 'url', 'uri', 'code', 'gcode', 'keywords']);
const SILENT_VARS = new Set(['ADJ', 'NOUN', 'CODE_WORDS']);
// settings whose lower-case words are choices a person picks from
const CHOICE_KEYS = new Set(['options']);
const CHOICE_CALLS = new Set(['S']);

const found = new Map(); // key -> { files: Set, pattern }
const note = (key, file) => {
  key = key.replace(/\s+/g, ' ').trim();
  if (!key) return;
  let e = found.get(key);
  if (!e) found.set(key, e = { files: new Set() });
  e.files.add(file);
};
const calleeName = (node) => {
  const c = node.callee;
  if (!c) return '';
  if (c.type === 'Identifier') return c.name;
  if (c.type === 'MemberExpression' && c.property && c.property.type === 'Identifier') return c.property.name;
  return '';
};
const keyName = (prop) => (prop.key ? (prop.key.type === 'Identifier' ? prop.key.name : typeof prop.key.value === 'string' ? prop.key.value : '') : '');
const isStr = (n) => n && n.type === 'Literal' && typeof n.value === 'string';

/** A chain of a + b + c as a list of its parts. */
function flattenPlus(node, out = []) {
  if (node.type === 'BinaryExpression' && node.operator === '+') { flattenPlus(node.left, out); flattenPlus(node.right, out); } else out.push(node);
  return out;
}
/** The text of a string with values in it, values written {0}, {1}... */
function patternOf(parts) {
  let text = '', n = 0;
  for (const p of parts) text += typeof p === 'string' ? p : '{' + n++ + '}';
  return { text, n };
}

function scan(file) {
  const rel = path.relative(srcDir, file).replace(/\\/g, '/');
  const code = fs.readFileSync(file, 'utf8');
  const ast = parseAst(code, { lang: 'js', sourceType: 'module' });
  const visit = (node, ctx) => {
    if (!node || typeof node.type !== 'string') return;
    switch (node.type) {
      case 'ImportDeclaration': case 'ExportAllDeclaration': return;
      case 'ExportNamedDeclaration': if (node.source) return; break;
      case 'ImportExpression': return;
      case 'VariableDeclarator':
        // word lists that make up names
        if (node.id && node.id.type === 'Identifier' && SILENT_VARS.has(node.id.name)) return;
        break;
      case 'Literal':
        if (typeof node.value === 'string' && !ctx.silent && looksLikeText(node.value, ctx.loose)) note(node.value, rel);
        return;
      case 'TemplateLiteral': {
        if (!ctx.silent) {
          const parts = [];
          node.quasis.forEach((q, i) => { parts.push(q.value.cooked ?? q.value.raw); if (i < node.expressions.length) parts.push(node.expressions[i]); });
          const { text, n } = patternOf(parts);
          if (looksLikeText(text, ctx.loose && n === 0)) note(text, rel);
        }
        for (const e of node.expressions) visit(e, { ...ctx, loose: false });
        return;
      }
      case 'BinaryExpression': {
        if (node.operator === '+') {
          const parts = flattenPlus(node);
          if (parts.some(isStr) && !ctx.silent) {
            const { text, n } = patternOf(parts.map((p) => (isStr(p) ? p.value : p)));
            if (n > 0 && looksLikeText(text)) note(text, rel);
            else if (n === 0 && looksLikeText(text, ctx.loose)) note(text, rel);
          }
          // the values in it may be text themselves (a choice between two words, say)
          for (const p of parts) if (!isStr(p)) visit(p, { ...ctx, loose: false });
          return;
        }
        if (['===', '!==', '==', '!=', 'in', 'instanceof'].includes(node.operator)) {
          // compared, not shown
          for (const side of [node.left, node.right]) if (!isStr(side)) visit(side, ctx);
          return;
        }
        break;
      }
      case 'SwitchCase':
        if (node.test && !isStr(node.test)) visit(node.test, ctx);
        for (const c of node.consequent) visit(c, ctx);
        return;
      case 'MemberExpression':
        visit(node.object, ctx);
        if (node.computed && !isStr(node.property)) visit(node.property, ctx);
        return;
      case 'Property': {
        const k = keyName(node);
        if (node.computed) visit(node.key, ctx);
        visit(node.value, { ...ctx, silent: ctx.silent || SILENT_KEYS.has(k), loose: CHOICE_KEYS.has(k) });
        return;
      }
      case 'CallExpression': case 'NewExpression': {
        const name = calleeName(node);
        visit(node.callee, ctx);
        node.arguments.forEach((a, i) => {
          let silent = ctx.silent || SILENT_CALLS.has(name);
          if (name === 'h' && i === 0) silent = true; // the tag
          if ((name === 'setAttribute' || name === 'toggleAttribute') && i === 0) silent = true;
          if ((name === 'C' || name === 'tb') && i < 2) silent = true; // ids
          if (name === 'R' && i === 0) silent = true;
          if (name === 'S' && i === 0) silent = true;
          // the command search: add(group, name, run, details). The group and the name are shown, the details are not
          if (name === 'add' && rel === 'ui/palette.js' && !ctx.silent) silent = i > 1;
          visit(a, { ...ctx, silent, loose: CHOICE_CALLS.has(name) && i >= 2 });
        });
        return;
      }
      default: break;
    }
    for (const k of Object.keys(node)) {
      if (k === 'type' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) { for (const c of v) if (c && typeof c.type === 'string') visit(c, ctx); } else if (v && typeof v.type === 'string') visit(v, ctx);
    }
  };
  visit(ast, { silent: false, loose: false });
}

for (const f of files) {
  if (SKIP_FILES.has(path.basename(f))) continue;
  try { scan(f); } catch (err) { console.error('Could not read', path.relative(root, f), err.message); process.exitCode = 1; }
}
// text in the page itself
{
  const html = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '');
  for (const m of html.matchAll(/>([^<>]+)</g)) if (looksLikeText(m[1])) note(m[1], 'index.html');
  for (const m of html.matchAll(/\b(?:title|placeholder|aria-label|alt)="([^"]+)"/g)) if (looksLikeText(m[1])) note(m[1], 'index.html');
}
// text the code-reading misses: one line each in lang/extra.txt
const extraFile = path.join(langDir, 'extra.txt');
if (fs.existsSync(extraFile)) {
  for (const line of fs.readFileSync(extraFile, 'utf8').split(/\r?\n/)) if (line.trim() && !line.startsWith('//')) note(line, 'extra.txt');
}

// ---------------------------------------------------------------- the template and the languages
const keys = [...found.keys()].sort((a, b) => {
  const fa = [...found.get(a).files][0], fb = [...found.get(b).files][0];
  return fa === fb ? a.localeCompare(b, 'en') : fa.localeCompare(fb, 'en');
});
const template = {
  language: 'Name of the language, in the language itself (Español, Deutsch, Русский...)',
  code: 'Two-letter code (es, de, ru...)',
  help: 'Give each English text on the left its translation on the right. Keep {0}, {1}... where the changing values go (they may change order). Leave a text empty to keep it in English.',
  strings: Object.fromEntries(keys.map((k) => [k, ''])),
};
const templateFile = path.join(langDir, 'template.json');
const text = JSON.stringify(template, null, 1) + '\n';
const check = process.argv.includes('--check'), prune = process.argv.includes('--prune');
const old = fs.existsSync(templateFile) ? fs.readFileSync(templateFile, 'utf8').replace(/\r\n/g, '\n') : '';
if (check) {
  if (old !== text) { console.error('src/renderer/lang/template.json is out of date: run  node tools/lang.js'); process.exitCode = 1; }
} else {
  fs.mkdirSync(langDir, { recursive: true });
  if (old !== text) fs.writeFileSync(templateFile, text);
}
console.log(`${keys.length} texts in ${files.length} files` + (process.argv.includes('--stats') ? `, ${keys.reduce((n, k) => n + k.split(/\s+/).length, 0)} words` : ''));

const listed = [];
for (const name of fs.existsSync(langDir) ? fs.readdirSync(langDir).sort() : []) {
  if (!name.endsWith('.json') || name === 'template.json' || name === 'index.json') continue;
  const file = path.join(langDir, name);
  let lang;
  try { lang = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { console.error(name + ' is not valid JSON: ' + err.message); process.exitCode = 1; continue; }
  const strings = lang.strings || {};
  const missing = keys.filter((k) => !strings[k]);
  if (lang.code !== name.slice(0, -5)) { console.error(`${name}: its "code" should be "${name.slice(0, -5)}"`); process.exitCode = 1; }
  listed.push({ code: name.slice(0, -5), name: String(lang.language || name.slice(0, -5)), done: Math.floor(((keys.length - missing.length) / keys.length) * 100) });
  const unused = Object.keys(strings).filter((k) => !found.has(k));
  // a translation must keep the values of its text
  const values = (s) => [...new Set((s.match(/\{\d+[|}]/g) || []).map((v) => v.slice(1, -1)))].sort().join();
  const broken = keys.filter((k) => strings[k] && values(k) !== values(strings[k]));
  console.log(`${name}: ${keys.length - missing.length} of ${keys.length} translated (${Math.round(((keys.length - missing.length) / keys.length) * 100)}%)` + (unused.length ? `, ${unused.length} no longer used` : '') + (broken.length ? `, ${broken.length} with the wrong {values}` : ''));
  if (broken.length) { for (const k of broken.slice(0, 20)) console.error('  wrong {values}: ' + JSON.stringify(k)); process.exitCode = 1; }
  if (process.argv.includes('--missing')) for (const k of missing) console.log('  ' + JSON.stringify(k));
  if (prune && unused.length && !check) {
    for (const k of unused) delete strings[k];
    fs.writeFileSync(file, JSON.stringify({ ...lang, strings }, null, 1) + '\n');
  }
}

// the list the app shows in Settings: every language file, its own name and how complete it is
{
  const indexFile = path.join(langDir, 'index.json');
  const indexText = JSON.stringify({ languages: listed }, null, 1) + '\n';
  const had = fs.existsSync(indexFile) ? fs.readFileSync(indexFile, 'utf8').replace(/\r\n/g, '\n') : '';
  if (check) { if (had !== indexText) { console.error('src/renderer/lang/index.json is out of date: run  node tools/lang.js'); process.exitCode = 1; } }
  else if (had !== indexText) fs.writeFileSync(indexFile, indexText);
}
