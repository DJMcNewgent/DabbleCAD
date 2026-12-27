// Bit library and starting feeds and speeds. All sizes in millimetres.

export const TOOL_TYPES = [['end', 'End mill (flat)'], ['ball', 'Ball nose'], ['vbit', 'V-bit'], ['drill', 'Drill'], ['knife', 'Drag knife']];
// A drag knife is not a bit that spins: `offset` is how far the tip of its blade trails behind the centre of its
// holder, and `dia` is only the width of the slit it is drawn with.
export const KNIFE_WIDTH = 0.5;
export const DEFAULT_KNIFE = { id: 'knife1', name: 'Drag knife', type: 'knife', dia: KNIFE_WIDTH, offset: 4, flutes: 0 };

let seq = 1;
const T = (name, type, dia, extra = {}) => ({ id: 'bit' + seq++, name, type, dia, flutes: 2, ...extra });
export const DEFAULT_TOOLS = [
  T('1/4" end mill', 'end', 6.35), T('1/8" end mill', 'end', 3.175), T('1/16" end mill', 'end', 1.5875), T('1/2" end mill', 'end', 12.7),
  T('6 mm end mill', 'end', 6), T('3 mm end mill', 'end', 3), T('2 mm end mill', 'end', 2), T('1 mm end mill', 'end', 1),
  T('60° V-bit, 1/2"', 'vbit', 12.7, { angle: 60 }), T('90° V-bit, 1/2"', 'vbit', 12.7, { angle: 90 }), T('30° engraving bit, 1/8"', 'vbit', 3.175, { angle: 30, tip: 0.2 }),
  T('1/4" ball nose', 'ball', 6.35), T('1/8" ball nose', 'ball', 3.175), T('1/16" ball nose', 'ball', 1.5875),
  T('1/8" drill', 'drill', 3.175), T('3 mm drill', 'drill', 3), T('5 mm drill', 'drill', 5),
  T('1" surfacing bit', 'end', 25.4, { flutes: 3 }),
  // more of what people own, added after the first set so earlier jobs keep picking the same bits
  T('1/32" end mill', 'end', 0.79375), T('3/8" end mill', 'end', 9.525), T('1/4" downcut end mill', 'end', 6.35), T('1/8" downcut end mill', 'end', 3.175),
  T('1/4" single-flute (plastics)', 'end', 6.35, { flutes: 1 }), T('1/8" single-flute (plastics)', 'end', 3.175, { flutes: 1 }), T('4 mm end mill', 'end', 4), T('8 mm end mill', 'end', 8),
  T('45° V-bit, 1/4"', 'vbit', 6.35, { angle: 45 }), T('120° V-bit, 1/2"', 'vbit', 12.7, { angle: 120 }), T('20° engraving bit, 1/8"', 'vbit', 3.175, { angle: 20, tip: 0.1 }),
  T('1/32" ball nose', 'ball', 0.79375), T('2 mm ball nose', 'ball', 2), T('1 mm drill', 'drill', 1), T('2 mm drill', 'drill', 2), T('6 mm drill', 'drill', 6),
  { ...DEFAULT_KNIFE }, { id: 'knife2', name: 'Small drag knife (vinyl cutter blade)', type: 'knife', dia: KNIFE_WIDTH, offset: 0.25, flutes: 0 },
];

