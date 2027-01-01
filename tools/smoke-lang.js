// Interface languages: the page changes language at once and changes back, a text with no
// translation stays in English, texts with values in them are matched, a translator's own file
// loads without a build, and the languages that come with the app are complete and well formed.
//   node tools/run.js --smoke=tools/smoke-lang.js [--shots=<folder>]
const app = window.dabble, ed = app.editor, vp = app.viewport;
const lib = window.dabbleLib;
const { i18n } = lib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const out = {}; const fails = [];
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const reset = () => { ed.selectAll(); ed.deleteSelection(); };
const shot = async (name) => { if (window.__shotDir) { vp.renderNow(); await wait(500); await window.dabbleNative.smokeShot(window.__shotDir + '/' + name + '.png'); } };
const el = (tag, props, ...kids) => { const e = document.createElement(tag); Object.assign(e, props || {}); e.append(...kids); return e; };
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);
reset();

const label = (text) => [...document.querySelectorAll('.btn-label')].find((b) => b.textContent === text);
const tile = (text) => [...document.querySelectorAll('.shape-name, .shape-tile span, .shape-card span')].find((b) => b.textContent === text) || [...app.shapes.grid.querySelectorAll('*')].find((b) => !b.children.length && b.textContent === text);
const search = app.shapes.search;

// ---------------------------------------------------------------- 1. English is the text in the code
{
  check('starts-english', i18n.language() === 'en' && document.documentElement.lang === 'en', i18n.language());
  check('english-untouched', !!label('Group') && search.placeholder === 'Search shapes' && !!tile('Box'));
  const list = i18n.languages();
  out.languages = list.map((l) => l.code + ':' + l.done);
  check('languages-listed', list[0].code === 'en' && ['es', 'ru', 'de', 'fr', 'tr', 'it'].every((c) => list.some((l) => l.code === c)), out.languages);
}

