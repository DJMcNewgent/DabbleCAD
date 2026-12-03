// Dimensioned drawing: top, front and side views of the design with its overall sizes, on an
// A4 sheet, as SVG or PDF. Third-angle layout: the top view sits above the front view and the
// right-hand side view beside it.
import * as THREE from 'three';
import { strToU8 } from 'three/examples/jsm/libs/fflate.module.js';
import { bakedWorldGeometry, getGeometry } from './geometry.js';
import { toSolid, kernel } from './solid.js';

const SHEET = { w: 297, h: 210, margin: 10, title: 16 };
const SCALES = [[10, '10:1'], [5, '5:1'], [2, '2:1'], [1, '1:1'], [0.5, '1:2'], [0.2, '1:5'], [0.1, '1:10'], [0.05, '1:20'], [0.02, '1:50'], [0.01, '1:100']];
const GAP = 26; // paper millimetres between views, where the sizes are written
const EDGE_LIMIT = 250000; // triangles; beyond this only the outline is drawn

// each view turns the design so that the viewer looks straight down -Z at it
const VIEWS = {
  top: { name: 'Top', m: new THREE.Matrix4() },
  front: { name: 'Front', m: new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1) },
  right: { name: 'Right side', m: new THREE.Matrix4().set(0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1) },
};

function drawingNodes(editor, selectedOnly) {
  const pool = selectedOnly ? editor.selectedNodes() : editor.doc.nodes;
  return pool.filter((n) => !n.hidden && !n.hole && getGeometry(n).attributes.position.count > 0);
}

/** One view: the outline of everything (from the solid kernel) and the sharp edges inside it. */
function viewLines(geos, matrix) {
  const api = kernel();
  const outline = [], edges = [];
  const sections = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const src of geos) {
    const g = src.clone().applyMatrix4(matrix);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    if (api) {
      const solid = toSolid(g);
      if (solid) { try { sections.push(solid.project()); } catch { /* outline left out for this part */ } solid.delete(); }
    }
    if (pos.count / 3 <= EDGE_LIMIT) {
      const e = new THREE.EdgesGeometry(g, 28).attributes.position;
      for (let i = 0; i < e.count; i += 2) {
        const a = [e.getX(i), e.getY(i)], b = [e.getX(i + 1), e.getY(i + 1)];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-4) edges.push([a, b]); // an edge seen end-on is a dot
      }
    }
    g.dispose();
  }
  if (sections.length) {
    try {
      const all = sections.length === 1 ? sections[0] : api.CrossSection.union(sections);
      for (const loop of all.toPolygons()) outline.push(loop.map((p) => [p[0], p[1]]));
      if (all !== sections[0]) all.delete();
    } catch (err) { console.warn('Drawing outline failed', err); }
    for (const s of sections) { try { s.delete(); } catch { /* already freed */ } }
  }
  return { outline, edges, box: { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY } };
}

const fmt = (mm, units) => (units === 'in' ? `${+(mm / 25.4).toFixed(3)} in` : `${+mm.toFixed(2)} mm`);

/**
 * Lay the drawing out. Returns { w, h, items, scale } where items are things to draw in sheet
 * millimetres (Y down): { t: 'line', pts, closed, width, gray } | { t: 'fill', pts } |
 * { t: 'text', x, y, text, size, anchor, rotate }.
 */