// feed: mm/min for a 6 mm two-flute bit on an ordinary hobby machine; doc: depth per pass as a share of the bit's width
// color: how the material looks in the 3D preview. group: where it is listed. note: something worth knowing before cutting it.
export const MATERIALS = {
  softwood: { name: 'Softwood (pine, cedar)', group: 'Wood', color: '#dcbf8f', feed: 1800, doc: 0.5, rpm: 16000, plunge: 0.3 },
  hardwood: { name: 'Hardwood (oak, maple, walnut)', group: 'Wood', color: '#b07d4f', feed: 1300, doc: 0.4, rpm: 16000, plunge: 0.3 },
  plywood: { name: 'Plywood', group: 'Wood', color: '#d8b684', feed: 1500, doc: 0.5, rpm: 16000, plunge: 0.3 },
  mdf: { name: 'MDF', group: 'Wood', color: '#b99b72', feed: 2000, doc: 0.5, rpm: 16000, plunge: 0.35 },
  acrylic: { name: 'Acrylic', group: 'Plastic', color: '#9bd0e6', feed: 1200, doc: 0.35, rpm: 14000, plunge: 0.25, note: 'A single-flute bit and a fast feed stop it melting.' },
  hdpe: { name: 'HDPE and soft plastics', group: 'Plastic', color: '#e8ecef', feed: 1500, doc: 0.5, rpm: 12000, plunge: 0.3 },
  foam: { name: 'Foam', group: 'Foam and soft', color: '#f2a9c4', feed: 3000, doc: 1.5, rpm: 12000, plunge: 0.5 },
  aluminium: { name: 'Aluminium', group: 'Metal', color: '#c5cad2', feed: 500, doc: 0.1, rpm: 14000, plunge: 0.2, note: 'Shallow passes, and a little cutting fluid or air to clear the chips.' },
  brass: { name: 'Brass', group: 'Metal', color: '#d1b257', feed: 300, doc: 0.08, rpm: 12000, plunge: 0.2 },
  pcb: { name: 'Circuit board (FR4)', group: 'Other', color: '#2f7d50', feed: 400, doc: 0.15, rpm: 20000, plunge: 0.25, note: 'The dust is glass fibre: use extraction and a mask.' },
  bamboo: { name: 'Bamboo', group: 'Wood', color: '#d9c07a', feed: 1300, doc: 0.4, rpm: 16000, plunge: 0.3 },
  birchply: { name: 'Birch plywood', group: 'Wood', color: '#e6cfa3', feed: 1400, doc: 0.45, rpm: 16000, plunge: 0.3 },
  walnut: { name: 'Walnut', group: 'Wood', color: '#6e4b33', feed: 1300, doc: 0.4, rpm: 16000, plunge: 0.3 },
  cherry: { name: 'Cherry', group: 'Wood', color: '#b5693f', feed: 1300, doc: 0.4, rpm: 16000, plunge: 0.3 },
  maple: { name: 'Hard maple', group: 'Wood', color: '#e8d3ab', feed: 1100, doc: 0.35, rpm: 16000, plunge: 0.3 },
  cork: { name: 'Cork', group: 'Foam and soft', color: '#b98d5c', feed: 2000, doc: 1, rpm: 12000, plunge: 0.5 },
  signfoam: { name: 'Sign foam (HDU)', group: 'Foam and soft', color: '#e9dfc4', feed: 2500, doc: 1.2, rpm: 14000, plunge: 0.5 },
  wax: { name: 'Machinable wax', group: 'Foam and soft', color: '#4f79c7', feed: 1800, doc: 0.8, rpm: 12000, plunge: 0.4 },
  linoleum: { name: 'Linoleum', group: 'Foam and soft', color: '#8a8f86', feed: 1500, doc: 0.5, rpm: 12000, plunge: 0.4 },
  pvc: { name: 'PVC foam board', group: 'Plastic', color: '#f3f4f2', feed: 1800, doc: 0.6, rpm: 14000, plunge: 0.35 },
  polycarbonate: { name: 'Polycarbonate', group: 'Plastic', color: '#bcd7e0', feed: 1000, doc: 0.3, rpm: 12000, plunge: 0.25 },
  acetal: { name: 'Acetal (Delrin)', group: 'Plastic', color: '#f0efe9', feed: 1300, doc: 0.4, rpm: 12000, plunge: 0.3 },
  nylon: { name: 'Nylon', group: 'Plastic', color: '#e3dfd2', feed: 1200, doc: 0.35, rpm: 12000, plunge: 0.3 },
  laminate: { name: 'Engraving laminate (two colour)', group: 'Plastic', color: '#2b2f36', feed: 1000, doc: 0.3, rpm: 16000, plunge: 0.3 },
  corian: { name: 'Solid surface (Corian)', group: 'Other', color: '#e7e3da', feed: 900, doc: 0.25, rpm: 14000, plunge: 0.25 },
  carbon: { name: 'Carbon fibre sheet', group: 'Other', color: '#2a2c30', feed: 600, doc: 0.15, rpm: 18000, plunge: 0.2, note: 'The dust is harmful and conducts electricity: cut it wet or with good extraction.' },
  copper: { name: 'Copper', group: 'Metal', color: '#c9794d', feed: 250, doc: 0.06, rpm: 12000, plunge: 0.2 },
};
export const MATERIAL_GROUPS = ['Wood', 'Plastic', 'Foam and soft', 'Metal', 'Other', 'Your materials'];

