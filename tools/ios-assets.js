// Draw the iPad app's icon and launch image: node tools/ios-assets.js
//
// Both are drawn from the shapes of build/icon.svg, so there is nothing to install. The App
// Store wants a square 1024 x 1024 icon with no transparency (iPadOS rounds the corners
// itself), which is why the icon is not simply the desktop one scaled up.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const assets = path.resolve(__dirname, '..', 'iOS', 'App', 'App', 'Assets.xcassets');
const BLUE = [0x4f, 0x5b, 0xd5], WHITE = [255, 255, 255], ORANGE = [0xff, 0x9f, 0x43], DARK = [0x16, 0x18, 0x1d];

/** The colour of the logo at a point of its 32 x 32 drawing; null outside the rounded tile. */
function logo(x, y, tile) {
  if ((x - 24) ** 2 + (y - 23) ** 2 <= 2.6 ** 2) return ORANGE;
  const bowl = (r) => x > 15 && (x - 15) ** 2 + (y - 16) ** 2 <= r * r;
  const letter = (x >= 9.5 && x <= 15 && y >= 8 && y <= 24) || bowl(8);
  const hole = (x >= 13.5 && x <= 15 && y >= 12 && y <= 20) || bowl(4);
  if (letter && !hole) return WHITE;
  if (!tile) return BLUE;
  // the tile of the desktop icon: a square from 1.5 to 30.5 with corners of radius 7.5
  const dx = Math.max(9 - x, x - 23, 0), dy = Math.max(9 - y, y - 23, 0);
  return x >= 1.5 && x <= 30.5 && y >= 1.5 && y <= 30.5 && dx * dx + dy * dy <= 7.5 * 7.5 ? BLUE : null;
}

/** An RGB picture of `size` pixels: `back` everywhere, the logo in the square at (left, top). */
function draw(size, back, left, top, side, tile) {
  const px = Buffer.alloc(size * size * 3);
  for (let i = 0; i < px.length; i += 3) { px[i] = back[0]; px[i + 1] = back[1]; px[i + 2] = back[2]; }
  const S = 4, unit = 32 / side; // each pixel is the average of 4 x 4 points
  for (let y = Math.max(0, Math.floor(top)); y < Math.min(size, Math.ceil(top + side)); y++) {
    for (let x = Math.max(0, Math.floor(left)); x < Math.min(size, Math.ceil(left + side)); x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const c = logo((x + (sx + 0.5) / S - left) * unit, (y + (sy + 0.5) / S - top) * unit, tile) || back;
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const i = (y * size + x) * 3;
      px[i] = Math.round(r / (S * S)); px[i + 1] = Math.round(g / (S * S)); px[i + 2] = Math.round(b / (S * S));
    }
  }
  return px;
}

function png(size, px) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bits for each colour
  ihdr[9] = 2; // red, green, blue: no transparency
  const row = size * 3, raw = Buffer.alloc((row + 1) * size);
  for (let y = 0; y < size; y++) px.copy(raw, y * (row + 1) + 1, y * row, (y + 1) * row);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// the icon fills its square; the launch image is the app's dark background with the logo in the middle
const icon = png(1024, draw(1024, BLUE, 0, 0, 1024, false));
fs.writeFileSync(path.join(assets, 'AppIcon.appiconset', 'AppIcon-512@2x.png'), icon);
const side = 300, splash = png(2732, draw(2732, DARK, (2732 - side) / 2, (2732 - side) / 2, side, true));
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  fs.writeFileSync(path.join(assets, 'Splash.imageset', name), splash);
}
console.log(`Wrote the icon (${icon.length} bytes) and the launch image (${splash.length} bytes) into ${assets}`);