export function layoutDrawing(editor, { selectedOnly = false, units = 'mm', title = 'Design', date = '' } = {}) {
  const nodes = drawingNodes(editor, selectedOnly);
  if (!nodes.length) throw new Error(selectedOnly ? 'Select at least one solid shape to draw' : 'There is nothing to draw yet');
  const geos = nodes.map((n) => bakedWorldGeometry(n, false));
  const views = {};
  for (const [id, v] of Object.entries(VIEWS)) views[id] = viewLines(geos, v.m);
  const dx = views.top.box.w, dy = views.top.box.h, dz = views.front.box.h;

  // the biggest standard scale at which all three views and their sizes fit on the sheet
  const areaW = SHEET.w - 2 * SHEET.margin, areaH = SHEET.h - 2 * SHEET.margin - SHEET.title;
  const pad = 16; // room outside the views for the dimension lines
  let scale = SCALES[SCALES.length - 1];
  for (const s of SCALES) { if ((dx + dy) * s[0] + GAP + 2 * pad <= areaW && (dy + dz) * s[0] + GAP + 2 * pad <= areaH) { scale = s; break; } }
  const k = scale[0];
  const items = [];
  const totalW = (dx + dy) * k + GAP, totalH = (dy + dz) * k + GAP;
  const x0 = SHEET.margin + (areaW - totalW) / 2, y0 = SHEET.margin + (areaH - totalH) / 2;
  // where each view's box sits on the sheet (left, top, width, height)
  const place = {
    top: [x0, y0, dx * k, dy * k],
    front: [x0, y0 + dy * k + GAP, dx * k, dz * k],
    right: [x0 + dx * k + GAP, y0 + dy * k + GAP, dy * k, dz * k],
  };
  for (const [id, v] of Object.entries(views)) {
    const [px, py, , ph] = place[id];
    const map = (p) => [px + (p[0] - v.box.minX) * k, py + ph - (p[1] - v.box.minY) * k];
    for (const [a, b] of v.edges) items.push({ t: 'line', pts: [map(a), map(b)], width: 0.13, gray: 0.45 });
    for (const loop of v.outline) items.push({ t: 'line', pts: loop.map(map), closed: true, width: 0.35, gray: 0 });
    items.push({ t: 'text', x: px, y: py - 2.2, text: VIEWS[id].name.toUpperCase(), size: 2.6, anchor: 'start', gray: 0.4 });
  }
  // dimension lines: two thin extension lines, a line with arrowheads between them, the size in the middle
  const arrow = (x, y, ax, ay) => { const nx = -ay, ny = ax; items.push({ t: 'fill', pts: [[x, y], [x + ax * 2.2 + nx * 0.55, y + ay * 2.2 + ny * 0.55], [x + ax * 2.2 - nx * 0.55, y + ay * 2.2 - ny * 0.55]] }); };
  const dimH = (xa, xb, yEdge, off, text) => {
    const y = yEdge + off, s = Math.sign(off);
    items.push({ t: 'line', pts: [[xa, yEdge + s * 1.5], [xa, y + s * 1.5]], width: 0.13, gray: 0 }, { t: 'line', pts: [[xb, yEdge + s * 1.5], [xb, y + s * 1.5]], width: 0.13, gray: 0 },
      { t: 'line', pts: [[xa, y], [xb, y]], width: 0.13, gray: 0 });
    arrow(xa, y, 1, 0); arrow(xb, y, -1, 0);
    items.push({ t: 'text', x: (xa + xb) / 2, y: y - 1.2, text, size: 3, anchor: 'middle', gray: 0 });
  };
  const dimV = (ya, yb, xEdge, off, text) => {
    const x = xEdge + off, s = Math.sign(off);
    items.push({ t: 'line', pts: [[xEdge + s * 1.5, ya], [x + s * 1.5, ya]], width: 0.13, gray: 0 }, { t: 'line', pts: [[xEdge + s * 1.5, yb], [x + s * 1.5, yb]], width: 0.13, gray: 0 },
      { t: 'line', pts: [[x, ya], [x, yb]], width: 0.13, gray: 0 });
    arrow(x, ya, 0, 1); arrow(x, yb, 0, -1);
    items.push({ t: 'text', x: x - 1.2, y: (ya + yb) / 2, text, size: 3, anchor: 'middle', rotate: -90, gray: 0 });
  };
  const [tx, ty, tw, th] = place.top, [fx, fy, fw, fh] = place.front, [rx, ry, rw] = place.right;
  dimH(tx, tx + tw, ty, -8, fmt(dx, units));
  dimV(ty, ty + th, tx, -8, fmt(dy, units));
  dimV(fy, fy + fh, fx, -8, fmt(dz, units));
  dimH(rx, rx + rw, ry + fh, 8, fmt(dy, units));
  void fw;

  // frame and title block
  const L = SHEET.margin, T = SHEET.margin, R = SHEET.w - SHEET.margin, B = SHEET.h - SHEET.margin, tb = B - SHEET.title;
  items.push({ t: 'line', pts: [[L, T], [R, T], [R, B], [L, B]], closed: true, width: 0.35, gray: 0 }, { t: 'line', pts: [[L, tb], [R, tb]], width: 0.35, gray: 0 });
  const cols = [L, L + 130, L + 175, L + 225, R];
  for (const x of cols.slice(1, -1)) items.push({ t: 'line', pts: [[x, tb], [x, B]], width: 0.2, gray: 0 });
  const cell = (i, label, value) => {
    items.push({ t: 'text', x: cols[i] + 2.5, y: tb + 4.6, text: label, size: 2.3, anchor: 'start', gray: 0.45 }, { t: 'text', x: cols[i] + 2.5, y: tb + 12, text: value, size: 4.2, anchor: 'start', gray: 0 });
  };
  const clean = (s) => String(s).replace(/[^\x20-\x7e]/g, '?').slice(0, 52);
  cell(0, 'TITLE', clean(title));
  cell(1, 'SCALE', scale[1]);
  cell(2, 'OVERALL SIZE', clean(units === 'in' ? `${+(dx / 25.4).toFixed(2)} x ${+(dy / 25.4).toFixed(2)} x ${+(dz / 25.4).toFixed(2)} in` : `${+dx.toFixed(1)} x ${+dy.toFixed(1)} x ${+dz.toFixed(1)} mm`));
  cell(3, 'THIRD-ANGLE VIEWS', clean(date ? date + '  -  DabbleCAD' : 'DabbleCAD'));
  for (const g of geos) g.dispose();
  return { w: SHEET.w, h: SHEET.h, items, scale: scale[1], size: [dx, dy, dz], counts: { outline: Object.values(views).reduce((n, v) => n + v.outline.length, 0), edges: Object.values(views).reduce((n, v) => n + v.edges.length, 0) } };
}

