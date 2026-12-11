// Touch gestures for the drawing surfaces, which are otherwise driven by a mouse.
//
// The canvases already understand a middle-button drag (pan), the wheel (zoom) and a
// right-click (menu). Fingers are translated into those, so every workspace gets the
// same gestures without knowing about touch:
//   two fingers: drag to pan, pinch to zoom
//   press and hold: the right-click menu
// A single finger is passed through untouched and acts as the left button.
//
// A pen (an Apple Pencil, an S Pen, a Surface Pen) is one precise pointer. It is passed
// through as the left button too, hovering included, and pressing and holding it opens the
// right-click menu like a finger does. While the pen touches the screen it is the only pointer:
// what the fingers were doing ends, and fingers that land (the hand that holds the pen, resting
// on the glass) are ignored until they are lifted. The surfaces follow one pointer at a time.
// On an iPad a double tap on the side of the pencil undoes the last step, and squeezing a
// pencil that can be squeezed opens the menu where its tip is.

import { isIOS } from './platform.js';

const SURFACES = 'canvas, .dm-stage';
const HOLD_MS = 500;
const HOLD_SLOP = 10;
const SYNTH_ID = 9001; // pointer id of the stand-in mouse
// every wheel handler zooms by exp(deltaY * WHEEL_K), so a pinch ratio maps back exactly
const WHEEL_K = 0.0016;

export function installTouch() {
  const fingers = new Map(); // pointerId -> { x, y, sx, sy, el, target, pen, out }
  const hidden = new Set(); // fingers whose events the page no longer sees
  let gesture = null; // { el, a, b, cx, cy, dist }
  let hold = null; // the finger that is being held still
  let penHold = null; // the same for the pen, which fingers do not interrupt
  let passing = false;

  const mouse = (el, type, x, y, button, buttons) => el.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y,
    pointerId: SYNTH_ID, pointerType: 'mouse', isPrimary: true, button, buttons,
  }));
  // end whatever the finger was doing (a drag, a selection box) before a gesture takes over
  const release = (id) => {
    const f = fingers.get(id);
    if (!f || hidden.has(id)) return;
    hidden.add(id);
    passing = true;
    try {
      f.target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, cancelable: true, composed: true, view: window, clientX: f.x, clientY: f.y, pointerId: id, pointerType: f.pen ? 'pen' : 'touch' }));
    } finally { passing = false; }
  };
  const clearHold = () => { if (hold) { clearTimeout(hold); hold = null; } };
  const clearPenHold = () => { if (penHold) { clearTimeout(penHold); penHold = null; } };
  // held still for long enough, a finger or a pen opens the right-click menu where it rests
  const holdMenu = (id) => setTimeout(() => {
    const f = fingers.get(id);
    if (f && f.pen) penHold = null; else hold = null;
    if (!f || hidden.has(id)) return;
    // a surface can take the long press for itself (the 3D view starts a selection box)
    const ask = new CustomEvent('dabble-longpress', { bubbles: true, cancelable: true, detail: { clientX: f.x, clientY: f.y, pointerId: id } });
    if (!f.target.dispatchEvent(ask)) return;
    release(id);
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch { /* not allowed yet */ } }
    mouse(f.el, 'pointerdown', f.x, f.y, 2, 2);
    mouse(f.el, 'pointerup', f.x, f.y, 2, 0);
  }, HOLD_MS);
  const swallow = (e) => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
  const penIsDown = () => { for (const f of fingers.values()) if (f.pen) return true; return false; };
  const fingersAtWork = () => { for (const f of fingers.values()) if (!f.pen && !f.out) return true; return false; };
  // the pen takes over: the fingers stop what they were doing and stay out until they are lifted
  const endFingers = () => {
    clearHold();
    if (gesture) { const g = gesture; gesture = null; mouse(g.el, 'pointerup', g.cx, g.cy, 1, 0); }
    for (const [id, f] of fingers) if (!f.pen) { release(id); f.out = true; }
  };
  const centre = (g) => {
    const a = fingers.get(g.a), b = fingers.get(g.b);
    return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  const down = (e) => {
    const pen = e.pointerType === 'pen';
    if (passing || (!pen && e.pointerType !== 'touch')) return;
    // (the button on the side of a pen is the right button already)
    if (pen && e.button !== 0) return;
    const el = e.target.closest ? e.target.closest(SURFACES) : null;
    if (!el) return;
    if (pen) endFingers();
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, el, target: e.target, pen });
    if (pen) {
      clearPenHold();
      penHold = holdMenu(e.pointerId);
      return;
    }
    if (penIsDown()) {
      fingers.get(e.pointerId).out = true;
      hidden.add(e.pointerId);
      swallow(e);
      return;
    }
    const here = [...fingers.keys()].filter((id) => { const f = fingers.get(id); return f.el === el && !f.pen && !f.out; });
    clearHold();
    if (here.length === 1) {
      hold = holdMenu(e.pointerId);
      return;
    }
    swallow(e);
    if (here.length === 2 && !gesture) {
      const [a, b] = here;
      release(a);
      hidden.add(b);
      gesture = { el, a, b };
      Object.assign(gesture, centre(gesture));
      mouse(el, 'pointerdown', gesture.cx, gesture.cy, 1, 4);
    } else {
      hidden.add(e.pointerId);
    }
  };

  const move = (e) => {
    if (passing || (e.pointerType !== 'touch' && e.pointerType !== 'pen')) return;
    const f = fingers.get(e.pointerId);
    if (!f) {
      // a pen held just above the screen does not disturb what the fingers are doing
      if (e.pointerType === 'pen' && fingersAtWork()) swallow(e);
      return;
    }
    f.x = e.clientX; f.y = e.clientY;
    if (Math.hypot(f.x - f.sx, f.y - f.sy) > HOLD_SLOP) { if (f.pen) clearPenHold(); else clearHold(); }
    if (!hidden.has(e.pointerId)) return;
    swallow(e);
    const g = gesture;
    if (!g || (e.pointerId !== g.a && e.pointerId !== g.b)) return;
    const c = centre(g);
    mouse(g.el, 'pointermove', c.cx, c.cy, -1, 4);
    const ratio = c.dist / g.dist;
    if (Math.abs(ratio - 1) > 0.002) {
      g.el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, view: window, clientX: c.cx, clientY: c.cy, deltaY: -Math.log(ratio) / WHEEL_K, deltaMode: 0 }));
      g.dist = c.dist;
    }
    g.cx = c.cx; g.cy = c.cy;
  };

  const up = (e) => {
    if (passing || (e.pointerType !== 'touch' && e.pointerType !== 'pen')) return;
    const f = fingers.get(e.pointerId);
    if (!f) return;
    if (f.pen) clearPenHold(); else clearHold();
    const g = gesture;
    if (g && (e.pointerId === g.a || e.pointerId === g.b)) {
      gesture = null;
      mouse(g.el, 'pointerup', g.cx, g.cy, 1, 0);
    }
    fingers.delete(e.pointerId);
    if (hidden.delete(e.pointerId)) swallow(e);
  };

  const opts = { capture: true, passive: false };
  window.addEventListener('pointerdown', down, opts);
  window.addEventListener('pointermove', move, opts);
  window.addEventListener('pointerup', up, opts);
  window.addEventListener('pointercancel', up, opts);

  // ---- Apple Pencil: a double tap on its side, or a squeeze (the iPad app passes both on)
  window.addEventListener('dabblePencil', (e) => {
    if (e.kind === 'tap') {
      // the same as Ctrl+Z, so each workspace undoes in its own way and an open dialog is left alone
      (document.body || document).dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true, cancelable: true }));
      return;
    }
    if (e.kind !== 'squeeze' || !Number.isFinite(e.x) || !Number.isFinite(e.y)) return;
    const at = document.elementFromPoint(e.x, e.y);
    if (!at) return;
    const el = at.closest(SURFACES);
    if (el) {
      mouse(el, 'pointerdown', e.x, e.y, 2, 2);
      mouse(el, 'pointerup', e.x, e.y, 2, 0);
    } else {
      at.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, view: window, clientX: e.x, clientY: e.y, button: 2 }));
    }
  });

  if (isIOS) installHoldMenus();
}