/**
 * Add the user's own materials ({ key: { name, color, feed, doc, rpm, plunge } }) to the list,
 * replacing any they had before. Built-in materials cannot be overwritten.
 */
export function setCustomMaterials(custom) {
  for (const key of Object.keys(MATERIALS)) if (MATERIALS[key].custom) delete MATERIALS[key];
  for (const [key, m] of Object.entries(custom || {})) {
    if (!m || (MATERIALS[key] && !MATERIALS[key].custom)) continue;
    const num = (v, lo, hi, def) => (isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : def);
    MATERIALS[key] = { name: String(m.name || 'My material').slice(0, 40), group: 'Your materials', color: /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '#cdb893',
      feed: num(m.feed, 20, 20000, 1200), doc: num(m.doc, 0.01, 3, 0.4), rpm: num(m.rpm, 1000, 60000, 16000), plunge: num(m.plunge, 0.05, 1, 0.3), note: m.note ? String(m.note).slice(0, 200) : '', custom: true };
  }
}

/**
 * Sensible starting values for a bit in a material. `strength` scales everything for the machine:
 * 0.6 for a light desktop machine, 1 for a typical belt or screw driven router, 1.4 for a rigid one.
 */
export function recommend(tool, materialKey = 'softwood', { strength = 1, maxFeed = 5000, maxRpm = 24000, minRpm = 0 } = {}) {
  const m = MATERIALS[materialKey] || MATERIALS.softwood;
  // a knife does not spin, and how fast it can be dragged depends on the machine more than on the material
  if (tool.type === 'knife') return { feed: Math.min(maxFeed, 1500), plunge: Math.min(maxFeed, 500), rpm: 0, passDepth: 1000, stepover: 0 };
  const d = Math.max(0.2, tool.dia);
  // small bits break easily, big bits take a lot of power: both run slower than a 6 mm bit
  const size = d <= 6 ? Math.max(0.25, d / 6) : Math.max(0.6, 1 - (d - 6) / 40);
  let feed = m.feed * size * strength;
  let passDepth = d * m.doc * Math.min(1.2, strength);
  let rpm = m.rpm;
  let stepover = d * 0.4;
  if (tool.type === 'vbit') { feed *= 0.8; passDepth = Math.min(d * 0.25, 3 * m.doc * 2); stepover = 0.3; }
  if (tool.type === 'ball') { stepover = d * 0.1; }
  if (tool.type === 'drill') { feed *= 0.5; passDepth = d; rpm = Math.min(rpm, 10000); }
  if (d >= 20) { rpm = Math.min(rpm, 14000); passDepth = Math.min(passDepth, 1); stepover = d * 0.6; }
  feed = Math.min(maxFeed, Math.max(60, feed));
  rpm = Math.max(minRpm, Math.min(maxRpm, rpm));
  const round = (v, to) => Math.max(to, Math.round(v / to) * to);
  return {
    feed: round(feed, 10), plunge: round(feed * (tool.type === 'drill' ? 1 : m.plunge), 10), rpm: round(rpm, 500),
    passDepth: +Math.max(0.1, passDepth).toFixed(2), stepover: +Math.max(0.05, stepover).toFixed(2),
  };
}

export const describeTool = (t) => (t ? `${t.name || t.type}` : 'No bit');
