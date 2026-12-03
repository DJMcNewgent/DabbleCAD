// A font list that shows every font's name written in that font, in place of a plain drop-down.
// It stands in for a <select>: it has a `value` and sends a `change` event when a font is picked.
import { h } from './dom.js';
import { listFontNames, fontSample } from '../core/fonts.js';

const SVG = 'http://www.w3.org/2000/svg';

/** Write a font's name in el: in plain letters at once, then in the font itself when it has been read. */
function showFont(el, name, withName = false) {
  el.dataset.font = name;
  el.textContent = name;
  el.title = name;
  fontSample(name).then((s) => {
    if (!s || el.dataset.font !== name) return; // no letters for its own name (a symbol font): the plain name stays
    const svg = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path');
    svg.setAttribute('viewBox', `0 ${-s.asc} ${Math.max(1, s.w)} ${s.asc + s.desc}`);
    svg.setAttribute('preserveAspectRatio', 'xMinYMid meet');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', name);
    svg.classList.add('font-face');
    // as wide as the name is at this height, and no wider than the room there is
    svg.style.aspectRatio = `${Math.max(1, s.w)} / ${s.asc + s.desc}`;
    path.setAttribute('d', s.d);
    path.setAttribute('fill', 'currentColor');
    svg.append(path);
    el.textContent = '';
    el.append(svg);
    if (withName) el.append(h('small', { class: 'font-row-name' }, name));
  });
}

export function fontPicker(value, { names = listFontNames() } = {}) {
  let current = value, menu = null;
  const face = h('span', { class: 'font-pick-face' });
  const btn = h('button', { class: 'select font-pick', type: 'button', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' }, face, h('span', { class: 'font-pick-caret', 'aria-hidden': 'true' }));
  Object.defineProperty(btn, 'value', { get: () => current, set: (v) => { current = v; showFont(face, v); } });
  showFont(face, current);

  const close = (refocus = false) => {
    if (!menu) return;
    menu.io.disconnect();
    menu.el.remove();
    document.removeEventListener('pointerdown', menu.outside, true);
    document.removeEventListener('keydown', menu.keys, true);
    menu = null;
    btn.setAttribute('aria-expanded', 'false');
    if (refocus && document.body.contains(btn)) btn.focus();
  };

  const open = () => {
    const filter = h('input', { class: 'input font-menu-filter', type: 'text', placeholder: 'Search fonts', 'aria-label': 'Search fonts' });
    const list = h('div', { class: 'font-menu-list', role: 'listbox', 'aria-label': 'Fonts' });
    const el = h('div', { class: 'menu font-menu' }, names.length > 8 ? filter : null, list);
    // a font is only read from disk when its row comes into view
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); showFont(e.target.firstChild, e.target.dataset.font, true); }
    }, { root: list, rootMargin: '80px' });
    const pick = (name) => { close(true); if (name === current) return; btn.value = name; btn.dispatchEvent(new Event('change', { bubbles: true })); };
    const rows = names.map((name) => {
      const row = h('button', { class: 'menu-item font-row' + (name === current ? ' on' : ''), type: 'button', role: 'option', 'aria-selected': name === current ? 'true' : 'false' }, h('span', { class: 'font-pick-face' }, name));
      row.dataset.font = name;
      row.addEventListener('click', () => pick(name));
      io.observe(row);
      return row;
    });
    list.append(...rows);
    filter.addEventListener('input', () => { const q = filter.value.trim().toLowerCase(); for (const r of rows) r.hidden = !!q && !r.dataset.font.toLowerCase().includes(q); });
    el.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    el.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    document.body.append(el);
    const r = btn.getBoundingClientRect(), w = Math.max(r.width, 300);
    el.style.width = w + 'px';
    el.style.left = Math.max(6, Math.min(r.left, window.innerWidth - w - 6)) + 'px';
    const room = window.innerHeight - r.bottom - 10, above = r.top - 10;
    const hgt = Math.min(360, Math.max(room, above));
    el.style.maxHeight = hgt + 'px';
    el.style.top = (room >= Math.min(360, el.offsetHeight) || room >= above ? r.bottom + 4 : Math.max(6, r.top - 4 - Math.min(hgt, el.offsetHeight))) + 'px';
    const outside = (e) => { if (!el.contains(e.target) && !btn.contains(e.target)) close(); };
    const keys = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
      const shown = rows.filter((x) => !x.hidden);
      if (e.key === 'Enter' && document.activeElement === filter) { e.preventDefault(); e.stopPropagation(); if (shown.length) pick(shown[0].dataset.font); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault(); e.stopPropagation();
      if (!shown.length) return;
      const i = shown.indexOf(document.activeElement);
      shown[e.key === 'ArrowDown' ? Math.min(shown.length - 1, i + 1) : Math.max(0, i - 1)].focus();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', keys, true);
    menu = { el, io, outside, keys };
    btn.setAttribute('aria-expanded', 'true');
    const on = rows.find((x) => x.dataset.font === current);
    if (on) on.scrollIntoView({ block: 'center' });
    if (names.length > 8) filter.focus(); else if (on) on.focus();
  };

  btn.addEventListener('click', () => (menu ? close() : open()));
  btn.addEventListener('keydown', (e) => { if ((e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') && !menu) { e.preventDefault(); e.stopPropagation(); open(); } });
  return btn;
}
