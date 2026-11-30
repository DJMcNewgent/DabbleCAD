// Touch gestures for the drawing surfaces, which are otherwise driven by a mouse.
//
// The canvases already understand a middle-button drag (pan), the wheel (zoom) and a
// right-click (menu). Fingers are translated into those, so every workspace gets the
// same gestures without knowing about touch:
//   two fingers: drag to pan, pinch to zoom
//   press and hold: the right-click menu
// A single finger is passed through untouched and acts as the left button.

const SURFACES = 'canvas, .dm-stage';
const HOLD_MS = 500;
const HOLD_SLOP = 10;
const SYNTH_ID = 9001; // pointer id of the stand-in mouse
// every wheel handler zooms by exp(deltaY * WHEEL_K), so a pinch ratio maps back exactly
const WHEEL_K = 0.0016;

export function installTouch() {
  const fingers = new Map(); // pointerId -> { x, y, sx, sy, el, target }
  const hidden = new Set(); // fingers whose events the page no longer sees
  let gesture = null; // { el, a, b, cx, cy, dist }
  let hold = null;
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
      f.target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, cancelable: true, composed: true, view: window, clientX: f.x, clientY: f.y, pointerId: id, pointerType: 'touch' }));
    } finally { passing = false; }
  };
  const clearHold = () => { if (hold) { clearTimeout(hold); hold = null; } };
  const swallow = (e) => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
  const centre = (g) => {
    const a = fingers.get(g.a), b = fingers.get(g.b);
    return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  const down = (e) => {
    if (passing || e.pointerType !== 'touch') return;
    const el = e.target.closest ? e.target.closest(SURFACES) : null;
    if (!el) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, el, target: e.target });
    const here = [...fingers.keys()].filter((id) => fingers.get(id).el === el);
    clearHold();
    if (here.length === 1) {
      const id = e.pointerId;
      hold = setTimeout(() => {
        hold = null;
        const f = fingers.get(id);
        if (!f || hidden.has(id)) return;
        // a surface can take the long press for itself (the 3D view starts a selection box)
        const ask = new CustomEvent('dabble-longpress', { bubbles: true, cancelable: true, detail: { clientX: f.x, clientY: f.y, pointerId: id } });
        if (!f.target.dispatchEvent(ask)) return;
        release(id);
        if (navigator.vibrate) { try { navigator.vibrate(12); } catch { /* not allowed yet */ } }
        mouse(f.el, 'pointerdown', f.x, f.y, 2, 2);
        mouse(f.el, 'pointerup', f.x, f.y, 2, 0);
      }, HOLD_MS);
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
    if (passing || e.pointerType !== 'touch') return;
    const f = fingers.get(e.pointerId);
    if (!f) return;
    f.x = e.clientX; f.y = e.clientY;
    if (hold && Math.hypot(f.x - f.sx, f.y - f.sy) > HOLD_SLOP) clearHold();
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
    if (passing || e.pointerType !== 'touch') return;
    const f = fingers.get(e.pointerId);
    if (!f) return;
    clearHold();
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
}
