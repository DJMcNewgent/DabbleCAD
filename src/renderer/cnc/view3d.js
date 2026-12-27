// 3D view of a CNC job: the stock, the cutter path, the simulated result and the bit itself.
// Z is up. Coordinates are job coordinates (Z = 0 at the top of the material).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { drawSafely, onContextRestored } from '../view/glcontext.js';

const WOOD = new THREE.Color('#dcbf8f'), CUT = new THREE.Color('#9a6a3c'), DEEP = new THREE.Color('#5d3d22');

/**
 * Which way the surface faces at every point of a height grid, for lighting a carved form smoothly.
 * On a gentle slope it is the slope there. Beside a wall the grid cannot say (the wall is one square
 * wide), so it is taken from a blurred copy of the grid: that follows the run of the wall, and the
 * wall is lit evenly instead of square by square.
 */
let softA = null, softB = null, softC = null, softX = null, softY = null, softW = null, softK = null;
const RING = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, 1, 1, -1, -1, -1];
function softNormals(H, nx, ny, cell, N) {
  const n = nx * ny;
  if (!softA || softA.length !== n) { softA = new Float32Array(n); softB = new Float32Array(n); softX = new Float32Array(n); softY = new Float32Array(n); softW = new Uint8Array(n); softC = new Float32Array(n); softK = new Uint8Array(n); }
  // (wide enough to take in several steps of a wall that runs at a slant across the grid)
  const R = 5, blur = (src, dst, step, len, lines, lineStep) => {
    for (let q = 0; q < lines; q++) {
      const base = q * lineStep;
      let sum = 0, cnt = 0;
      for (let i = 0; i <= R && i < len; i++) { sum += src[base + i * step]; cnt++; }
      for (let i = 0; i < len; i++) {
        dst[base + i * step] = sum / cnt;
        const add = i + R + 1, drop = i - R;
        if (add < len) { sum += src[base + add * step]; cnt++; }
        if (drop >= 0) { sum -= src[base + drop * step]; cnt--; }
      }
    }
  };
  blur(H, softA, 1, nx, ny, nx); blur(softA, softB, nx, ny, nx, 1);
  blur(softB, softA, 1, nx, ny, nx); blur(softA, softB, nx, ny, nx, 1);
  const lim = cell * 2.5, inv = 1 / cell, dead = 0.012, B = softB, W = softW;
  // the points that stand at the top or the foot of a wall
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
    const z = H[k];
    W[k] = (i > 0 && Math.abs(H[k - 1] - z) >= lim) || (i < nx - 1 && Math.abs(H[k + 1] - z) >= lim) || (j > 0 && Math.abs(H[k - nx] - z) >= lim) || (j < ny - 1 && Math.abs(H[k + nx] - z) >= lim) ? 1 : 0;
  }
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
    // (a point beside a wall is often nicked a little by the round side of the bit: the slope of the
    // surface next to it is taken without it, or every nick shows as a dark tooth)
    const z = H[k], l = i > 0 && !W[k - 1] ? H[k - 1] : z, r = i < nx - 1 && !W[k + 1] ? H[k + 1] : z, d = j > 0 && !W[k - nx] ? H[k - nx] : z, u = j < ny - 1 && !W[k + nx] ? H[k + nx] : z;
    const sx = i > 0 && i < nx - 1 ? 2 : 1, sy = j > 0 && j < ny - 1 ? 2 : 1;
    let gx, gy;
    softX[k] = 0; softY[k] = 0;
    if (!W[k]) {
      gx = Math.abs(r - l) < dead ? 0 : ((r - l) * inv) / sx; gy = Math.abs(u - d) < dead ? 0 : ((u - d) * inv) / sy;
    } else {
      gx = (((i < nx - 1 ? B[k + 1] : B[k]) - (i > 0 ? B[k - 1] : B[k])) * inv) / sx;
      gy = (((j < ny - 1 ? B[k + nx] : B[k]) - (j > 0 ? B[k - nx] : B[k])) * inv) / sy;
      // a wall is upright: only which way it faces is taken from the blurred copy, so every square
      // of it is lit alike (how steep the blur makes it changes from square to square, in stripes)
      const g = Math.sqrt(gx * gx + gy * gy);
      if (g > 1e-6) { gx *= 6 / g; gy *= 6 / g; }
    }
    const f = 1 / Math.sqrt(gx * gx + gy * gy + 1);
    N[k * 3] = -gx * f; N[k * 3 + 1] = -gy * f; N[k * 3 + 2] = f;
  }
}

