// Texture dialog: press a pattern into the faces of a shape, or raise it from them.
import { h, modal, button, toast } from './dom.js';
import { platform } from '../platform.js';
import { num, choice, tick, actions, work } from './printtools.js';
import { nodeToMesh, meshNode, meshToSolid } from '../core/meshops.js';
import { imageToHeights, smoothHeights } from '../core/relief.js';
import { TEXTURES, FACE_SETS, textureMesh, looksRound } from '../core/texture.js';

/**
 * Texture a shape and put the result in its place (a mesh: the shape's own sliders are gone,
 * and Undo brings them back). Returns { node, triangles, closed }. One undo step.
 */
export function applyTexture(ed, node, options) {
  const res = textureMesh(nodeToMesh(node), node.matrix, options);
  const fresh = meshNode(res.mesh, node, { name: node.name || undefined });
  const solid = meshToSolid(res.mesh);
  const closed = !!solid;
  if (solid) solid.delete();
  ed.replaceNodes([node.id], [fresh]);
  return { node: fresh, triangles: res.triangles, closed };
}

export function textureDialog(app) {
  const ed = app.editor, nodes = ed.movableNodes().filter((n) => !n.hole);
  if (nodes.length !== 1) { toast('Select one solid shape to give a texture', 'info', 4000); return null; }
  const node = nodes[0];
  const round = looksRound(nodeToMesh(node), node.matrix);
  const state = { kind: 'knurl', size: 3, depth: 0.6, faces: 'sides', raised: true, wrap: round ? 'round' : 'flat' };
  let picture = null;
  const m = modal({ title: 'Texture', width: 480 });
  const picLine = h('div', { class: 'insp-row-btns', style: { display: 'none' } });
  const picName = h('span', { class: 'insp-note' }, 'No picture chosen');
  const choose = async () => {
    const files = await platform.openDialog({ title: 'Choose a picture', filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    if (!files.length) return;
    await setPicture(files[0]);
  };
  const setPicture = async (file) => {
    try { picture = smoothHeights(await imageToHeights(file.data, 160), 1); picName.textContent = file.name; } catch (err) { picture = null; toast(err.message || String(err), 'warn'); }
  };
  picLine.append(button({ label: 'Choose picture…', icon: 'import', cls: 'btn-outline', onClick: choose }), picName);
  const kindChanged = () => { picLine.style.display = state.kind === 'picture' ? '' : 'none'; };
  const run = async () => {
    const res = await work(app, () => applyTexture(ed, node, { ...state, picture }));
    if (!res) return null;
    m.close();
    toast(res.closed ? `Textured: ${res.triangles.toLocaleString()} triangles. The shape is now a mesh; Undo (Ctrl+Z) brings the plain shape back.` : `Textured, but the pattern is so deep that the surface crosses itself in places. Undo and try less depth, or run Repair in the Mesh tools.`, res.closed ? 'info' : 'warn', 8000);
    return res;
  };
  m.body.append(
    choice(state, 'kind', 'Pattern', TEXTURES, kindChanged),
    picLine,
    h('div', { class: 'row' }, num(state, 'size', 'Size of one repeat (mm)', { min: 0.5, max: 100, step: 0.5 }), num(state, 'depth', 'Depth (mm)', { min: 0.05, max: 10, step: 0.05 })),
    h('div', { class: 'row' }, choice(state, 'faces', 'Where', FACE_SETS), choice(state, 'wrap', 'Laid out', [['flat', 'Flat on each face'], ['round', 'Round the shape, without a seam']])),
    tick(state, 'raised', 'Raised from the surface (untick to cut it in)'),
    h('div', { class: 'insp-note' }, 'The pattern becomes real geometry, so it prints as it looks. Edges and the faces left out stay as they are. The shape becomes a mesh. A raised pattern makes the shape that much bigger, so cut it in where a part has to fit.'),
    actions(m, 'Add the texture', run));
  m.el.__tool = { state, run, setPicture };
  return m;
}
