// "My printer": the facts about a 3D printer that the print tools share. The bed, the nozzle,
// the plastic, and the fit: how much room a part needs to slide into a hole on this printer.
// The fit is measured once with a printed test piece (see the Fit Test generator).

/** The gap (mm, on each side) the generators' own clearances were drawn for. */
export const BASE_GAP = 0.2;

// density in g/cm3, nozzle and bed temperatures in degrees C, fan in percent
export const MATERIALS = {
  PLA: { density: 1.24, nozzle: 210, bed: 60, fan: 100 },
  PETG: { density: 1.27, nozzle: 240, bed: 80, fan: 50 },
  ABS: { density: 1.04, nozzle: 250, bed: 100, fan: 0 },
  ASA: { density: 1.07, nozzle: 255, bed: 100, fan: 20 },
  TPU: { density: 1.21, nozzle: 225, bed: 50, fan: 100 },
};

export const DEFAULT_PRINTER = Object.freeze({
  bed: { x: 220, y: 220, z: 250 },
  nozzle: 0.4, // mm
  layer: 0.2, // mm
  fit: BASE_GAP, // mm on each side for a sliding fit
  material: 'PLA',
  walls: 2,
  infill: 15, // percent
  ease: 0, // mm taken off the bottom edge at export, against a first layer that spreads
  origin: 'corner', // where the printer's X0 Y0 is: 'corner' (front left) or 'center'
});

// build volumes of common printers: name, X, Y, Z in millimetres
export const PRINTER_BEDS = [
  ['Bambu Lab A1 mini', 180, 180, 180], ['Bambu Lab X1 / P1 / A1', 256, 256, 256], ['Prusa MK4 / MK3S+', 250, 210, 220], ['Prusa MINI+', 180, 180, 180],
  ['Prusa XL', 360, 360, 360], ['Creality Ender 3', 220, 220, 250], ['Creality K1', 220, 220, 250], ['Creality Ender 5 Plus', 350, 350, 400],
  ['Anycubic Kobra 2', 220, 220, 250], ['Elegoo Neptune 4', 225, 225, 265], ['Ultimaker S5', 330, 240, 300],
];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, def, lo, hi) => (isFinite(+v) && v !== null && v !== '' ? clamp(+v, lo, hi) : def);

/** A complete printer profile from saved settings (which may hold only some of it, or the older `bed`). */
export function printerOf(settings) {
  const s = settings || {}, p = s.printer || {}, bed = { ...DEFAULT_PRINTER.bed, ...(s.bed || {}), ...(p.bed || {}) };
  return {
    bed: { x: num(bed.x, 220, 20, 2000), y: num(bed.y, 220, 20, 2000), z: num(bed.z, 250, 20, 2000) },
    nozzle: num(p.nozzle, DEFAULT_PRINTER.nozzle, 0.1, 2),
    layer: num(p.layer, DEFAULT_PRINTER.layer, 0.04, 1.2),
    fit: num(p.fit, DEFAULT_PRINTER.fit, 0, 0.6),
    material: MATERIALS[p.material] ? p.material : DEFAULT_PRINTER.material,
    walls: Math.round(num(p.walls, DEFAULT_PRINTER.walls, 1, 10)),
    infill: num(p.infill, DEFAULT_PRINTER.infill, 0, 100),
    ease: num(p.ease, DEFAULT_PRINTER.ease, 0, 1),
    origin: p.origin === 'center' ? 'center' : 'corner',
  };
}

let gap = BASE_GAP;
/** The gap on each side that gives a sliding fit on this printer (mm). */
export const fitGap = () => gap;
export function setFitGap(v) { gap = num(v, BASE_GAP, 0, 0.6); }

/**
 * A clearance drawn for an ordinary printer, moved by how much looser or tighter this one prints.
 * Rounded to 0.05 mm, the step of the clearance boxes.
 */
export function fitted(def, min = 0, max = 1) {
  return clamp(Math.round((def + gap - BASE_GAP) * 20) / 20, min, max);
}

/**
 * How much plastic a print takes: the outside is printed solid to the thickness of the walls and
 * the inside is filled to `infill` percent. volume in mm3, area in mm2. Returns grams, the length
 * of 1.75 mm filament in metres, and the volume printed in cm3. An estimate: a slicer is exact.
 */
export function plasticUse(volume, area, printer) {
  const p = printer || DEFAULT_PRINTER;
  const skin = Math.min(volume, area * p.walls * p.nozzle * 1.1);
  const printed = skin + (volume - skin) * (p.infill / 100);
  const density = (MATERIALS[p.material] || MATERIALS.PLA).density;
  return { cm3: printed / 1000, grams: (printed / 1000) * density, metres: printed / (Math.PI * 0.875 * 0.875) / 1000 };
}
