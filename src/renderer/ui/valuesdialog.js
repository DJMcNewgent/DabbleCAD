// Values: the named numbers of a design ("wall = 2"), each with a slider. Change one and every
// size that uses its name follows. This is what someone who opens the design adjusts.
import { h, modal, button, toast, clear } from './dom.js';
import { calcInput } from '../core/expr.js';
import { validName, rangeOf, usesOf } from '../core/values.js';

export function valuesDialog(app) {
  const ed = app.editor;
  const m = modal({ title: 'Values', width: 520 });
  const list = h('div', { class: 'value-list' });
  const note = h('div', { class: 'insp-note' });
  const values = () => (ed.doc.values || []).map((v) => ({ ...v }));

  /** Give the design a new list of values. Returns what could not be worked out. */
  const put = (next, commit = true) => {
    const res = ed.setValues(next, { commit });
    if (commit && res.failed.length) toast(`${res.failed.length} size${res.failed.length === 1 ? '' : 's'} could not be worked out and kept ${res.failed.length === 1 ? 'its' : 'their'} old number`, 'warn', 5000);
    return res;
  };
  const set = (name, value, commit = true) => put(values().map((v) => (v.name.toLowerCase() === name.toLowerCase() ? { ...v, value } : v)), commit);
  const add = (name, value = 10) => {
    if (!validName(name)) { toast('A name is letters, digits and _, starting with a letter, and not a unit such as mm', 'warn', 5000); return false; }
    if (values().some((v) => v.name.toLowerCase() === name.toLowerCase())) { toast('There is a value with that name already', 'warn'); return false; }
    put([...values(), { name, value }]);
    draw();
    return true;
  };
  const remove = (name) => { put(values().filter((v) => v.name !== name)); draw(); };

  function draw() {
    clear(list);
    const all = values(), uses = usesOf(ed.doc.nodes);
    if (!all.length) list.append(h('div', { class: 'insp-note' }, 'No values yet. Add one, such as wall = 2.'));
    for (const v of all) {
      const { min, max, step } = rangeOf(v);
      const range = h('input', { type: 'range', min, max, step, value: v.value, 'aria-label': v.name });
      const num = calcInput(h('input', { class: 'input', type: 'number', step, value: v.value, 'aria-label': v.name }));
      num.dataset.value = v.name;
      range.addEventListener('input', () => { num.value = range.value; set(v.name, parseFloat(range.value), false); });
      range.addEventListener('change', () => { set(v.name, parseFloat(range.value), true); range.blur(); });
      num.addEventListener('change', () => {
        const x = parseFloat(num.value);
        if (!isFinite(x)) { num.value = v.value; return; }
        set(v.name, x, true);
        draw();
      });
      num.addEventListener('keydown', (e) => e.stopPropagation());
      const n = uses[v.name.toLowerCase()] || 0;
      list.append(h('div', { class: 'value-row' },
        h('b', { translate: 'no', title: n ? `Used by ${n} size${n === 1 ? '' : 's'}` : 'Not used by any size yet' }, v.name),
        range, num,
        button({ icon: 'close', cls: 'btn-outline', title: 'Remove this value. Sizes that use it keep the number they have.', onClick: () => remove(v.name) })));
    }
    const count = Object.values(uses).reduce((a, b) => a + b, 0);
    note.textContent = count ? `${count} size${count === 1 ? '' : 's'} in this design follow${count === 1 ? 's' : ''} these values.` : 'To make a size follow a value, select a shape and type the name into a size box in the Shape panel: wall, or a sum such as wall*2 + 1.';
  }

  const nameBox = h('input', { class: 'input', type: 'text', placeholder: 'Name, such as wall', 'aria-label': 'Name', spellcheck: false, maxlength: 24 });
  const valueBox = calcInput(h('input', { class: 'input', type: 'number', value: 2, 'aria-label': 'Value', step: 0.1 }));
  nameBox.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') addBtn.click(); });
  valueBox.addEventListener('keydown', (e) => e.stopPropagation());
  const addBtn = button({ label: 'Add', icon: 'plus', cls: 'btn-outline', onClick: () => { if (add(nameBox.value.trim(), parseFloat(valueBox.value) || 0)) nameBox.value = ''; } });
  draw();
  m.body.append(
    h('div', { class: 'insp-note' }, 'Give a number a name once and use the name in any size box. Change it here and every size that uses it follows. The values are saved with the design, so whoever opens it can make it their own.'),
    list,
    h('div', { class: 'value-add' }, nameBox, h('span', {}, '='), valueBox, addBtn),
    note,
    h('div', { class: 'modal-actions' }, button({ label: 'Done', cls: 'btn-primary', onClick: () => m.close() })));
  m.el.__tool = { values, set, add, remove, draw };
  return m;
}
