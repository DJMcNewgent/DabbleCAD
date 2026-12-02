// Box Shell, upright-edge rounding and the handle lines: node tools/run.js --smoke=tools/smoke-v2d.js [--shots=<folder>]
const app = window.dabble, ed = app.editor;
const lib = window.dabbleLib;
const { CATALOG, nodeFromCatalog } = lib.shapes;
const out = {}; const fails = [];
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;
const check = (name, cond, info) => { if (!cond) fails.push(name + (info !== undefined ? ' -> ' + JSON.stringify(info) : '')); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (id, x = 0, y = 0) => { const n = nodeFromCatalog(CATALOG.find((c) => c.id === id)); ed.placeAt(n, x, y); ed.addNode(n); return n; };
const sizeOf = (n) => { const b = ed.bounds([n]); return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]; };
const info = (n) => lib.solid.inspectSolid(lib.geometry.getGeometry(n).toNonIndexed());
// real volume: the geometry is in the node's own units, the matrix stretches it
const volume = (n) => { const m = n.matrix; const sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]); return info(n).volume * (lib.geometry.isSized(n) ? 1 : 1) * sx * sy * sz / 1; };
const reset = () => { ed.selectAll(); ed.deleteSelection(); };
document.querySelector('.dashboard.open .btn-primary, .dashboard.open .btn')?.click();
await wait(400);

// ---------------------------------------------------------------- tube: rounding the upright edges keeps the wall
{
  const t = add('tube');
  ed.select([t.id]); ed.setParam('sides', 4); ed.setParam('wall', 2.5);
  const plain = volume(t);
  t.round = 2; t.roundEdges = 'sides';
  const rounded = volume(t), i = info(t);
  out.tubeSides = [Math.round(plain), Math.round(rounded)];
  // only the four outer corners come off: a little less material, never more
  check('tube-sides-wall-kept', rounded < plain - 1 && rounded > plain * 0.9, out.tubeSides);
  check('tube-sides-closed', i.closed, i);
  const s = sizeOf(t);
  // its corners are what made it 20 mm across, so rounding them brings that in a little; never out
  check('tube-sides-size', s[0] > 18 && s[0] <= 20.001 && near(s[2], 6, 0.05), s);
  reset();
}

// ---------------------------------------------------------------- Box Shell
{
  const n = add('boxshell');
  ed.select([n.id]);
  check('boxshell-size', near(sizeOf(n)[0], 20, 0.01) && near(sizeOf(n)[1], 20, 0.01) && near(sizeOf(n)[2], 10, 0.01), sizeOf(n));
  check('boxshell-in-basic', CATALOG.find((c) => c.id === 'boxshell').cat === 'basic');
  out.boxShell = Math.round(volume(n));
  check('boxshell-volume', near(volume(n), (20 * 20 - 16 * 16) * 10, 2), volume(n));
  ed.setParam('floor', 3);
  check('boxshell-floor', near(volume(n), 1440 + 16 * 16 * 3, 2) && info(n).closed, volume(n));
  ed.setParam('floor', 0); ed.setParam('radius', 5);
  check('boxshell-round', info(n).closed && volume(n) < 1440 && volume(n) > 1150, volume(n));
  ed.setParam('radius', 0);
  // resized: the wall stays 2 mm
  ed.setSize('x', 60);
  check('boxshell-resized-wall', near(volume(n), (60 * 20 - 56 * 16) * 10, 3), [sizeOf(n), volume(n)]);
  reset();
}

// ---------------------------------------------------------------- footprint lines, height bar, lift arrow
{
  const g = app.gizmo;
  const b = add('box');
  ed.select([b.id]); await wait(200);
  check('footprint-shown', g.footprint.visible === true);
  check('elev-bar-hidden-on-plate', g.ebar.style.display === 'none', g.ebar.style.display);
  ed.setPosition('z', 15); await wait(200);
  check('elev-bar-shown-when-raised', g.ebar.style.display !== 'none' && parseFloat(g.ebar.style.width) > 14, g.ebar.style.width);
  const z = (el) => +getComputedStyle(el).zIndex || 0;
  check('lift-in-front-of-rotate', z(g.liftItem.el) > z(document.querySelector('.gz-rot')), z(g.liftItem.el));
  if (window.__shotDir) { await wait(300); await window.dabbleNative.smokeShot(window.__shotDir + '/gizmo-raised.png'); }
  ed.select([]); await wait(200);
  check('footprint-hidden-when-nothing-selected', g.footprint.visible === false && g.ebar.style.display === 'none');
  reset();
}

