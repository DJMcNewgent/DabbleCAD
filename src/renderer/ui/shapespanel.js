// Right-hand shape library: categories, search, drag-or-click placement, saved creations.
import { h, clear, icon, button, toast } from './dom.js';
import { CATALOG, CATEGORIES, nodeFromCatalog } from '../core/shapes.js';
import { serializeDoc, deserializeDoc, makeGroup, cloneNode, uid, walk } from '../core/doc.js';
import { ensureFont } from '../core/fonts.js';
import { thumbnail, dropThumbnail } from '../view/thumbs.js';
import { isIOS } from '../platform.js';

const STORE_KEY = 'dabble.creations';
const FAV_KEY = 'dabble.favourites';

/** The shapes that were starred, in the order they were starred (ids of shapes in the library or in Your Creations). */
function loadFavourites() {
  try { const raw = JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string') : []; } catch { return []; }
}

function loadCreations() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    return raw.map((c) => ({ id: c.id, name: c.name, cat: 'mine', color: '#888', node: deserializeDoc(c.doc).nodes[0] }));
  } catch { return []; }
}

function saveCreations(list) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list.map((c) => ({ id: c.id, name: c.name, doc: serializeDoc({ name: c.name, nodes: [c.node], workplane: {}, notes: [] }) }))));
  } catch { toast('Could not save: storage is full', 'error'); }
}

