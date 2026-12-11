// A browser can take a WebGL context away at any moment: iPadOS does it to an app that sat in the background, and
// a graphics driver that restarts does it on a computer. three.js stops drawing while it knows the context is gone
// and builds everything again when it comes back. Two things are left to each view:
//  - three.js hears of the loss from an event that arrives a moment later, and sometimes the loss only shows in
//    the middle of a drawing. Compiling a shader on the dead context then throws.
//  - a view that only draws when something changed is never told to draw again.

/** True while the renderer's context can draw. */
export const contextAlive = (renderer) => !renderer.getContext().isContextLost();

/**
 * Draws with `draw` when the renderer's context is there. False when nothing could be drawn, also when the context
 * went away in the middle of it: the view draws again when it is back (onContextRestored). Any other failure of
 * `draw` is passed on.
 */
export function drawSafely(renderer, draw) {
  if (!contextAlive(renderer)) return false;
  try { draw(); } catch (err) {
    if (contextAlive(renderer)) throw err;
    return false;
  }
  return contextAlive(renderer);
}

/** Calls `redraw` when the renderer's context has come back, after three.js has rebuilt its own state. */
export function onContextRestored(renderer, redraw) {
  renderer.domElement.addEventListener('webglcontextrestored', () => redraw());
}
