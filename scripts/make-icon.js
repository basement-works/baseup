'use strict';
// Membuat ikon aplikasi (PNG) tanpa dependency: node scripts/make-icon.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixels) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const lerp = (a, b, t) => a + (b - a) * t;
const C1 = [79, 70, 229];   // indigo
const C2 = [14, 165, 233];  // sky

function inRoundRect(x, y, r) {
  const qx = Math.max(Math.abs(x - 0.5) - (0.5 - r), 0);
  const qy = Math.max(Math.abs(y - 0.5) - (0.5 - r), 0);
  return qx * qx + qy * qy <= r * r;
}
const inEllipse = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

// Mengembalikan [r,g,b,a] untuk satu titik sampel.
function sample(x, y, pad) {
  // skala agar ada margin transparan (untuk tray)
  x = (x - pad) / (1 - 2 * pad);
  y = (y - pad) / (1 - 2 * pad);
  if (x < 0 || y < 0 || x > 1 || y > 1 || !inRoundRect(x, y, 0.23)) return [0, 0, 0, 0];
  const t = (x + y) / 2;
  let col = [lerp(C1[0], C2[0], t), lerp(C1[1], C2[1], t), lerp(C1[2], C2[2], t)];
  const cx = 0.5, rx = 0.24, ry = 0.075, top = 0.31, bot = 0.69;
  const body = (x >= cx - rx && x <= cx + rx && y >= top && y <= bot) || inEllipse(x, y, cx, bot, rx, ry);
  if (body || inEllipse(x, y, cx, top, rx, ry)) {
    col = [255, 255, 255];
    // garis pemisah (setengah bawah elips) di 1/3 dan 2/3
    for (const by of [top + (bot - top) / 3, top + (2 * (bot - top)) / 3]) {
      const d = ((x - cx) / rx) ** 2 + ((y - by) / ry) ** 2;
      if (y > by && d > 0.78 && d <= 1.0 && Math.abs(x - cx) < rx * 0.97) col = [lerp(C1[0], C2[0], t), lerp(C1[1], C2[1], t), lerp(C1[2], C2[2], t)];
    }
    if (inEllipse(x, y, cx, top, rx * 0.86, ry * 0.62)) col = [224, 231, 255];
  }
  return [...col, 255];
}

function render(size, pad = 0) {
  const ss = 4;
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const s = sample((x + (sx + 0.5) / ss) / size, (y + (sy + 0.5) / ss) / size, pad);
          r += s[0] * s[3]; g += s[1] * s[3]; b += s[2] * s[3]; a += s[3];
        }
      }
      const i = (y * size + x) * 4;
      px[i] = a ? r / a : 0; px[i + 1] = a ? g / a : 0; px[i + 2] = a ? b / a : 0; px[i + 3] = a / (ss * ss);
    }
  }
  return png(size, px);
}

const out = path.join(__dirname, '..', 'assets');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon.png'), render(256, 0.02));
fs.writeFileSync(path.join(out, 'tray.png'), render(32, 0));
fs.writeFileSync(path.join(out, 'tray@2x.png'), render(64, 0));
console.log('Ikon dibuat di', out);