export class ShapesPanel {
  constructor(editor, host, app) {
    this.editor = editor;
    this.app = app;
    this.query = '';
    this.creations = loadCreations();
    this.favourites = loadFavourites();
    // someone who has starred shapes finds them first
    this.category = this.entriesOf('fav').length ? 'fav' : 'basic';
    // saved creations can use installed fonts: load those before anything is built from them, or the text is cached in the fallback font
    this.fontsReady = (async () => {
      const names = new Set();
      walk(this.creations.map((c) => c.node).filter(Boolean), (n) => { if (n.kind === 'text' && n.params && n.params.font) names.add(n.params.font); });
      for (const name of names) { try { await ensureFont(name); } catch { /* falls back to the built-in font */ } }
    })();

    this.tools = {};
    const tool = (id, label, ic, title) => {
      const b = h('button', { class: 'side-tool', type: 'button', title }, icon(ic, 22), label);
      b.addEventListener('click', () => { editor.setTool(id); b.blur(); });
      this.tools[id] = b;
      return b;
    };
    this.select = h('select', { class: 'select', title: 'Shape category' }, [{ id: 'fav', name: 'Favourites' }, ...CATEGORIES].map((c) => h('option', { value: c.id }, c.name)));
    this.select.value = this.category;
    this.select.addEventListener('change', () => { this.category = this.select.value; this.select.blur(); this.render(); });
    this.search = h('input', { class: 'input', type: 'search', placeholder: 'Search shapes' });
    this.search.addEventListener('input', () => { this.query = this.search.value.trim().toLowerCase(); this.render(); });
    this.search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { this.search.value = ''; this.query = ''; this.search.blur(); this.render(); } });
    this.grid = h('div', { class: 'shape-grid' });
    host.append(
      h('div', { class: 'side-tools' },
        tool('workplane', 'Workplane', 'workplane', 'Workplane (W): click a face to build on it, click empty space to reset'),
        tool('ruler', 'Ruler', 'ruler', 'Ruler (R): click the workplane to place a ruler'),
        tool('note', 'Notes', 'note', 'Notes (N): click to pin a note')),
      h('div', { class: 'side-filter' }, this.select),
      h('div', { class: 'side-search' }, icon('search', 15), this.search),
      this.grid,
      h('div', { class: 'side-foot' },
        button({ label: 'Import', icon: 'import', cls: 'btn-outline', title: 'Import STL, STEP, OBJ, GLB, 3MF, SVG or an image', onClick: () => app.importDialog() }),
        button({ label: 'Save shape', icon: 'star', cls: 'btn-outline', title: 'Save the selection to Your Creations', onClick: () => this.saveCreation() })));
    editor.on('tool', () => {
      for (const [id, b] of Object.entries(this.tools)) b.classList.toggle('active', editor.tool === id);
      // the shape that was picked stays lit until it has been placed
      if (editor.tool !== 'place' && this.armed) { this.armed.classList.remove('armed'); this.armed = null; }
    });
    this.render();
  }

  /** The shapes of one category. Favourites are the starred shapes that still exist, in the order they were starred. */
  entriesOf(category) {
    const all = [...CATALOG, ...this.creations];
    if (category === 'fav') return this.favourites.map((id) => all.find((e) => e.id === id)).filter(Boolean);
    return category === 'all' ? all : all.filter((e) => e.cat === category);
  }

  isFavourite(id) { return this.favourites.includes(id); }

  /** Star a shape, or take its star away. Starred shapes are listed under Favourites. */
  toggleFavourite(id) {
    this.favourites = this.isFavourite(id) ? this.favourites.filter((x) => x !== id) : [...this.favourites, id];
    try { localStorage.setItem(FAV_KEY, JSON.stringify(this.favourites)); } catch { toast('Could not save: storage is full', 'error'); }
    this.render();
    return this.isFavourite(id);
  }

  entries() {
    const all = [...CATALOG, ...this.creations];
    let list = this.entriesOf(this.category);
    if (this.query) list = all.filter((e) => e.name.toLowerCase().includes(this.query) || e.kind === this.query || (e.keywords || '').split(' ').some((w) => w.startsWith(this.query)));
    return list;
  }

  render() {
    clear(this.grid);
    const list = this.entries();
    if (!list.length) {
      this.grid.append(h('div', { class: 'side-empty' }, this.category === 'mine' && !this.query
        ? 'Select something in your design and press “Save shape” to keep it here for reuse.'
        : this.category === 'fav' && !this.query ? 'Press the star on a shape to keep it here, so the shapes you use most are quick to find.' : 'No shapes match.'));
      return;
    }
    for (const entry of list) this.grid.append(this._tile(entry));
  }

  _tile(entry) {
    const img = h('img', { alt: '', draggable: false });
    img.style.visibility = 'hidden';
    thumbnail(entry.id, () => {
      const n = nodeFromCatalog(entry);
      return n;
    }).then((url) => { if (url) { img.src = url; img.style.visibility = ''; } });
    const tile = h('div', { class: 'shape-tile', role: 'button', tabindex: '0', 'aria-label': entry.name, title: entry.special === 'relief' ? 'Picture relief: turn a photo into a lithophane or a raised relief' : entry.special === 'scribble' ? 'Scribble: draw your own shape' : entry.special === 'sketch' ? 'Sketch: draw an exact outline with typed sizes, then pull it into 3D' : `${entry.name}: drag onto the workplane, or click then click to place` }, img, h('span', {}, entry.name));
    const starred = this.isFavourite(entry.id);
    const star = h('button', { class: 'shape-fav' + (starred ? ' on' : ''), type: 'button', 'aria-pressed': starred ? 'true' : 'false', title: starred ? 'Remove from Favourites' : 'Add to Favourites' }, icon('star', 13));
    star.addEventListener('pointerdown', (e) => e.stopPropagation());
    star.addEventListener('keydown', (e) => e.stopPropagation());
    star.addEventListener('click', (e) => { e.stopPropagation(); this.toggleFavourite(entry.id); });
    tile.append(star);
    if (entry.cat === 'mine') {
      const del = h('button', { class: 'shape-del', type: 'button', title: 'Remove from Your Creations' }, '×');
      del.addEventListener('pointerdown', (e) => e.stopPropagation());
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        this.creations = this.creations.filter((c) => c.id !== entry.id);
        saveCreations(this.creations);
        dropThumbnail(entry.id);
        this.render();
      });
      tile.append(del);
    }
    // keyboard: Enter or Space drops the shape in the middle of the view
    tile.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation();
      if (entry.special === 'sketch') this.app.openSketch(null);
      else if (entry.special === 'relief') this.app.openRelief();
      else if (entry.special === 'scribble') this.app.openScribble(null);
      else this.editor.addAtViewCenter(nodeFromCatalog(entry));
    });
    tile.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      if (entry.special === 'scribble' || entry.special === 'sketch' || entry.special === 'relief') {
        const upOnce = () => { window.removeEventListener('pointerup', upOnce); if (entry.special === 'sketch') this.app.openSketch(null); else if (entry.special === 'relief') this.app.openRelief(); else this.app.openScribble(null); };
        window.addEventListener('pointerup', upOnce);
        // a finger that scrolls the list is taken over by the list: that was not a tap
        window.addEventListener('pointercancel', () => window.removeEventListener('pointerup', upOnce), { once: true });
        return;
      }
      // (an Apple Pencil scrolls a list like a finger does)
      const sx = e.clientX, sy = e.clientY, touch = e.pointerType === 'touch' || (isIOS && e.pointerType === 'pen');
      const move = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (Math.hypot(dx, dy) < 6) return;
        stop();
        // a finger moving up or down scrolls the list; sideways it drags the shape out
        if (touch && Math.abs(dy) > Math.abs(dx)) return;
        this.editor.beginPlace(nodeFromCatalog(entry), { drag: true });
      };
      // a click or a tap picks the shape; the next click or tap in the view places it
      const up = () => {
        stop();
        this.editor.beginPlace(nodeFromCatalog(entry), { drag: false });
        this.armed = tile;
        tile.classList.add('armed');
      };
      const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', stop); };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', stop);
    });
    return tile;
  }

  async saveCreation() {
    const nodes = this.editor.selectedNodes();
    if (!nodes.length) { toast('Select a shape first, then save it to Your Creations'); return; }
    const name = await this.app.prompt('Save to Your Creations', 'Name', nodes.length === 1 && nodes[0].name ? nodes[0].name : 'My shape');
    if (!name) return;
    const node = nodes.length === 1 ? cloneNode(nodes[0], true) : makeGroup(nodes.map((n) => cloneNode(n, true)), 'bundle');
    node.locked = false; node.hidden = false; node.name = name;
    this.creations.push({ id: uid('c'), name, cat: 'mine', color: '#888', node });
    saveCreations(this.creations);
    this.category = 'mine';
    this.select.value = 'mine';
    this.render();
    toast('Saved to Your Creations');
  }
}
