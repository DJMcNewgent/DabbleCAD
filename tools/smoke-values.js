// Named values: a number with a name, used in size boxes; the sizes follow when it changes.
//   node tools/run.js --smoke=tools/smoke-values.js [--shots=<folder>]
const app = window.dabble, ed = app.editor;
const lib = window.dabbleLib;
const { expr: EX, values: VA, valuesui: VU } = lib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const reset = () => { ed.selectAll(); ed.deleteSelection(); };
const closeModals = () => document.querySelectorAll('.modal-backdrop').forEach((b) => b.remove());
const shot = async (name) => { if (window.__shotDir) { await wait(300); await window.dabbleNative.smokeShot(window.__shotDir + '/' + name + '.png'); } };
/** Type into a number box of the Shape panel, as a person would. */
const type = (input, text) => { input.focus(); input.value = text; input.dispatchEvent(new Event('change', { bubbles: true })); };
const box = (label) => [...document.querySelectorAll('.insp-section .param')].find((p) => p.querySelector('label') && p.querySelector('label').textContent.replace('ƒ', '').trim() === label);
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);

// ---------------------------------------------------------------- 1. the calculator knows names
{
  check('plain-sum-unchanged', near(EX.evaluate('25.4*2').value, 50.8) && EX.evaluate('25.4*2').names.length === 0);
  check('unit-unchanged', near(EX.evaluate('1/4in').value, 6.35) && EX.evaluate('2 cm').unit === true);
  check('unknown-name-is-no-sum', EX.evaluate('wall*2') === null);
  const r = EX.evaluate('wall*2 + gap_1', { wall: 2, gap_1: 0.5 });
  check('names-in-a-sum', r && near(r.value, 4.5) && r.names.join() === 'wall,gap_1', r);
  check('names-any-case', near(EX.evaluate('Wall + 1', { wall: 2 }).value, 3));
  check('functions-still-work', near(EX.evaluate('max(wall; 5)', { wall: 2 }).value, 5) && near(EX.evaluate('sqrt(16)').value, 4));
  check('name-beside-a-unit', near(EX.evaluate('1in + wall', { wall: 2 }).value, 27.4));
  check('valid-names', VA.validName('wall') && VA.validName('gap_2') && !VA.validName('2x') && !VA.validName('mm') && !VA.validName('sqrt') && !VA.validName('pi') && !VA.validName('my name') && !VA.validName(''));
}

// ---------------------------------------------------------------- 2. a size follows a value
{
  ed.setValues([{ name: 'wall', value: 2 }, { name: 'len', value: 40 }]);
  check('scope-set', near(EX.evaluate('wall*3').value, 6));
  const n = add('box');
  ed.select([n.id]); await wait(100);
  type(box('Width (mm)').querySelector('input.input'), 'len');
  await wait(100);
  let size = ed.shapeSize(ed.node(n.id));
  check('typed-name-sets-size', near(size[0], 40, 1e-6), size);
  check('link-kept', ed.node(n.id).links && ed.node(n.id).links['s:0'] === 'len', ed.node(n.id).links);
  check('link-marked', !!box('Width (mm)').querySelector('.param-link') && box('Width (mm)').querySelector('input.input').classList.contains('linked'));
  type(box('Height (mm)').querySelector('input.input'), 'wall*3 + 1');
  await wait(100);
  check('sum-sets-size', near(ed.shapeSize(ed.node(n.id))[2], 7, 1e-6), ed.shapeSize(ed.node(n.id)));
  // change the values: the sizes follow, the rest stays
  const res = ed.setValues([{ name: 'wall', value: 3 }, { name: 'len', value: 55 }]);
  size = ed.shapeSize(ed.node(n.id));
  out.followed = size.map((v) => +v.toFixed(3));
  check('sizes-follow', res.changed === 2 && near(size[0], 55, 1e-6) && near(size[1], 20, 1e-6) && near(size[2], 10, 1e-6), [res, size]);
  check('still-on-the-plate', near(ed.bounds([ed.node(n.id)]).min.z, 0, 1e-6));
  ed.undo();
  check('undo-brings-values-back', ed.doc.values.find((v) => v.name === 'wall').value === 2 && near(ed.shapeSize(ed.node(n.id))[0], 40, 1e-6) && near(EX.evaluate('wall').value, 2), ed.doc.values);
  ed.redo();
  check('redo', ed.doc.values.find((v) => v.name === 'wall').value === 3 && near(ed.shapeSize(ed.node(n.id))[0], 55, 1e-6));
  // a plain number unlinks
  ed.select([n.id]); await wait(100);
  type(box('Width (mm)').querySelector('input.input'), '33');
  await wait(100);
  check('number-unlinks', near(ed.shapeSize(ed.node(n.id))[0], 33, 1e-6) && !(ed.node(n.id).links && 's:0' in ed.node(n.id).links) && ed.node(n.id).links['s:2'] === 'wall*3 + 1', ed.node(n.id).links);
  ed.setValues([{ name: 'wall', value: 3 }, { name: 'len', value: 70 }]);
  check('unlinked-stays', near(ed.shapeSize(ed.node(n.id))[0], 33, 1e-6));
  reset();
}