// ---------------------------------------------------------------- 2. a translator's own file, loaded without a build
const TEST = {
  language: 'Prueba', code: 'xx',
  strings: {
    Group: 'Agrupar', 'Search shapes': 'Buscar formas', Box: 'Caja', Cone: 'Cono', Settings: 'Ajustes', 'Base Radius': 'Radio de la base',
    Hole: 'Hueco', Solid: 'Sólido', Workplane: 'Plano de trabajo', Top: 'Arriba', Language: 'Idioma', Shape: 'Forma',
    'filled {0} hole{1}': 'se {1|rellenó|rellenaron} {0} hueco{1||s}', 'Step {0} of {1}': 'Paso {0} de {1}', '{0} mm wide': '{0} mm de ancho',
    'Deleted {0} shape{1} (Ctrl+Z brings them back)': '{0} forma{1||s} {1|borrada|borradas} (Ctrl+Z para recuperar)',
    'Use DabbleCAD in {0}?': '¿Usar DabbleCAD en {0}?',
    Ungroup: '', // empty: stays in English
    'Not in the app at all': 'Nada',
  },
};
{
  let threw = 0;
  for (const bad of ['not json', '{"code":"xx"}', JSON.stringify({ code: 'en', strings: { a: 'b' } }), JSON.stringify({ code: '', strings: { a: 'b' } }), JSON.stringify({ code: 'xx', strings: {} })]) {
    try { i18n.addLanguageFile(bad); } catch (err) { if (err.message.length > 10) threw += 1; }
  }
  check('bad-files-refused', threw === 5, threw);
  const code = i18n.addLanguageFile(JSON.stringify(TEST));
  check('file-added', code === 'xx' && i18n.languages().some((l) => l.code === 'xx' && l.custom && l.name === 'Prueba'), i18n.languages().map((l) => l.code));

  const got = await app.setLanguage('xx');
  check('switched', got === 'xx' && i18n.language() === 'xx' && document.documentElement.lang === 'xx' && app.settings.language === 'xx', [got, app.settings.language]);
  // what was already on the page changed at once: words, tooltips, placeholders
  check('page-words', !!label('Agrupar') && !label('Group') && !!tile('Caja') && !tile('Box'));
  check('page-placeholder', search.placeholder === 'Buscar formas', search.placeholder);
  check('page-tooltip', [...document.querySelectorAll('[title]')].some((b) => b.title === 'Ajustes') && ![...document.querySelectorAll('[title]')].some((b) => b.title === 'Settings'));
  // no translation, or an empty one: English stays
  check('fallback', !!label('Ungroup') && !!label('Mirror'));
  // what is built afterwards is in the language too
  const cone = add('cone'); ed.select([cone.id]); await wait(30);
  const labels = [...app.inspector.host.querySelectorAll('.param label')].map((l) => l.textContent.trim());
  check('new-panel', labels.includes('Radio de la base') && !labels.includes('Base Radius'), labels);
  check('new-panel-buttons', [...app.inspector.host.querySelectorAll('.kind-btn')].map((b) => b.textContent.trim()).join() === 'Sólido,Hueco', [...app.inspector.host.querySelectorAll('.kind-btn')].map((b) => b.textContent));
  await shot('lang-test');

  // text put on the page in every way the app does it
  const host = el('div'); document.body.append(host);
  const a = el('span'); a.textContent = 'Settings'; host.append(a);
  const b = el('span', {}, 'filled 3 holes'), b1 = el('span', {}, 'filled 1 hole'), c = el('span', {}, '  Step 2 of 7 '), d = el('span', {}, 'Box');
  d.setAttribute('translate', 'no');
  const e = el('input', { placeholder: 'Search shapes' }), f = el('textarea'); f.value = 'Box'; f.textContent = 'Box';
  const sel = el('select', {}, el('option', {}, 'Top'), el('option', { value: 'b' }, 'Box'));
  host.append(b, b1, c, d, e, f, sel);
  await wait(20);
  check('set-text', a.textContent === 'Ajustes', a.textContent);
  check('values-many', b.textContent === 'se rellenaron 3 huecos', b.textContent);
  check('values-one', b1.textContent === 'se rellenó 1 hueco', b1.textContent);
  check('values-spaces-kept', c.textContent === '  Paso 2 de 7 ', c.textContent);
  check('marked-untranslated', d.textContent === 'Box');
  check('placeholder-new', e.placeholder === 'Buscar formas');
  check('typed-text-untouched', f.value === 'Box' && f.textContent === 'Box');
  // a choice keeps the value the code compares with
  check('option-value', sel.options[0].textContent === 'Arriba' && sel.options[0].value === 'Top' && sel.options[1].textContent === 'Caja' && sel.options[1].value === 'b', [sel.options[0].textContent, sel.options[0].value]);
  // text changed in place: the new English is translated, not the old translation
  a.textContent = 'Group'; b.firstChild.data = 'Step 9 of 9'; e.placeholder = 'Settings';
  await wait(20);
  check('changed-in-place', a.textContent === 'Agrupar' && b.textContent === 'Paso 9 de 9' && e.placeholder === 'Ajustes', [a.textContent, b.textContent, e.placeholder]);
  check('original', i18n.original(a) === 'Group' && i18n.original(b) === 'Step 9 of 9' && i18n.original(d) === 'Box');
  // text for canvases and file windows
  check('t', i18n.t('Workplane') === 'Plano de trabajo' && i18n.t('{0} mm wide', 200) === '200 mm de ancho' && i18n.t('No such text') === 'No such text' && i18n.t('{0} of {1} nothing', 1, 2) === '1 of 2 nothing');
  check('t-one-many', i18n.t('Deleted {0} shape{1} (Ctrl+Z brings them back)', 1, '') === '1 forma borrada (Ctrl+Z para recuperar)' && i18n.t('Deleted {0} shape{1} (Ctrl+Z brings them back)', 4, 's') === '4 formas borradas (Ctrl+Z para recuperar)');
  // a message the app shows itself
  ed.select([cone.id]); ed.deleteSelection(); await wait(60);
  const toasts = [...document.querySelectorAll('.toast')].map((x) => x.textContent);
  out.toasts = toasts;

  // the Settings window offers the languages and the two things a translator needs
  lib.dialogs.settingsDialog(app); await wait(250);
  const set = document.querySelector('.modal select[translate="no"]');
  check('settings-select', !!set && set.value === 'xx' && [...set.options].some((o) => o.value === 'ru' && /Русский/.test(o.textContent)) && [...set.options].some((o) => o.textContent === 'English'), set && [...set.options].map((o) => o.textContent));
  check('settings-title', document.querySelector('.modal-title').textContent === 'Ajustes' && [...document.querySelectorAll('.modal h4')].some((x) => x.textContent === 'Idioma'));
  check('settings-buttons', [...document.querySelectorAll('.modal .btn-label')].filter((x) => /Save the file to translate|Add a language file…|Remove/.test(x.textContent)).length === 3);
  await shot('lang-settings');
  document.querySelector('.modal-head .btn').click();

  // the file a translator carries on with: every text, with what this language already has
  const tpl = JSON.parse(await i18n.templateFor('xx'));
  const n = Object.keys(tpl.strings).length;
  out.texts = n;
  check('template', n > 2500 && tpl.code === 'xx' && tpl.strings.Group === 'Agrupar' && tpl.strings.Mirror === '' && !('Not in the app at all' in tpl.strings) && typeof tpl.help === 'string', [n, tpl.code]);
  const blank = JSON.parse(await i18n.templateFor('en'));
  check('template-blank', Object.keys(blank.strings).length === n && Object.values(blank.strings).every((v) => v === ''));

  // back to English: everything as it was
  await app.setLanguage('en');
  check('back-to-english', i18n.language() === 'en' && !!label('Group') && !label('Agrupar') && search.placeholder === 'Search shapes' && !!tile('Box') && a.textContent === 'Group' && b.textContent === 'Step 9 of 9' && sel.options[0].textContent === 'Top' && sel.options[0].value === 'Top' && app.settings.language === 'en', [a.textContent, b.textContent, sel.options[0].textContent]);
  // and English costs nothing: text put on the page is left alone
  const g = el('span', {}, 'Settings'); host.append(g); await wait(20);
  check('english-idle', g.textContent === 'Settings');
  host.remove();
  i18n.removeLanguageFile('xx');
  check('file-removed', !i18n.languages().some((l) => l.code === 'xx') && (await i18n.setLanguage('xx')) === 'en');
}

