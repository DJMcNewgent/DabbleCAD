// Print check: looks at what would be exported and reports the problems a slicer would
// otherwise surprise you with (open meshes, parts in mid-air, thin walls, overhangs, parts that
// nearly touch, holes on their side, size), with a fix where there is an obvious one.
import * as THREE from 'three';
import { bakedWorldGeometry, getGeometry } from './geometry.js';
import { toSolid, fromSolid, kernel } from './solid.js';
import { solidToMesh } from './meshops.js';
import { DEFAULT_PRINTER, MATERIALS, plasticUse } from './printer.js';
import { nearGaps, sidewaysHoles, piecesToFit } from './printfix.js';
import { openBundles } from './colorparts.js';

export const DEFAULT_BED = DEFAULT_PRINTER.bed;

export function printNodes(editor, selectedOnly = false) {
  const pool = selectedOnly ? editor.selectedNodes() : editor.doc.nodes;
  return pool.filter((n) => !n.hidden && !n.hole && getGeometry(n).attributes.position.count > 0);
}

/**
 * One closed solid from every node, or null when some node is not a closed solid. With
 * `meshes`, each separate piece of it comes with its mesh too (for a design of a few pieces).
 */
export function fuseNodes(nodes, { meshes = false } = {}) {
  const api = kernel();
  if (!api || !nodes.length) return null;
  const solids = [];
  try {
    // a bundle only holds shapes together: each of its shapes is a body of its own
    for (const n of openBundles(nodes)) {
      const s = toSolid(bakedWorldGeometry(n, true));
      if (!s) return null;
      solids.push(s);
    }
    const all = solids.length === 1 ? solids[0] : api.Manifold.union(solids);
    if (all !== solids[0]) solids.push(all);
    if (all.status() !== 'NoError' || all.isEmpty()) return null;
    const parts = all.decompose();
    const withMesh = meshes && parts.length > 1 && parts.length <= 24;
    const info = { geometry: fromSolid(all), volume: all.volume(), area: all.surfaceArea(), parts: parts.map((p) => { const b = p.boundingBox(); return { minZ: b.min[2], volume: p.volume(), mesh: withMesh ? solidToMesh(p) : null }; }) };
    for (const p of parts) p.delete();
    return info;
  } catch (err) {
    console.warn('Could not fuse the design', err);
    return null;
  } finally {
    for (const s of solids) { try { s.delete(); } catch { /* freed */ } }
  }
}

/** Wall thickness and overhang survey of a closed mesh (non-indexed, world space). */
function surveyMesh(geo, minWall) {
  const pos = geo.attributes.position;
  const tris = pos.count / 3;
  geo.computeBoundsTree();
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), mid = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const stride = Math.max(1, Math.floor(tris / 4000));
  let thinnest = Infinity, thinArea = 0, sampledArea = 0, overhangArea = 0, thinAt = null;
  for (let t = 0; t < tris; t++) {
    a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); c.fromBufferAttribute(pos, t * 3 + 2);
    n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
    const area = n.length() / 2;
    if (area < 1e-9) continue;
    n.normalize();
    mid.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    // faces pointing down more steeply than 45 degrees need support unless they sit on the plate
    if (n.z < -0.7072 && mid.z > 0.15) overhangArea += area;
    if (t % stride) continue;
    sampledArea += area;
    ray.set(mid.clone().addScaledVector(n, -1e-3), n.clone().negate());
    const hit = ray.intersectObject(mesh, false)[0];
    if (!hit) continue;
    const d = hit.distance + 1e-3;
    if (d < thinnest) { thinnest = d; thinAt = mid.clone(); }
    if (d < minWall) thinArea += area;
  }
  geo.disposeBoundsTree();
  return { thinnest: isFinite(thinnest) ? thinnest : null, thinShare: sampledArea ? thinArea / sampledArea : 0, overhangArea, thinAt };
}


/**
 * Returns { items: [{ level: 'ok'|'warn'|'error', title, detail, fix?, show?, ids?, at? }], summary, fused }.
 * fix: 'drop' (rest the design on the plate), 'split' (cut the parts in `ids` to fit the bed),
 * 'roof' (give the holes in `holes` a roof) or 'arrange' (pack the parts on the bed).
 * show: 'thin', 'overhang' (colour the model) or 'gap' (look at the point `at`, between the shapes `ids`).
 * `printer` is a profile from printer.js; `bed` and `minWall` may still be given by themselves.
 */