/**
 * iPadOS has no right-click for a finger or a pencil. Away from the drawing surfaces, pressing
 * and holding something that has a menu of its own (a design in Your designs, a tab, a layer)
 * asks for that menu, as Android does by itself.
 */
export function installHoldMenus() {
  let held = null; // { id, x, y, target, timer }
  const clear = () => { if (held) { clearTimeout(held.timer); held = null; } };
  const opts = { capture: true, passive: true };
  window.addEventListener('pointerdown', (e) => {
    clear();
    if ((e.pointerType !== 'touch' && e.pointerType !== 'pen') || !e.isPrimary || !e.target.closest) return;
    // text boxes keep the long press for the cursor and the paste bubble
    if (e.target.closest(SURFACES + ', input, textarea, select')) return;
    const h = { id: e.pointerId, x: e.clientX, y: e.clientY, target: e.target };
    h.timer = setTimeout(() => {
      if (held !== h) return;
      held = null;
      const ask = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, view: window, clientX: h.x, clientY: h.y, button: 2 });
      if (h.target.dispatchEvent(ask)) return; // nothing here has a menu
      // a menu opened: lifting the finger must not also count as a tap on what is under it
      const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      const stop = () => setTimeout(() => window.removeEventListener('click', eat, true), 350);
      window.addEventListener('click', eat, { capture: true, once: true });
      window.addEventListener('pointerup', stop, { capture: true, once: true });
      window.addEventListener('pointercancel', stop, { capture: true, once: true });
    }, HOLD_MS);
    held = h;
  }, opts);
  window.addEventListener('pointermove', (e) => { if (held && e.pointerId === held.id && Math.hypot(e.clientX - held.x, e.clientY - held.y) > HOLD_SLOP) clear(); }, opts);
  window.addEventListener('pointerup', (e) => { if (held && e.pointerId === held.id) clear(); }, opts);
  window.addEventListener('pointercancel', (e) => { if (held && e.pointerId === held.id) clear(); }, opts);
}
