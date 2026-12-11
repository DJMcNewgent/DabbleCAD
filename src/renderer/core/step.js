// STEP files (.step, .stp): the exact surfaces of a CAD model, read by Open CASCADE
// (WebAssembly, through occt-import-js) and turned into triangles. The reader is several
// megabytes, so nothing of it is loaded until the first STEP file is opened.
import wasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url';

export const STEP_EXTENSIONS = ['step', 'stp'];
export const isStepName = (name) => /\.(step|stp)$/i.test(String(name || ''));
/** The 3D models that the CNC tabs and the Depth Map Studio carve: STL, and STEP through this reader. */
export const MODEL_EXTENSIONS = ['stl', ...STEP_EXTENSIONS];
export const isModelName = (name) => /\.(stl|step|stp)$/i.test(String(name || ''));

// How closely the triangles follow curved surfaces. The first number is the gap allowed between
// a triangle and the true surface, as a share of the model's size; the second is the largest
// turn between neighbouring triangles, in radians (0.25 is 25 segments round a circle).
// Very large files are read more coarsely so that they stay workable.
const FINE = { linearDeflection: 0.0005, angularDeflection: 0.25 };
const COARSE = { linearDeflection: 0.001, angularDeflection: 0.5 };
const COARSE_ABOVE = 12 * 1024 * 1024;

let compiled = null;

/**
 * A fresh reader for every file. The program is compiled once and kept; its memory is not:
 * a reader that has run out of memory cannot be used again, and one that has read a large
 * file would hold on to that memory for as long as the app is open.
 */
async function newReader() {
  if (!compiled) {
    compiled = (async () => {
      const [glue, bytes] = await Promise.all([import('occt-import-js'), fetch(wasmUrl).then((r) => r.arrayBuffer())]);
      return { init: glue.default || glue, module: await WebAssembly.compile(bytes) };
    })();
    compiled.catch(() => { compiled = null; }); // a later file may try again
  }
  const { init, module } = await compiled;
  return new Promise((resolve, reject) => {
    init({
      locateFile: () => wasmUrl,
      instantiateWasm: (imports, done) => {
        WebAssembly.instantiate(module, imports).then((instance) => done(instance, module), reject);
        return {};
      },
      // Open CASCADE reports every oddity of a file as it reads; none of it is for the user
      print: () => {},
      printErr: () => {},
    }).then(resolve, reject);
  });
}

/** One solid (or loose surface) of the file as a triangle list, with the faces it was drawn with. */
function partOf(m) {
  const pos = m.attributes && m.attributes.position && m.attributes.position.array;
  const idx = m.index && m.index.array;
  if (!pos || !idx || idx.length < 3) return null;
  const n = idx.length - (idx.length % 3), tris = n / 3;
  const positions = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = idx[i] * 3;
    positions[i * 3] = pos[v]; positions[i * 3 + 1] = pos[v + 1]; positions[i * 3 + 2] = pos[v + 2];
  }
  // each face of the CAD model becomes a face group, so a whole face can be selected at once
  const faces = Array.isArray(m.brep_faces) ? m.brep_faces : [];
  let groups = null;
  const painted = [];
  if (faces.length > 1) {
    groups = new Int32Array(tris).fill(-1);
    faces.forEach((f, fi) => { for (let t = Math.max(0, f.first); t <= f.last && t < tris; t++) groups[t] = fi; });
  }
  for (const f of faces) if (Array.isArray(f.color)) painted.push({ first: Math.max(0, f.first), last: Math.min(tris - 1, f.last), rgb: f.color });
  return { name: String(m.name || '').trim(), positions, groups, rgb: Array.isArray(m.color) ? m.color : null, faces: painted, triangles: tris };
}

/**
 * Read a STEP file. Returns { tree, parts, triangles }: `parts` is every part with triangles,
 * `tree` the same parts as the file arranges them ({ name, parts, children }).
 * A part is { name, positions (9 numbers a triangle, millimetres), groups (face group of each
 * triangle, or null), rgb (its colour as linear [r, g, b], or null), faces (the faces with a
 * colour of their own: { first, last, rgb }), triangles }.
 */
export async function readStep(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const occt = await newReader();
  let res;
  try {
    res = occt.ReadStepFile(bytes, { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', ...(bytes.length > COARSE_ABOVE ? COARSE : FINE) });
  } catch (err) {
    console.warn('STEP reader failed', err);
    throw new Error(/memory|alloc/i.test(String(err && err.message)) ? 'it is too large to read on this device' : 'the STEP reader stopped on it');
  }
  if (!res || !res.success) throw new Error('it is not a STEP file that can be read');
  const all = (res.meshes || []).map(partOf);
  const walk = (n) => ({
    name: String((n && n.name) || '').trim(),
    parts: ((n && n.meshes) || []).map((i) => all[i]).filter(Boolean),
    children: ((n && n.children) || []).map(walk),
  });
  const parts = all.filter(Boolean);
  if (!parts.length) throw new Error('no solid shapes were found in it');
  return { tree: walk(res.root), parts, triangles: parts.reduce((s, p) => s + p.triangles, 0) };
}

/** Every triangle of a STEP file as one list (9 numbers a triangle, millimetres). */
export async function stepTriangles(data) {
  const { parts } = await readStep(data);
  if (parts.length === 1) return parts[0].positions;
  const out = new Float32Array(parts.reduce((s, p) => s + p.positions.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p.positions, at); at += p.positions.length; }
  return out;
}