export function analyzePrint(editor, { selectedOnly = false, printer = null, bed = null, minWall = null } = {}) {
  const pr = { ...DEFAULT_PRINTER, ...(printer || {}) };
  bed = bed || pr.bed;
  if (minWall === null) minWall = Math.round(pr.nozzle * 2 * 100) / 100;
  const nodes = printNodes(editor, selectedOnly);
  const items = [];
  if (!nodes.length) return { items: [{ level: 'error', title: 'Nothing to print', detail: selectedOnly ? 'Select at least one solid shape.' : 'Add a solid shape to the design first.' }], summary: null, fused: null };

  const box = new THREE.Box3();
  const open = [], boxes = [];
  let triangles = 0;
  nodes.forEach((n, i) => {
    const g = bakedWorldGeometry(n, false);
    g.computeBoundingBox();
    box.union(g.boundingBox);
    boxes.push(g.boundingBox.clone());
    triangles += g.attributes.position.count / 3;
    const s = toSolid(g);
    if (s) s.delete(); else open.push(n.name || (n.type === 'group' ? 'Group' : n.kind) + ' ' + (i + 1));
  });
  const size = box.getSize(new THREE.Vector3());
  const fused = open.length ? null : fuseNodes(nodes, { meshes: true });

  if (!kernel()) items.push({ level: 'warn', title: 'Solid checks are unavailable', detail: 'The solid kernel did not load, so only size and position were checked.' });
  else if (open.length) items.push({ level: 'error', title: `${open.length} shape${open.length > 1 ? 's are' : ' is'} not a closed solid`, detail: `${open.slice(0, 4).join(', ')}${open.length > 4 ? '…' : ''}. This usually comes from an imported mesh with gaps. A slicer may leave holes or skip layers; repair the model or rebuild that part from shapes.` });
  else items.push({ level: 'ok', title: 'Every shape is a closed solid', detail: 'The mesh is watertight, so a slicer can tell inside from outside.' });

  if (box.min.z > 0.05) items.push({ level: 'error', title: `The design floats ${box.min.z.toFixed(2)} mm above the plate`, detail: 'Nothing would touch the bed for the first layers.', fix: 'drop' });
  else if (box.min.z < -0.05) items.push({ level: 'warn', title: `The design reaches ${(-box.min.z).toFixed(2)} mm below the plate`, detail: 'A slicer will either cut that part off or lift the whole model.', fix: 'drop' });
  else items.push({ level: 'ok', title: 'The design rests on the plate', detail: '' });

  if (fused) {
    const floating = fused.parts.filter((p) => p.minZ > 0.05 && fused.parts.length > 1);
    if (floating.length && box.min.z <= 0.05) items.push({ level: 'error', title: `${floating.length} separate part${floating.length > 1 ? 's do' : ' does'} not touch the plate`, detail: 'These pieces are not connected to anything below them and would print in mid-air. Move them down, or connect them to the rest.' });
    else if (fused.parts.length > 1) items.push({ level: 'ok', title: `${fused.parts.length} separate parts, all on the plate`, detail: 'They will print as loose pieces.' });

    // pieces that almost touch come out fused, or joined by a wisp that snaps
    const fuseLimit = Math.max(0.25, pr.fit + 0.1);
    const near = fused.parts[0] && fused.parts[0].mesh ? nearGaps(fused.parts, fuseLimit) : [];
    if (near.length) {
      const g = near[0];
      const ids = nodes.filter((n, i) => boxes[i].distanceToPoint(new THREE.Vector3(...g.at)) < 0.5).map((n) => n.id);
      items.push({
        level: 'warn', show: 'gap', at: g.at, ids,
        title: near.length === 1 ? `Two parts are only ${g.gap.toFixed(2)} mm apart` : `${near.length} pairs of parts nearly touch: as little as ${g.gap.toFixed(2)} mm apart`,
        detail: `A gap this small usually fuses when it is printed. Leave at least ${fuseLimit.toFixed(2)} mm between parts that should come apart or move, or let them overlap so they become one part.`,
      });
    }

    const survey = surveyMesh(fused.geometry, minWall);
    if (survey.thinnest !== null && survey.thinnest < minWall) items.push({ level: 'warn', show: 'thin', title: `Thin walls: as little as ${survey.thinnest.toFixed(2)} mm`, detail: `About ${Math.max(1, Math.round(survey.thinShare * 100))}% of the surface is thinner than ${minWall} mm (two passes of a ${pr.nozzle} mm nozzle). Thin areas may not print or may be fragile.` });
    else if (survey.thinnest !== null) items.push({ level: 'ok', title: `Walls are at least ${Math.min(survey.thinnest, 99).toFixed(1)} mm thick`, detail: '' });
    const share = fused.area ? survey.overhangArea / fused.area : 0;
    if (survey.overhangArea > 20 && share > 0.02) items.push({ level: 'warn', show: 'overhang', title: `Overhangs: about ${(survey.overhangArea / 100).toFixed(1)} cm² needs support`, detail: 'Faces that point downward more steeply than 45° print poorly without supports. Turn supports on in your slicer, or rotate the design so flat faces sit on the plate.' });
    else items.push({ level: 'ok', title: 'No significant overhangs', detail: '' });
  }

  // round holes that lie on their side: the top of the circle is printed over thin air
  const holes = sidewaysHoles(nodes, 6);
  if (holes.length) {
    const widest = Math.max(...holes.map((f) => f.diameter));
    items.push({
      level: 'warn', fix: 'roof', holes,
      title: holes.length === 1 ? `A round hole lies on its side (${widest.toFixed(1)} mm across)` : `${holes.length} round holes lie on their sides (up to ${widest.toFixed(1)} mm across)`,
      detail: 'The top of a sideways hole sags as it prints. A teardrop shape, with a roof that climbs at 45°, prints clean without supports and still takes the same pin or screw.',
    });
  }

  const fits = (s) => s.x <= bed.x + 0.01 && s.y <= bed.y + 0.01 && s.z <= bed.z + 0.01;
  const fitsTurned = (s) => s.y <= bed.x + 0.01 && s.x <= bed.y + 0.01 && s.z <= bed.z + 0.01;
  const dims = (s) => `${s.x.toFixed(1)} × ${s.y.toFixed(1)} × ${s.z.toFixed(1)} mm`;
  const bedText = `The bed is ${bed.x} × ${bed.y} × ${bed.z} mm.`;
  const sizes = boxes.map((b) => b.getSize(new THREE.Vector3()));
  const tooBig = nodes.filter((n, i) => !fits(sizes[i]) && !fitsTurned(sizes[i]));
  if (fits(size)) items.push({ level: 'ok', title: `Fits the printer (${dims(size)})`, detail: '' });
  else if (fitsTurned(size)) items.push({ level: 'warn', title: `Fits only when turned 90° (${dims(size)})`, detail: bedText });
  else if (tooBig.length) {
    const worst = sizes[nodes.indexOf(tooBig[0])];
    const { counts } = piecesToFit([worst.x, worst.y, worst.z], [bed.x, bed.y, bed.z]);
    const cut = tooBig.filter((n) => !n.locked);
    items.push({
      level: 'error', fix: cut.length && !open.length ? 'split' : undefined, ids: cut.map((n) => n.id),
      title: tooBig.length === 1 ? `Too big for the printer (${dims(worst)})` : `${tooBig.length} parts are too big for the printer (the biggest is ${dims(worst)})`,
      detail: `${bedText} Scale the design down, or split it: ${counts[0] * counts[1] * counts[2]} pieces with pegs across each cut would fit.`,
    });
  } else items.push({ level: 'warn', fix: 'arrange', title: `Too much for one print (${dims(size)} in all)`, detail: `${bedText} Every part fits by itself: arrange them on the bed, and print what does not fit in a second go.` });

  const volume = fused ? fused.volume : null;
  const use = fused ? plasticUse(fused.volume, fused.area, pr) : null;
  const summary = {
    size: [size.x, size.y, size.z], triangles, volumeCm3: volume !== null ? volume / 1000 : null, minZ: box.min.z,
    // solid: the whole volume in plastic. printed: with this printer's walls and infill
    solidGrams: volume !== null ? (volume / 1000) * (MATERIALS[pr.material] || MATERIALS.PLA).density : null,
    grams: use ? use.grams : null, metres: use ? use.metres : null, material: pr.material, infill: pr.infill, walls: pr.walls,
  };
  if (fused) fused.geometry.dispose();
  return { items, summary, fused: !!fused };
}

/** Geometry list for export: one fused closed solid when possible, else null. */
export function fusedExportGeometry(nodes) {
  const f = fuseNodes(nodes);
  return f && f.parts.length ? f.geometry : null;
}
