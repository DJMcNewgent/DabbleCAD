// Lessons: short walk-throughs for a first visit. Each step says what to do and ticks itself
// off when the design shows it has been done.
import { h, clear, modal, button, toast } from './dom.js';
import { walk } from '../core/doc.js';

const shapes = (ed) => { const out = []; walk(ed.doc.nodes, (n) => { if (n.type === 'shape') out.push(n); }); return out; };
const has = (ed, kind) => shapes(ed).some((n) => n.kind === kind);
const sizeKey = (ed, n) => { const b = ed.bounds([n]); return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map((v) => v.toFixed(2)).join(','); };

export const LESSONS = [
  {
    id: 'first', title: 'Your first shape', about: 'Add a box, resize it and give it a colour.',
    steps: [
      { text: 'Drag a Box from the Basic Shapes on the right onto the workplane (or tap it, then tap the workplane).', done: (ed) => has(ed, 'box') },
      { text: 'Click the box to select it. Handles appear round it.', done: (ed) => ed.selectedNodes().some((n) => n.kind === 'box') },
      { text: 'Drag one of the white corner handles to change its size, or type a size in the Shape panel.', start: (ed, s) => { const n = shapes(ed).find((x) => x.kind === 'box'); s.key = n ? sizeKey(ed, n) : ''; }, done: (ed, s) => { const n = shapes(ed).find((x) => x.kind === 'box'); return !!n && sizeKey(ed, n) !== s.key; } },
      { text: 'Pick a different colour for it in the Shape panel.', start: (ed, s) => { const n = shapes(ed).find((x) => x.kind === 'box'); s.color = n ? n.color : ''; }, done: (ed, s) => { const n = shapes(ed).find((x) => x.kind === 'box'); return !!n && n.color !== s.color; } },
      { text: 'Hold the right mouse button and drag to look round your shape (one finger on a touch screen). That is all there is to it.', manual: true },
    ],
  },
  {
    id: 'hole', title: 'Cut a hole', about: 'Turn one shape into a hole and group it with another.',
    steps: [
      { text: 'Add a Box to the workplane.', done: (ed) => has(ed, 'box') },
      { text: 'Add a Cylinder and drag it so it passes through the box.', done: (ed) => has(ed, 'cylinder') },
      { text: 'Select the cylinder and choose Hole in the Shape panel (or press H).', done: (ed) => shapes(ed).some((n) => n.kind === 'cylinder' && n.hole) },
      { text: 'Select both shapes (Ctrl+A) and press Group (Ctrl+G). The hole is cut out of the box.', done: (ed) => ed.doc.nodes.some((n) => n.type === 'group' && n.children.some((c) => c.hole)) },
      { text: 'Double-click a group to change the shapes inside it, and Ungroup (Ctrl+Shift+G) to take it apart again.', manual: true },
    ],
  },
  {
    id: 'print', title: 'Get it ready to print', about: 'Lay it flat, check it and save a file for your printer.',
    steps: [
      { text: 'Add any shape, or open one of your designs.', done: (ed) => ed.doc.nodes.length > 0 },
      { text: 'Open More tools and choose Lay flat, then click the face that should sit on the printer bed.', start: (_ed, s, app) => { s.count = app.used.layflat || 0; }, done: (_ed, s, app) => (app.used.layflat || 0) > s.count },
      { text: 'Choose Print check in the top bar to look for thin walls and overhangs.', manual: true },
      { text: 'Choose Download to save an STL or 3MF file, or Open in slicer to send it straight to your slicing program.', manual: true },
    ],
  },
];

/** The small panel that walks through one lesson. */
export class Coach {
  constructor(app) {
    this.app = app;
    this.lesson = null;
    this.at = 0;
    this.el = h('div', { class: 'coach', role: 'status', 'aria-live': 'polite' });
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    app.viewEl.append(this.el);
    const check = () => this.check();
    for (const ev of ['doc', 'selection', 'history', 'tool', 'transform']) app.editor.on(ev, check);
  }

  start(id) {
    this._settle();
    this.lesson = LESSONS.find((l) => l.id === id) || null;
    this.at = 0;
    this.scratch = {};
    if (this.lesson && this.app.setViewMode && this.app.viewMode !== 'design') this.app.setViewMode('design');
    this._begin();
    this.render();
    this.check();
  }

  stop() { this._settle(); this.lesson = null; this.render(); }

  /** Drop a tick that is still waiting to move on, so a step is never passed twice. */
  _settle() { clearTimeout(this._timer); this._timer = null; this._checking = false; this.el.classList.remove('done'); }

  _begin() {
    const step = this.lesson && this.lesson.steps[this.at];
    this.scratch = {};
    if (step && step.start) step.start(this.app.editor, this.scratch, this.app);
  }

  next() {
    if (!this.lesson) return;
    this._settle();
    this.at += 1;
    if (this.at >= this.lesson.steps.length) {
      const title = this.lesson.title;
      this.stop();
      toast(`Lesson finished: ${title}`, 'info', 4000);
      return;
    }
    this._begin();
    this.render();
    this.check();
  }

  check() {
    if (!this.lesson || this._checking) return;
    const step = this.lesson.steps[this.at];
    if (!step || step.manual || !step.done) return;
    let ok = false;
    try { ok = !!step.done(this.app.editor, this.scratch, this.app); } catch { ok = false; }
    if (!ok) return;
    // a short pause, so the tick is seen before the next step replaces it
    this._checking = true;
    this.el.classList.add('done');
    this._timer = setTimeout(() => { this.next(); }, this.app.settings && this.app.settings.smoke ? 0 : 700);
  }

  render() {
    const el = clear(this.el);
    el.classList.toggle('open', !!this.lesson);
    if (!this.lesson) return;
    const step = this.lesson.steps[this.at], n = this.lesson.steps.length;
    el.append(
      h('div', { class: 'coach-head' }, h('b', {}, this.lesson.title), h('span', { class: 'coach-count' }, `Step ${this.at + 1} of ${n}`),
        button({ icon: 'close', title: 'Stop the lesson', cls: 'btn-ghost', onClick: () => this.stop() })),
      h('div', { class: 'coach-text' }, step.text),
      h('div', { class: 'coach-actions' },
        step.manual ? button({ label: this.at === n - 1 ? 'Finish' : 'Next', cls: 'btn-primary', onClick: () => this.next() })
          : button({ label: 'Skip this step', cls: 'btn-outline', onClick: () => this.next() })));
  }
}

export function lessonsDialog(app) {
  const m = modal({ title: 'Lessons', width: 460 });
  m.body.append(
    h('div', { class: 'insp-note' }, 'Short walk-throughs that follow along as you work. Each one takes a minute or two and can be stopped at any time.'),
    ...LESSONS.map((l) => {
      const row = h('button', { class: 'lesson-row', type: 'button' }, h('b', {}, l.title), h('span', {}, l.about));
      row.dataset.lesson = l.id;
      row.addEventListener('click', () => { m.close(); app.coach.start(l.id); });
      return row;
    }));
  return m;
}