export class PathView3D {
  constructor(container, { antialias = true } = {}) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.localClippingEnabled = true;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'cnc-view3d-canvas';
    this.canvas.setAttribute('aria-label', '3D view of the job');
    container.appendChild(this.canvas);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 1, 20000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(150, -260, 240);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(150, 150, 0);
    this.controls.enableDamping = false;
    this.controls.zoomSpeed = 1.4;
    this.controls.addEventListener('change', () => this.render());
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x80858f, 1.5));
    this.sun = new THREE.DirectionalLight(0xffffff, 1.6);
    this.sun.position.set(-0.5, -0.8, 1.4);
    this.scene.add(this.sun);
    this.stockGroup = new THREE.Group();
    this.pathGroup = new THREE.Group();
    this.toolGroup = new THREE.Group();
    this.toolGroup.visible = false;
    this.scene.add(this.stockGroup, this.pathGroup, this.toolGroup);
    this.stock = { x0: 0, y0: 0, w: 300, h: 300, t: 18 };
    this.showPath = true;
    this.colors = { top: WOOD.clone(), cut: CUT.clone(), deep: DEEP.clone() };
    this.setTheme();
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    onContextRestored(this.renderer, () => this.render());
  }

  setTheme() {
    const light = document.documentElement.dataset.theme === 'light';
    this.scene.background = new THREE.Color(light ? '#e4e9f0' : '#14161b');
    this.render();
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  render() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = null; drawSafely(this.renderer, () => this.renderer.render(this.scene, this.camera)); });
  }

  _empty(group) {
    for (const o of [...group.children]) { group.remove(o); o.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }); }
  }

  /** Show the stock as a particular material: its own colour on top, darker where it has been cut. */
  setMaterialColor(hex) {
    const top = new THREE.Color(hex || '#dcbf8f');
    const hsl = { h: 0, s: 0, l: 0 };
    top.getHSL(hsl);
    // cut faces are a darker, slightly richer shade of the same colour (lighter instead on very dark materials)
    const dark = hsl.l < 0.25;
    this.colors = {
      top,
      cut: new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.1), dark ? hsl.l + 0.16 : hsl.l * 0.7),
      deep: new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.15), dark ? hsl.l + 0.3 : hsl.l * 0.42),
    };
    this.render();
  }

  /** stock: { x0, y0, w, h, t }; solid = draw the block itself (off when a simulated surface is shown). */
  setStock(stock, solid = true) {
    this.stock = { ...stock };
    this._empty(this.stockGroup);
    this.surface = null;
    this.underMesh = null; this.edgeMesh = null; this.under = null;
    // zTop: where the top of the stock is in the program's coordinates (0, or the thickness when Z zero is the bed)
    const { x0, y0, w, h, t } = stock, top = stock.zTop || 0;
    const box = new THREE.BoxGeometry(w, h, t);
    box.translate(x0 + w / 2, y0 + h / 2, top - t / 2);
    if (solid) this.stockGroup.add(new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: this.colors.top, roughness: 0.9, transparent: true, opacity: 0.55, depthWrite: false })));
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0x8b98aa }));
    this.stockGroup.add(edges);
    // the machine bed under the stock
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.3, h * 1.3), new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 1 }));
    bed.position.set(x0 + w / 2, y0 + h / 2, top - t - 0.05);
    this.stockGroup.add(bed);
    // XYZ zero marker
    const axis = (dir, color) => { const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), dir]); return new THREE.Line(g, new THREE.LineBasicMaterial({ color })); };
    const len = Math.max(10, Math.min(w, h) * 0.12);
    this.stockGroup.add(axis(new THREE.Vector3(len, 0, 0), 0xef5350), axis(new THREE.Vector3(0, len, 0), 0x66bb6a), axis(new THREE.Vector3(0, 0, len), 0x42a5f5));
    this.render();
  }

  /** moves: [{ x, y, z, rapid }] (x / y may be null on the very first lift). */
  setPath(moves) {
    this._empty(this.pathGroup);
    this.moveCount = 0;
    const pos = [], col = [];
    let prev = null;
    const light = document.documentElement.dataset.theme === 'light';
    const cCut = light ? [0.1, 0.35, 0.9] : [0.35, 0.72, 1], cRapid = [0.95, 0.4, 0.35], cPlunge = [0.3, 0.8, 0.45];
    this.segOfMove = new Int32Array(moves.length);
    let segs = 0;
    moves.forEach((m, i) => {
      const p = [m.x ?? (prev ? prev[0] : NaN), m.y ?? (prev ? prev[1] : NaN), m.z];
      if (prev && isFinite(prev[0]) && isFinite(p[0])) {
        pos.push(prev[0], prev[1], prev[2], p[0], p[1], p[2]);
        const c = m.rapid ? cRapid : Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 1e-6 ? cPlunge : cCut;
        col.push(...c, ...c);
        segs += 1;
      }
      this.segOfMove[i] = segs;
      prev = p;
    });
    this.moveCount = moves.length;
    if (!segs) { this.render(); return; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }));
    // the part of the job that has already run, drawn over the top in a second colour
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', g.getAttribute('position'));
    g2.setDrawRange(0, 0);
    this.doneLines = new THREE.LineSegments(g2, new THREE.LineBasicMaterial({ color: 0xffa726, depthTest: false }));
    this.doneLines.renderOrder = 2;
    this.pathGroup.add(this.lines, this.doneLines);
    this.pathGroup.visible = this.showPath;
    this.render();
  }

  setPathVisible(on) { this.showPath = on; this.pathGroup.visible = on; this.render(); }

  /** Highlight the first n moves as done. */
  setProgress(n) {
    if (!this.doneLines) return;
    const segs = n <= 0 ? 0 : this.segOfMove[Math.min(n, this.moveCount) - 1] || 0;
    this.doneLines.geometry.setDrawRange(0, segs * 2);
    this.render();
  }

  /** Show (or refresh) the simulated surface from a Simulator. */
  setSurface(sim) {
    const { nx, ny, cell, H, stock } = sim;
    if (!this.surface || this.surface.userData.nx !== nx || this.surface.userData.ny !== ny) {
      if (this.surface) { this.stockGroup.remove(this.surface); this.surface.geometry.dispose(); this.surface.material.dispose(); }
      this.surface = this._surfaceMesh(nx, ny, false);
      const pos = this.surface.geometry.getAttribute('position').array;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3; pos[k] = stock.x0 + Math.min(stock.w, i * cell); pos[k + 1] = stock.y0 + Math.min(stock.h, j * cell); }
      this.stockGroup.add(this.surface);
    }
    const pos = this.surface.geometry.getAttribute('position'), o = { x: 0, y: 0 };
    const cu = this.surface.material.userData.carve;
    cu.uTop.value.copy(this.colors.top); cu.uCut.value.copy(this.colors.cut); cu.uDeep.value.copy(this.colors.deep); cu.uThick.value = Math.max(0.01, stock.t);
    // a finishing pass that skims the top by a hundredth of a millimetre has not cut it
    cu.uSkin.value = sim.soft ? 0.03 : 0.004;
    const x1 = stock.x0 + stock.w, y1 = stock.y0 + stock.h;
    // points beside a wall are drawn on the edge the bit really cut, so walls are smooth, not stepped
    if (!this._px || this._px.length !== H.length) { this._px = new Float64Array(H.length); this._py = new Float64Array(H.length); }
    const px = this._px, py = this._py;
    const kind = sim.soft ? null : sim.layout(px, py);
    if (sim.soft) {
      // a carved form (a whole part): every point stays on the grid and is lit from the lie of the surface around it
      const sn = this.surface.geometry.getAttribute('aSmoothN'), sm = this.surface.geometry.getAttribute('aSmooth');
      softNormals(H, nx, ny, cell, sn.array);
      for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) { px[k] = stock.x0 + i * cell + softX[k]; py[k] = stock.y0 + j * cell + softY[k]; }
      sm.array.fill(1);
      sn.needsUpdate = true; sm.needsUpdate = true;
    } else {
      // the slope at every point that is not beside a wall
      const sn = this.surface.geometry.getAttribute('aSmoothN'), sm = this.surface.geometry.getAttribute('aSmooth'), N = sn.array, S = sm.array;
      const lim = cell * 2.5, inv = 1 / cell;
      for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
        const z = H[k], l = i > 0 ? H[k - 1] : z, r = i < nx - 1 ? H[k + 1] : z, d = j > 0 ? H[k - nx] : z, u2 = j < ny - 1 ? H[k + nx] : z;
        const ok = !kind[k] && Math.abs(l - z) < lim && Math.abs(r - z) < lim && Math.abs(d - z) < lim && Math.abs(u2 - z) < lim;
        S[k] = ok ? 1 : 0;
        const gx = ((r - l) * inv) / (i > 0 && i < nx - 1 ? 2 : 1), gy = ((u2 - d) * inv) / (j > 0 && j < ny - 1 ? 2 : 1), f = 1 / Math.sqrt(gx * gx + gy * gy + 1);
        N[k * 3] = -gx * f; N[k * 3 + 1] = -gy * f; N[k * 3 + 2] = f;
      }
      sn.needsUpdate = true; sm.needsUpdate = true;
    }
    void o; void cell;
    for (let k = 0; k < H.length; k++) {
      pos.array[k * 3] = Math.max(stock.x0, Math.min(x1, px[k]));
      pos.array[k * 3 + 1] = Math.max(stock.y0, Math.min(y1, py[k]));
      pos.array[k * 3 + 2] = H[k];
    }
    pos.needsUpdate = true;
    this.surface.geometry.computeBoundingSphere();
    this._linkUnder(sim);
    this._applyFinished();
    this.render();
  }

  /** A grid of nx by ny points as a mesh, coloured by how deep it is cut. under: it is the other face of the stock. */
  _surfaceMesh(nx, ny, under) {
    const g = new THREE.BufferGeometry();
    const idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
    let q = 0;
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; idx[q++] = a; idx[q++] = b; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = c; }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nx * ny * 3), 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setAttribute('aSmoothN', new THREE.BufferAttribute(new Float32Array(nx * ny * 3), 3));
    g.setAttribute('aSmooth', new THREE.BufferAttribute(new Float32Array(nx * ny), 1));
    // how high the other face of the stock is at this point: where the two meet, the stock is cut through
    g.setAttribute('aOther', new THREE.BufferAttribute(new Float32Array(nx * ny).fill(under ? 1e6 : -1e6), 1));
    // The colour goes by height, worked out for every pixel: the untouched top in one colour, anything
    // cut in another that darkens with depth. (Coloured corner by corner, an upright wall came out as a
    // row of light and dark teeth.)
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true, side: THREE.DoubleSide });
    const u = { uTop: { value: new THREE.Color() }, uCut: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() }, uThick: { value: 1 }, uFlip: { value: under ? 1 : 0 }, uBase: { value: 0 }, uSkin: { value: under ? 0.03 : 0.004 } };
    mat.userData.carve = u;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCarveZ;\nattribute vec3 aSmoothN;\nattribute float aSmooth;\nattribute float aOther;\nvarying vec3 vSmoothN;\nvarying float vSmooth;\nvarying float vOther;\nvarying float vOwnZ;\nuniform float uFlip;\nuniform float uBase;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCarveZ = uFlip > 0.5 ? uBase - position.z : position.z;\nvOwnZ = position.z;\nvOther = aOther;\nvSmoothN = normalMatrix * aSmoothN;\nvSmooth = aSmooth;');
      // A gently sloping surface (a relief) is lit smoothly, from the slope at each point; a triangle that
      // touches a wall keeps its own flat face, so walls stay crisp.
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCarveZ;\nvarying vec3 vSmoothN;\nvarying float vSmooth;\nvarying float vOther;\nvarying float vOwnZ;\nuniform vec3 uTop;\nuniform vec3 uCut;\nuniform vec3 uDeep;\nuniform float uThick;\nuniform float uFlip;\nuniform float uSkin;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (vSmooth > 0.999) { vec3 sn = normalize(vSmoothN); normal = dot(sn, normal) < 0.0 ? -sn : sn; }')
        .replace('#include <color_fragment>', 'if (uFlip > 0.5 ? vOther <= vOwnZ + 0.002 : vOther >= vOwnZ - 0.002) discard;\ndiffuseColor.rgb = vCarveZ > -uSkin ? uTop : mix(uCut, uDeep, clamp(-vCarveZ / uThick, 0.0, 1.0));');
    };
    const mesh = new THREE.Mesh(g, mat);
    mesh.userData = { nx, ny };
    return mesh;
  }

  /**
   * The other face of the stock, as a second simulation has left it: a part that is carved from both
   * sides is seen whole. sim: that side's Simulator (null takes it away). flip: how the material was
   * turned to cut it, 'x' (left to right) or 'y' (front to back).
   */
  setUnder(sim, flip = 'x') {
    if (this.underMesh) { this.stockGroup.remove(this.underMesh); this.underMesh.geometry.dispose(); this.underMesh.material.dispose(); this.underMesh = null; }
    if (this.edgeMesh) { this.stockGroup.remove(this.edgeMesh); this.edgeMesh.geometry.dispose(); this.edgeMesh.material.dispose(); this.edgeMesh = null; }
    this.under = sim ? { sim, flip } : null;
    if (!sim) { if (this.surface && this._linked) { this.surface.geometry.getAttribute('aOther').array.fill(-1e6); this.surface.geometry.getAttribute('aOther').needsUpdate = true; this._linked = false; } this.render(); return; }
    const { nx, ny, cell, H, stock } = sim, t = stock.t, fx = flip === 'x';
    const mesh = this._surfaceMesh(nx, ny, true), g = mesh.geometry;
    const pos = g.getAttribute('position').array, N = g.getAttribute('aSmoothN').array, S = g.getAttribute('aSmooth').array;
    const lim = cell * 2.5, inv = 1 / cell;
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      const x = stock.x0 + Math.min(stock.w, i * cell), y = stock.y0 + Math.min(stock.h, j * cell);
      pos[k * 3] = fx ? 2 * stock.x0 + stock.w - x : x;
      pos[k * 3 + 1] = fx ? y : 2 * stock.y0 + stock.h - y;
      pos[k * 3 + 2] = -t - H[k];
      void lim; void inv;
    }
    // the same slopes as the top face has, turned over with the material
    softNormals(H, nx, ny, cell, N);
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      const x = stock.x0 + Math.min(stock.w, i * cell) + softX[k], y = stock.y0 + Math.min(stock.h, j * cell) + softY[k];
      pos[k * 3] = fx ? 2 * stock.x0 + stock.w - x : x;
      pos[k * 3 + 1] = fx ? y : 2 * stock.y0 + stock.h - y;
    }
    for (let k = 0; k < H.length; k++) { N[k * 3] = fx ? -N[k * 3] : N[k * 3]; N[k * 3 + 1] = fx ? N[k * 3 + 1] : -N[k * 3 + 1]; N[k * 3 + 2] = -N[k * 3 + 2]; }
    S.fill(1);
    const cu = mesh.material.userData.carve;
    cu.uTop.value.copy(this.colors.top); cu.uCut.value.copy(this.colors.cut); cu.uDeep.value.copy(this.colors.deep); cu.uThick.value = Math.max(0.01, t); cu.uBase.value = -t;
    g.computeBoundingSphere();
    this.underMesh = mesh;
    this.stockGroup.add(mesh);
    // with both faces drawn the material is a slab: close its four edges, so the inside is not seen from the side
    {
      const x0 = stock.x0, y0 = stock.y0, x1 = x0 + stock.w, y1 = y0 + stock.h;
      const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], v = [];
      for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; v.push(a[0], a[1], 0, a[0], a[1], -t, b[0], b[1], -t, a[0], a[1], 0, b[0], b[1], -t, b[0], b[1], 0); }
      const eg = new THREE.BufferGeometry();
      eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
      eg.computeVertexNormals();
      this.edgeMesh = new THREE.Mesh(eg, new THREE.MeshLambertMaterial({ color: this.colors.cut.clone(), side: THREE.DoubleSide }));
      this.stockGroup.add(this.edgeMesh);
    }
    this._applyFinished();
    this.render();
  }

  /**
   * The finished piece, drawn from the design itself instead of from the grid of heights: the part as
   * the model's own triangles and the frame cut along a smooth line. (A grid of heights cannot draw an
   * upright wall without steps, however fine it is.) spec: see finishedSpec in twoside.js; null takes
   * it away. It is shown with showFinished.
   */
  setFinished(spec) {
    if (this.finished) { this.scene.remove(this.finished); this.finished.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }); }
    this.finished = null;
    if (!spec) { this._applyFinished(); this.render(); return; }
    const g = new THREE.Group(), st = spec.stock, t = spec.t;
    const x0 = st.x0, y0 = st.y0, x1 = x0 + st.w, y1 = y0 + st.h;
    const depth = spec.final ? t : Math.max(0.01, Math.min(t, spec.floor));
    const material = () => {
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
      const u = { uTop: { value: this.colors.top.clone() }, uCut: { value: this.colors.cut.clone() }, uDeep: { value: this.colors.deep.clone() }, uThick: { value: Math.max(0.01, t) } };
      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, u);
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWorldZ;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldZ = (modelMatrix * vec4(transformed, 1.0)).z;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWorldZ;\nuniform vec3 uTop;\nuniform vec3 uCut;\nuniform vec3 uDeep;\nuniform float uThick;')
          .replace('#include <color_fragment>', 'diffuseColor.rgb = vWorldZ > -0.03 ? uTop : mix(uCut, uDeep, clamp(-vWorldZ / uThick, 0.0, 1.0));');
      };
      return mat;
    };
    const ring = (pts, Kind) => { const p = new Kind(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); return p; };
    // the frame: the material with the channel (and the pin holes) cut out of it
    const frame = ring([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], THREE.Shape);
    for (const hole of spec.holes) frame.holes.push(ring(hole, THREE.Path));
    for (const p of spec.pins) { const c = new THREE.Path(); c.absarc(p.x, p.y, p.r, 0, Math.PI * 2, true); frame.holes.push(c); }
    let geo = new THREE.ExtrudeGeometry([frame, ...spec.islands.map((l) => ring(l, THREE.Shape))], { depth, bevelEnabled: false, curveSegments: 16 });
    geo.translate(0, 0, -depth);
    geo.deleteAttribute('uv');
    g.add(new THREE.Mesh(toCreasedNormals(geo, Math.PI / 5), material()));
    // with only one side cut, the rest of the thickness is still solid under the channel
    if (!spec.final && depth < t - 0.01) { const box = new THREE.BoxGeometry(st.w, st.h, t - depth); box.translate(x0 + st.w / 2, y0 + st.h / 2, -(depth + t) / 2); g.add(new THREE.Mesh(box, material())); }
    for (const b of spec.tabs) {
      const top = b.zTop, bot = spec.final ? b.zBot : -depth;
      if (!(top - bot > 0.01)) continue;
      const box = new THREE.BoxGeometry(b.to - b.from, b.w, top - bot);
      box.translate((b.from + b.to) / 2, 0, (top + bot) / 2);
      box.rotateZ(Math.atan2(b.oy, b.ox));
      box.translate(b.x, b.y, 0);
      g.add(new THREE.Mesh(box, material()));
    }
    for (const pos of spec.parts) {
      // seen from outside: if laying the model on the material has turned it inside out, every triangle is turned back
      let vol = 0;
      for (let i = 0; i < pos.length; i += 9) vol += pos[i] * (pos[i + 4] * pos[i + 8] - pos[i + 5] * pos[i + 7]) - pos[i + 1] * (pos[i + 3] * pos[i + 8] - pos[i + 5] * pos[i + 6]) + pos[i + 2] * (pos[i + 3] * pos[i + 7] - pos[i + 4] * pos[i + 6]);
      if (vol < 0) for (let i = 0; i < pos.length; i += 9) for (let q = 0; q < 3; q++) { const v = pos[i + 3 + q]; pos[i + 3 + q] = pos[i + 6 + q]; pos[i + 6 + q] = v; }
      let pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      pg = toCreasedNormals(pg, Math.PI / 5);
      const mat = material();
      // with only one side cut, the lower half of the part is still inside the material
      if (!spec.final) mat.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, 1), depth + 0.005)];
      g.add(new THREE.Mesh(pg, mat));
    }
    if (spec.final) {
      // the piece lies turned over: side B is up
      g.matrixAutoUpdate = false;
      if (spec.flip === 'y') g.matrix.set(1, 0, 0, 0, 0, -1, 0, 2 * y0 + st.h, 0, 0, -1, -t, 0, 0, 0, 1);
      else g.matrix.set(-1, 0, 0, 2 * x0 + st.w, 0, 1, 0, 0, 0, 0, -1, -t, 0, 0, 0, 1);
    }
    this.finished = g;
    this.scene.add(g);
    this._applyFinished();
    this.render();
  }

  /** Show the finished piece in place of the simulated surface (or the surface again). */
  showFinished(on) {
    on = !!on;
    if (this._finishedOn === on) return;
    this._finishedOn = on;
    this._applyFinished();
    this.render();
  }

  _applyFinished() {
    const on = !!this._finishedOn && !!this.finished;
    if (this.finished) this.finished.visible = on;
    for (const m of [this.surface, this.underMesh, this.edgeMesh]) if (m) m.visible = !on;
  }

  /** Tell each face of the stock how high the other one is, so the places cut right through are left open. */
  _linkUnder(sim) {
    const top = this.surface.geometry.getAttribute('aOther');
    const u = this.under, mesh = this.underMesh;
    if (!u || !mesh || u.sim.nx !== sim.nx || u.sim.ny !== sim.ny) {
      if (this._linked) { top.array.fill(-1e6); top.needsUpdate = true; this._linked = false; }
      return;
    }
    const { nx, ny, H, stock } = sim, uH = u.sim.H, fx = u.flip === 'x', t = stock.t;
    const other = mesh.geometry.getAttribute('aOther'), a = top.array, b = other.array;
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      const km = fx ? j * nx + (nx - 1 - i) : (ny - 1 - j) * nx + i;
      a[k] = -t - uH[km];
      b[km] = H[k];
    }
    top.needsUpdate = true; other.needsUpdate = true;
    this._linked = true;
  }

  /** Put the bit at a position (null hides it). */
  setTool(p, tool, blade) {
    if (!p) { if (this.toolGroup.visible) { this.toolGroup.visible = false; this.render(); } return; }
    const key = tool ? [tool.type, tool.dia, tool.angle, tool.offset].join('|') : 'none';
    const knife = !!tool && tool.type === 'knife';
    // a drag knife is drawn turned the way its blade points; everything else is round
    this.toolGroup.rotation.z = knife && blade ? Math.atan2(blade[1], blade[0]) : 0;
    if (this.toolGroup.userData.key !== key) {
      this._empty(this.toolGroup);
      let r = tool ? tool.dia / 2 : 3;
      const mat = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, metalness: 0.6, roughness: 0.35 });
      let tipH = 0;
      if (knife) {
        // the blade: its tip trails behind the centre of the holder by the blade offset
        const d = tool.offset || 0, bh = Math.max(8, d * 2), bw = Math.max(3, d + 2);
        const shape = new THREE.Shape([new THREE.Vector2(-d, 0), new THREE.Vector2(-d + bw, bh), new THREE.Vector2(-d, bh)]);
        const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false }), mat);
        edge.rotation.x = Math.PI / 2; edge.position.y = 0.3;
        this.toolGroup.add(edge);
        tipH = bh; r = Math.max(4, d + 1);
      } else if (tool && tool.type === 'vbit') {
        tipH = r / Math.tan(((tool.angle || 60) / 2) * Math.PI / 180);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(r, tipH, 24), mat);
        cone.rotation.x = -Math.PI / 2; cone.position.z = tipH / 2;
        this.toolGroup.add(cone);
      } else if (tool && tool.type === 'ball') {
        tipH = r;
        const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 12), mat);
        ball.position.z = r;
        this.toolGroup.add(ball);
      }
      const len = Math.max(20, r * 6);
      const shank = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 24), mat);
      shank.rotation.x = Math.PI / 2; shank.position.z = tipH + len / 2;
      this.toolGroup.add(shank);
      this.toolGroup.userData.key = key;
    }
    this.toolGroup.position.set(p[0], p[1], p[2]);
    this.toolGroup.visible = true;
    this.render();
  }

  view(name = 'iso') {
    const s = this.stock, cx = s.x0 + s.w / 2, cy = s.y0 + s.h / 2, d = Math.max(s.w, s.h, 40);
    this.controls.target.set(cx, cy, (s.zTop || 0) - s.t / 2);
    if (name === 'top') this.camera.position.set(cx, cy - 0.001, d * 2);
    else if (name === 'front') this.camera.position.set(cx, cy - d * 2.2, d * 0.3);
    else this.camera.position.set(cx - d * 0.75, cy - d * 1.55, d * 1.25);
    this.camera.near = Math.max(0.5, d / 400); this.camera.far = d * 40;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.render();
  }
}