// ---------------------------------------------------------------- shape drawer by finger
{
  const tile = document.querySelector('.shape-tile[aria-label="Box"]');
  check('tile-found', !!tile);
  check('tiles-scroll-by-finger', getComputedStyle(tile).touchAction === 'pan-y', getComputedStyle(tile).touchAction);
  const r = tile.getBoundingClientRect(), at = [r.left + r.width / 2, r.top + r.height / 2];
  const pe = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0, clientX: x, clientY: y }));
  // a swipe up the list is the list's: nothing is picked, not even when the finger lifts
  pe(tile, 'pointerdown', at[0], at[1]); pe(document.body, 'pointermove', at[0] + 2, at[1] - 30); pe(document.body, 'pointercancel', at[0] + 2, at[1] - 30);
  check('swipe-does-not-pick', ed.tool === 'select' && !ed.placing, ed.tool);
  pe(document.body, 'pointerup', at[0] + 2, at[1] - 30);
  check('swipe-then-lift-does-not-pick', ed.tool === 'select' && !ed.placing, ed.tool);
  // a tap picks the shape, the next tap in the view places it
  const before = ed.doc.nodes.length;
  pe(tile, 'pointerdown', at[0], at[1]); pe(document.body, 'pointerup', at[0], at[1]);
  check('tap-picks', ed.tool === 'place' && tile.classList.contains('armed'), ed.tool);
  const cv = app.viewport.canvas, cr = cv.getBoundingClientRect(), mid = [cr.left + cr.width * 0.45, cr.top + cr.height * 0.6];
  pe(cv, 'pointerdown', mid[0], mid[1]); pe(cv, 'pointerup', mid[0], mid[1]);
  await wait(100);
  check('tap-places', ed.doc.nodes.length === before + 1 && ed.tool === 'select' && !tile.classList.contains('armed'), [ed.doc.nodes.length, ed.tool]);
  // sideways the finger still drags the shape out
  pe(tile, 'pointerdown', at[0], at[1]); pe(document.body, 'pointermove', at[0] - 40, at[1] + 3);
  check('sideways-drags', ed.tool === 'place' && !!ed.placing, ed.tool);
  ed.cancelPlace();
  // on a short screen (a phone on its side) the drawer scrolls as a whole and the shapes are all there
  if (innerHeight <= 520) {
    const pane = document.querySelector('.side-pane.open'), grid = pane.querySelector('.shape-grid');
    out.shortDrawer = [pane.clientHeight, pane.scrollHeight, grid.offsetHeight];
    check('short-screen-drawer-scrolls', pane.scrollHeight > pane.clientHeight + 100 && grid.offsetHeight > 200 && getComputedStyle(pane).overflowY === 'auto', out.shortDrawer);
    if (window.__shotDir) { pane.scrollTop = 150; await wait(300); await window.dabbleNative.smokeShot(window.__shotDir + '/drawer-short.png'); pane.scrollTop = 0; }
  }
  reset();
}

// ---------------------------------------------------------------- right-click to rename a design
{
  const ni = app.nameInput, ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  ni.dispatchEvent(ev);
  check('name-right-click-selects', !ev.defaultPrevented && document.activeElement === ni && ni.selectionEnd - ni.selectionStart === ni.value.length);
  // a second right-click while editing keeps the part that is selected
  ni.setSelectionRange(0, 3);
  ni.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  check('name-right-click-keeps-selection', ni.selectionStart === 0 && ni.selectionEnd === 3);
  ni.blur();
  // a real right-click on the name opens the text menu, with Copy, Cut and Delete ready
  {
    const r = ni.getBoundingClientRect();
    const menu = await window.dabbleNative.smokeRightClick(r.left + r.width / 2, r.top + r.height / 2);
    check('name-right-click-menu', Array.isArray(menu) && ['cut', 'copy', 'delete', 'selectAll'].every((k) => menu.includes(k)) && menu.some((k) => k.startsWith('paste')), JSON.stringify(menu));
    ni.blur();
    // nothing to offer on the empty toolbar
    const bar = document.querySelector('.topbar') || ni.parentElement;
    const b = bar.getBoundingClientRect();
    const none = await window.dabbleNative.smokeRightClick(b.right - 4, b.bottom - 2);
    check('no-menu-off-text', Array.isArray(none) ? none.length === 0 : none === null, JSON.stringify(none));
  }
  add('box');
  await app.flushSave(true);
  await app.dashboard.show(); await wait(300);
  const card = document.querySelector('.dash-card:not(.dash-new)');
  check('design-card-shown', !!card);
  if (card) {
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
    const labels = [...document.querySelectorAll('.menu .menu-label')].map((e) => e.textContent);
    check('card-right-click-menu', labels.includes('Rename') && labels.includes('Delete'), labels);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    document.querySelectorAll('.menu').forEach((m) => m.remove());
  }
  app.dashboard.hide();
}

return { out, fails };