// ---------------------------------------------------------------- 3. settings of a shape, and shapes inside a group
{
  ed.setValues([{ name: 'wall', value: 2 }, { name: 'd', value: 30 }]);
  const tube = add('tube');
  ed.select([tube.id]); await wait(100);
  const wallRow = [...document.querySelectorAll('.insp-section .param')].find((p) => /wall/i.test(p.querySelector('label')?.textContent || ''));
  check('tube-has-wall-box', !!wallRow, [...document.querySelectorAll('.insp-section .param label')].map((l) => l.textContent));
  if (wallRow) {
    type(wallRow.querySelector('input.input'), 'wall');
    await wait(100);
    const links = ed.node(tube.id).links || {};
    const key = Object.keys(links)[0];
    out.tubeLink = links;
    check('setting-linked', !!key && /^[pr]:/.test(key) && links[key] === 'wall', links);
    const before = ed.node(tube.id).params[key.slice(2)];
    ed.setValues([{ name: 'wall', value: 4 }, { name: 'd', value: 30 }]);
    const after = ed.node(tube.id).params[key.slice(2)];
    check('setting-follows', near(after, before * 2, 1e-6), [before, after]);
  }
  type(box('Diameter (mm)').querySelector('input.input'), 'd');
  await wait(100);
  check('diameter-linked', ed.node(tube.id).links.d === 'd' && near(ed.shapeSize(ed.node(tube.id))[0], 30, 0.5), [ed.node(tube.id).links, ed.shapeSize(ed.node(tube.id))]);
  // grouped, the shape inside still follows
  const b = add('box', 60, 0);
  ed.select([tube.id, b.id]); await ed.group('union');
  const g = ed.selectedNodes()[0];
  ed.setValues([{ name: 'wall', value: 4 }, { name: 'd', value: 44 }]);
  const g2 = ed.node(g.id), kid = g2.children.find((c) => c.kind === 'tube');
  const kidWidth = 20 * Math.hypot(kid.matrix[0], kid.matrix[1], kid.matrix[2]);
  check('inside-group-follows', near(kidWidth, 44, 1e-6), kidWidth);
  // a sum that cannot be worked out any more leaves the size alone, and says so
  const res = ed.setValues([{ name: 'wall', value: 4 }]);
  check('missing-value-reported', res.failed.length === 1 && res.failed[0].formula === 'd', res);
  reset();
}

// ---------------------------------------------------------------- 4. saved with the design; the dialog
{
  ed.setValues([{ name: 'wall', value: 2, min: 1, max: 6 }]);
  const n = add('box');
  ed.select([n.id]); await wait(100);
  type(box('Length (mm)').querySelector('input.input'), 'wall*10');
  await wait(100);
  const text = lib.doc.serializeDoc(ed.doc), back = lib.doc.deserializeDoc(text);
  check('saved-and-read', back.values.length === 1 && back.values[0].name === 'wall' && back.values[0].max === 6 && back.nodes[0].links['s:1'] === 'wall*10', [back.values, back.nodes[0].links]);
  check('old-files-read', lib.doc.deserializeDoc(JSON.stringify({ app: 'DabbleCAD', version: 1, name: 'x', nodes: [] })).values.length === 0);
  check('uses-counted', VA.usesOf(ed.doc.nodes).wall === 1, VA.usesOf(ed.doc.nodes));

  const m = VU.valuesDialog(app), t = m.el.__tool;
  check('dialog-lists', m.el.querySelectorAll('.value-row').length === 1 && m.el.querySelector('.value-row input[type=range]').max === '6');
  t.set('wall', 3);
  check('dialog-changes', near(ed.shapeSize(ed.node(n.id))[1], 30, 1e-6), ed.shapeSize(ed.node(n.id)));
  // dragging the slider follows live and makes one undo step at the end
  const range = m.el.querySelector('.value-row input[type=range]');
  const steps = ed.history.index ?? ed.history.pos ?? null;
  range.value = 4; range.dispatchEvent(new Event('input', { bubbles: true }));
  check('slider-live', near(ed.shapeSize(ed.node(n.id))[1], 40, 1e-6));
  range.value = 5; range.dispatchEvent(new Event('input', { bubbles: true }));
  range.dispatchEvent(new Event('change', { bubbles: true }));
  check('slider-done', near(ed.shapeSize(ed.node(n.id))[1], 50, 1e-6));
  ed.undo();
  check('slider-one-undo', near(ed.shapeSize(ed.node(n.id))[1], 30, 1e-6), ed.shapeSize(ed.node(n.id))[1]);
  check('dialog-add', t.add('gap', 0.3) === true && ed.doc.values.length === 2 && t.add('gap', 1) === false && t.add('mm', 1) === false);
  await shot('values-dialog');
  t.remove('gap');
  check('dialog-remove', ed.doc.values.length === 1);
  check('in-menu', app.moreToolItems().some((i) => i.label === 'Values…'));
  closeModals();
  ed.setValues([]);
  reset();
}

return { out, fails };