const n3 = (v) => +v.toFixed(3);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function drawingToSVG(d) {
  const out = [`<?xml version="1.0" encoding="UTF-8"?>`, `<svg xmlns="http://www.w3.org/2000/svg" width="${d.w}mm" height="${d.h}mm" viewBox="0 0 ${d.w} ${d.h}">`, `<rect width="${d.w}" height="${d.h}" fill="#ffffff"/>`];
  const gray = (g) => { const v = Math.round((g || 0) * 255).toString(16).padStart(2, '0'); return '#' + v + v + v; };
  for (const it of d.items) {
    if (it.t === 'text') {
      const rot = it.rotate ? ` transform="rotate(${it.rotate} ${n3(it.x)} ${n3(it.y)})"` : '';
      out.push(`<text x="${n3(it.x)}" y="${n3(it.y)}" font-family="Helvetica, Arial, sans-serif" font-size="${it.size}" text-anchor="${it.anchor || 'start'}" fill="${gray(it.gray)}"${rot}>${esc(it.text)}</text>`);
    } else {
      const pts = it.pts.map((p) => `${n3(p[0])} ${n3(p[1])}`).join('L');
      if (it.t === 'fill') out.push(`<path d="M${pts}Z" fill="#000000"/>`);
      else out.push(`<path d="M${pts}${it.closed ? 'Z' : ''}" fill="none" stroke="${gray(it.gray)}" stroke-width="${it.width}" stroke-linejoin="round" stroke-linecap="round"/>`);
    }
  }
  out.push('</svg>');
  return out.join('\n') + '\n';
}

/** A one-page vector PDF, written by hand: lines, filled arrowheads and Helvetica text. */
export function drawingToPDF(d) {
  const pt = 72 / 25.4;
  const c = [];
  // work in millimetres with Y down, like the layout
  c.push(`${n3(pt)} 0 0 ${n3(-pt)} 0 ${n3(d.h * pt)} cm`, '1 J 1 j');
  const pdfText = (s) => String(s).replace(/[\\()]/g, (ch) => '\\' + ch);
  const widthOf = (s, size) => s.length * size * 0.5; // near enough for centring short labels
  for (const it of d.items) {
    if (it.t === 'text') {
      const w = widthOf(it.text, it.size), shift = it.anchor === 'middle' ? -w / 2 : it.anchor === 'end' ? -w : 0;
      const g = n3(it.gray || 0);
      // the page is flipped, so each piece of text is flipped back; rotated text turns about its anchor
      if (it.rotate) {
        const a = (it.rotate * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
        c.push(`BT ${g} g /F1 ${it.size} Tf ${n3(co)} ${n3(si)} ${n3(si)} ${n3(-co)} ${n3(it.x + shift * co)} ${n3(it.y + shift * si)} Tm (${pdfText(it.text)}) Tj ET`);
      } else c.push(`BT ${g} g /F1 ${it.size} Tf 1 0 0 -1 ${n3(it.x + shift)} ${n3(it.y)} Tm (${pdfText(it.text)}) Tj ET`);
    } else {
      const path = it.pts.map((p, i) => `${n3(p[0])} ${n3(p[1])} ${i ? 'l' : 'm'}`).join(' ');
      if (it.t === 'fill') c.push(`0 g ${path} h f`);
      else c.push(`${n3(it.gray || 0)} G ${it.width} w ${path} ${it.closed ? 'h ' : ''}S`);
    }
  }
  const stream = c.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n3(d.w * pt)} ${n3(d.h * pt)}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>`,
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info << /Producer (DabbleCAD) >> >>\nstartxref\n${xref}\n%%EOF\n`;
  return strToU8(pdf);
}

/** Build a drawing file. Returns { data, extension, filterName, layout }. */
export function exportDrawing(editor, format = 'pdf', options = {}) {
  const layout = layoutDrawing(editor, options);
  if (format === 'svg') return { data: drawingToSVG(layout), extension: 'svg', filterName: 'SVG drawing', layout };
  return { data: drawingToPDF(layout), extension: 'pdf', filterName: 'PDF drawing', layout };
}