// ---------------------------------------------------------------- 3. the languages that come with the app
{
  const template = JSON.parse(await i18n.templateFor('en'));
  const keys = Object.keys(template.strings);
  const values = (s) => [...new Set((s.match(/\{\d+[|}]/g) || []).map((v) => v.slice(1, -1)))].sort().join();
  out.bundled = {};
  // How many buttons of the bars are past the edge, in English, at this width and at narrower ones (the bars
  // scroll sideways when they must). A language may not push any more of them over than English does.
  const rootEl = document.getElementById('app'), edge = () => rootEl.getBoundingClientRect().right;
  const offNow = () => [...document.querySelectorAll('.topbar .btn, .toolbar .btn, .workspace-bar .ws-tab')].filter((b) => b.offsetParent && b.getBoundingClientRect().right > edge() + 1).map((b) => b.title.slice(0, 24));
  const WIDTHS = [1240, 1100, 1030].filter((w) => w < window.innerWidth);
  const settle = async (most) => { let cut = null; for (let i = 0; i < 30; i++) { await wait(100); cut = offNow(); if (cut.length <= most) break; } return cut; };
  const english = { 0: offNow().length };
  for (const width of WIDTHS) { rootEl.style.width = width + 'px'; english[width] = (await settle(0)).length; }
  rootEl.style.width = ''; await wait(400);
  out.offInEnglish = english;
  // a saved G-code file is the same in every language: a controller can take a letter outside plain ASCII as a command
  const cnc = app.cnc, laserLib = lib.laser;
  const gcodeNow = () => { try { return cnc.gcode(true).text; } catch (err) { return 'failed: ' + err.message; } };
  const plate = laserLib.model.makeRect(0, 50, 50, 100, 60);
  cnc.add([plate]); cnc.select([plate.id]); cnc.addToolpath('pocket');
  const gcodeEnglish = gcodeNow();
  out.gcode = { lines: gcodeEnglish.split('\n').length, plain: !/[^\x09\x0a\x0d\x20-\x7e]/.test(gcodeEnglish) };
  check('gcode-made', out.gcode.lines > 20 && /G1 /.test(gcodeEnglish), gcodeEnglish.slice(0, 200));
  check('gcode-plain', out.gcode.plain, (gcodeEnglish.match(/.*[^\x09\x0a\x0d\x20-\x7e].*/g) || []).slice(0, 5));
  for (const lang of i18n.languages().filter((l) => l.code !== 'en')) {
    const file = JSON.parse(await i18n.templateFor(lang.code));
    const done = keys.filter((k) => file.strings[k]).length;
    const broken = keys.filter((k) => file.strings[k] && values(k) !== values(file.strings[k]));
    out.bundled[lang.code] = { name: lang.name, done: Math.round((done / keys.length) * 100) };
    check('bundled-complete-' + lang.code, done / keys.length > 0.97 && lang.done >= 97, out.bundled[lang.code]);
    check('bundled-values-' + lang.code, broken.length === 0, broken.slice(0, 5));
    const got = await app.setLanguage(lang.code);
    await wait(60);
    const group = app.btn.group.querySelector('.btn-label').textContent, searchSaid = search.placeholder;
    check('bundled-shows-' + lang.code, got === lang.code && group !== 'Group' && group === file.strings.Group && searchSaid === file.strings['Search shapes'] && document.documentElement.lang === lang.code, [got, group, searchSaid]);
    out.bundled[lang.code].group = group;
    check('gcode-same-' + lang.code, gcodeNow() === gcodeEnglish);
    // the whole window still fits: nothing in the top bars is pushed off the screen
    // ...in a wide window and in narrower ones: where the words do not fit, the bars keep the pictures
    const narrow = {};
    for (const width of WIDTHS) {
      rootEl.style.width = width + 'px';
      // (the bars fit themselves on the next frame, and a frame of the 3D view can take a while to draw)
      const cut = await settle(english[width]);
      if (cut.length > english[width]) narrow[width] = cut;
    }
    rootEl.style.width = ''; await wait(400);
    check('bundled-fits-narrow-' + lang.code, Object.keys(narrow).length === 0, narrow);
    const off = (await settle(english[0])).length;
    out.bundled[lang.code].offScreen = off;
    const grid = document.querySelector('.shape-grid');
    check('bundled-fits-' + lang.code, off <= english[0] && grid.scrollWidth <= grid.clientWidth + 1, [off, grid.scrollWidth, grid.clientWidth]);
    const cone = add('cone'); ed.select([cone.id]); await wait(60);
    await shot('lang-' + lang.code);
    lib.dialogs.settingsDialog(app); await wait(250);
    await shot('lang-' + lang.code + '-settings');
    document.querySelector('.modal-head .btn').click();
    reset();
  }
  // asked once, in the person's own language, with either answer remembered
  await app.setLanguage('en');
  await app.offerLanguage('es'); await wait(80);
  const ask = document.querySelector('.modal');
  check('offer', !!ask && ask.getAttribute('translate') === 'no' && /Español/.test(ask.textContent) && /English/.test(ask.textContent) && !/Use DabbleCAD in/.test(ask.textContent), ask && ask.textContent);
  await shot('lang-offer');
  if (ask) ask.querySelector('.btn-primary').click();
  await wait(300);
  check('offer-yes', i18n.language() === 'es' && app.settings.language === 'es' && !document.querySelector('.modal'), i18n.language());
  await app.setLanguage('en');
  check('ends-english', i18n.language() === 'en' && !!label('Group'));
}

reset();
return { out, fails };
