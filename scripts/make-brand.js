"use strict";
// Membuat seluruh aset brand Baseup dari satu sumber: logo, wordmark, lockup,
// banner README, social preview, avatar repository, dan favicon.
// Jalankan: pnpm brand
const fs = require("fs");
const path = require("path");
const fontkit = require("fontkit");
const { app, BrowserWindow } = require("electron");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "assets", "brand");

// Palet mengikuti situs web (web/src/app/globals.css)
const C = {
  ink: "#0a0a0a", // tile logo, teks di latar terang
  paper: "#ffffff", // latar terang
  night: "#0a0a0b", // latar gelap
  snow: "#ededed", // teks di latar gelap
  accent: "#ff4500", // aksen di latar terang
  accentDark: "#ff5a1f", // aksen di latar gelap & di tile
  dimDark: "#a0a0a0",
  dimLight: "#63635f",
  lineDark: "#232325",
  lineLight: "#e6e6e3",
};

const sans = fontkit.openSync(path.join(ROOT, "scripts/fonts/Geist-Variable.ttf"));
const mono = fontkit.openSync(path.join(ROOT, "scripts/fonts/GeistMono-Variable.ttf"));

// ---------- Teks menjadi kurva (agar SVG tidak bergantung pada font) ----------
function textPath(str, { font = sans, wght = 400, size, x = 0, y = 0, tracking = 0 }) {
  const f = font.getVariation({ wght });
  const run = f.layout(str);
  const s = size / f.unitsPerEm;
  let cx = x;
  let d = "";
  run.glyphs.forEach((g, i) => {
    const pos = run.positions[i];
    d += g.path.scale(s, -s).translate(cx + pos.xOffset * s, y - pos.yOffset * s).toSVG();
    cx += pos.xAdvance * s + tracking;
  });
  return { d, width: cx - x - tracking };
}

// ---------- Mark (grid 32, sama persis dengan web/src/components/brand/mark.tsx) ----------
// Tiga lapisan isometrik: dua lapisan bawah = basis (data), lapisan atas berwarna = "up".
const MARK = {
  top: "M16 3.25 27.5 9.6 16 15.95 4.5 9.6Z",
  mid: "M4.5 15.4 16 21.75 27.5 15.4",
  base: "M4.5 21.4 16 27.75 27.5 21.4",
};
// Batas visual mark dengan garis 2.5 (ujung & sudut bulat ikut dihitung)
const BOX = { x: 3.25, y: 2, w: 25.5, h: 27 };
const MARK_W = BOX.w / BOX.h; // rasio lebar/tinggi mark

// accent = lapisan atas, color = dua lapisan bawah, sw = tebal garis (satuan grid 32)
// lift = lapisan atas diangkat (satuan grid), ghost = lapisan bawah putus-putus
function markPaths({ accent, color, sw = 2.5, lift = 0, ghost = null, outline = false }) {
  const up = lift ? ` transform="translate(0 ${-lift})"` : "";
  const top = `<path d="${MARK.top}"${up} fill="${outline ? "none" : accent}" stroke="${accent}" stroke-width="${sw}" stroke-linejoin="round"/>`;
  // ghost: garis tipis putus-putus berujung siku (ujung bulat membuat putus-putus jadi bulatan)
  const layer = ghost
    ? `stroke-width="${sw * 0.6}" stroke-linecap="butt" stroke-linejoin="miter" stroke-dasharray="${ghost}"`
    : `stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"`;
  return (
    top +
    `<g fill="none" stroke="${color}" ${layer}>` +
    `<path d="${MARK.mid}"/><path d="${MARK.base}"/></g>`
  );
}

// Mark di (x, y) dengan tinggi visual h piksel
const markAt = (x, y, h, opts) => {
  const s = h / BOX.h;
  return `<g transform="translate(${x} ${y}) scale(${s}) translate(${-BOX.x} ${-BOX.y})">${markPaths(opts)}</g>`;
};

const svg = (w, h, body, vb = `0 0 ${w} ${h}`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}">${body}</svg>\n`;

// ---------- Tile ikon aplikasi (sama dengan web/src/app/icon.svg) ----------
// Varian ukuran kecil agar tiga lapisan tetap terpisah jelas di layar 100%:
//   size "sm" (20–24 px): mark lebih besar, garis sedikit lebih tebal
//   size "xs" (20 px): mark hampir memenuhi tile, garis lebih tipis agar celah
//   antar-lapisan tetap sekitar 2 px; 16 px memakai tile16() per piksel
const TILE = { md: { s: 0.7, sw: 2.9 }, sm: { s: 0.86, sw: 3.1 }, xs: { s: 0.94, sw: 2.55 } };
const tileSize = (px) => (px <= 16 ? "px16" : px <= 20 ? "xs" : px <= 24 ? "sm" : "md");
function tileBody({ size = "md" } = {}) {
  const { s, sw } = TILE[size];
  const t = 16 * (1 - s); // mark tetap di tengah tile
  return (
    `<rect width="32" height="32" rx="7" fill="${C.ink}"/>` +
    `<g transform="translate(${+t.toFixed(3)} ${+t.toFixed(3)}) scale(${s})">${markPaths({ accent: C.accentDark, color: "#ffffff", sw })}</g>`
  );
}
// 16 px: digambar per piksel. Kemiringan mark (±0.55) dibulatkan ke 1:2 sehingga
// setiap tepi jatuh tepat di piksel; celah antar-lapisan 2 piksel di semua kolom.
// Baris: [y, [x0, x1], ...] (x inklusif)
const PIXEL16 = {
  top: [
    [2, [6, 9]],
    [3, [4, 11]],
    [4, [2, 13]],
    [5, [2, 13]],
    [6, [4, 11]],
    [7, [6, 9]],
  ],
  layer: (y) => [
    [y, [2, 4], [11, 13]], // trap 3 piksel yang saling menumpuk 1 piksel
    [y + 1, [4, 6], [9, 11]], // agar garis terbaca utuh, bukan putus-putus
    [y + 2, [6, 9]],
  ],
};
function tile16() {
  const rects = (rows, fill) =>
    rows.map(([y, ...spans]) => spans.map(([a, b]) => `<rect x="${a}" y="${y}" width="${b - a + 1}" height="1" fill="${fill}"/>`).join("")).join("");
  return svg(
    16,
    16,
    `<!-- Baseup by Basement Works (16 px) --><rect width="16" height="16" rx="3.5" fill="${C.ink}"/>` +
      `<g shape-rendering="crispEdges">${rects(PIXEL16.top, C.accentDark)}${rects([...PIXEL16.layer(8), ...PIXEL16.layer(11)], "#ffffff")}</g>`
  );
}
const tileSvg = (opts = {}) => (opts.size === "px16" ? tile16() : svg(32, 32, `<!-- Baseup by Basement Works -->${tileBody(opts)}`));
// tile di (x, y) berukuran size piksel
const tileAt = (x, y, size, opts) => `<g transform="translate(${x} ${y}) scale(${size / 32})">${tileBody(opts)}</g>`;

// ---------- Wordmark & lockup (proporsi Logo di web: mark 22px, celah 8px, teks 17px) ----------
const WORD = { wght: 600, track: -0.035 };
function wordPath(size, x, y) {
  return textPath("Baseup", { wght: WORD.wght, size, x, y, tracking: size * WORD.track });
}
const capHeight = (size) => sans.getVariation({ wght: WORD.wght }).capHeight * (size / sans.unitsPerEm);

// h = tinggi visual mark (px). Mark web 22px berisi mark visual 22*27/32 px.
function lockup({ accent, color, text }, h = 160) {
  const k = h / ((22 * BOX.h) / 32); // piksel per "px web"
  const size = 17 * k;
  const rightPad = ((32 - BOX.x - BOX.w) / 32) * 22 * k; // ruang kosong kanan mark di web
  const gap = 8 * k + rightPad;
  const mw = h * MARK_W;
  const baseline = (h + capHeight(size)) / 2;
  const w = wordPath(size, mw + gap, baseline);
  const width = Math.ceil(mw + gap + w.width + 2);
  // tinggi ikut menampung ekor huruf "p" yang turun di bawah mark
  const descent = (-sans.descent / sans.unitsPerEm) * size;
  const height = Math.ceil(Math.max(h, baseline + descent));
  return { width, height, body: `${markAt(0, 0, h, { accent, color })}<path d="${w.d}" fill="${text}"/>` };
}

function wordmark(text, h = 120) {
  const size = h * 1.05;
  const baseline = (h + capHeight(size)) / 2;
  const w = wordPath(size, 0, baseline);
  return svg(Math.ceil(w.width + 2), h, `<path d="${w.d}" fill="${text}"/>`);
}

// Warna per tema (untuk lockup, banner, ilustrasi)
const THEME = {
  dark: { bg: C.night, fg: C.snow, dim: C.dimDark, line: C.lineDark, accent: C.accentDark, card: "#111112", well: "#19191b" },
  light: { bg: C.paper, fg: C.ink, dim: C.dimLight, line: C.lineLight, accent: C.accent, card: "#ffffff", well: "#f4f4f3" },
};

// ---------- Banner ----------
// Motif: garis luar mark yang besar di sisi kanan, di dalam bingkai garis tipis.
function banner(W, H, dark, { tagline, spec, big = false }) {
  const T = THEME[dark ? "dark" : "light"];
  const m = Math.round(H * (big ? 0.075 : 0.1));
  const k = Math.round(H * (big ? 0.04 : 0.06));
  const lh = Math.round(H * (big ? 0.15 : 0.22));
  const lock = lockup({ accent: T.accent, color: T.fg, text: T.fg }, lh);
  const gh = H * (big ? 0.56 : 0.7);
  const s = gh / BOX.h;
  const gx = W - m - H * (big ? 0.1 : 0.14) - gh * MARK_W;
  const gy = (H - gh) / 2;
  const ghost =
    `<g transform="translate(${gx} ${gy}) scale(${s}) translate(${-BOX.x} ${-BOX.y})">` +
    markPaths({ accent: T.accent, color: dark ? "#3a3a3d" : "#d4d4cf", sw: 2 / s, outline: true }) +
    "</g>";
  const frameBox = `x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" rx="${k}"`;
  const frame = `<rect ${frameBox} fill="none" stroke="${T.line}" stroke-width="2"/>`;
  const px = m + Math.round(H * (big ? 0.075 : 0.11));
  const totalH = lh + (big ? H * 0.17 : H * 0.215);
  const py = Math.round((H - totalH) / 2);
  const t = textPath(tagline, { wght: 450, size: H * (big ? 0.042 : 0.068), x: px, y: py + lh + H * (big ? 0.085 : 0.125), tracking: -H * (big ? 0.0006 : 0.001) });
  const sp = textPath(spec.toUpperCase(), { font: mono, wght: 400, size: H * (big ? 0.024 : 0.038), x: px, y: py + lh + H * (big ? 0.14 : 0.2), tracking: H * (big ? 0.002 : 0.003) });
  const body =
    `<rect width="${W}" height="${H}" fill="${T.bg}"/><defs><clipPath id="c"><rect ${frameBox}/></clipPath></defs>` +
    `<g clip-path="url(#c)">${ghost}</g>${frame}` +
    `<g transform="translate(${px} ${py})">${lock.body}</g>` +
    `<path d="${t.d}" fill="${T.fg}"/><path d="${sp.d}" fill="${T.dim}"/>`;
  return svg(W, H, body);
}

// ---------- Ilustrasi alur (README) ----------
// Sumber (database & folder) → Baseup (jadwal, enkripsi, verifikasi, restore) → lokasi simpan.
const ICONS = {
  hardDrive:
    '<line x1="22" x2="2" y1="12" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" x2="6.01" y1="16" y2="16"/><line x1="10" x2="10.01" y1="16" y2="16"/>',
  server:
    '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>',
  terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
};
const icon = (name, cx, cy, size, stroke) =>
  LUCIDE[name]
    ? lucide(name, cx, cy, size, stroke)
    : `<g transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${size / 24})" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</g>`;

function overview(dark) {
  const W = 1280;
  const H = 620;
  const T = THEME[dark ? "dark" : "light"];
  const { bg, fg, dim, card, well } = T;
  const line = dark ? "#2a2a2d" : "#e0e0dc";
  const out = [];
  const text = (str, o, fill) => out.push(`<path d="${textPath(str, o).d}" fill="${fill}"/>`);
  const LBL = { font: mono, wght: 500, size: 13, tracking: 1.6 };
  const label = (str, x, y) => text(str, { ...LBL, x, y }, dim);
  const widthOf = (str, o) => textPath(str, o).width;

  // Latar & bingkai garis tipis
  out.push(`<rect width="${W}" height="${H}" fill="${bg}"/>`);
  out.push(`<rect x="24" y="24" width="${W - 48}" height="${H - 48}" rx="20" fill="none" stroke="${T.line}" stroke-width="2"/>`);

  // Kolom
  const L = { x: 72, w: 340 };
  const R = { x: W - 72 - 340, w: 340 };
  const cx = W / 2;
  const cy = 250;
  label("01 / SUMBER", L.x, 92);
  label("03 / LOKASI SIMPAN", R.x, 92);
  const mid = "02 / BASEUP";
  label(mid, cx - widthOf(mid, LBL) / 2, 92);

  const cardAt = (x, y, w, h, ic, title, lines) => {
    out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${card}" stroke="${line}" stroke-width="1.5"/>`);
    const s = 48;
    const iy = lines.length > 1 ? y + 22 : y + (h - s) / 2;
    out.push(`<rect x="${x + 18}" y="${iy}" width="${s}" height="${s}" rx="8" fill="${well}"/>`);
    out.push(icon(ic, x + 18 + s / 2, iy + s / 2, 24, fg));
    const tx = x + 18 + s + 16;
    const ty = lines.length > 1 ? y + 46 : y + h / 2 - 4;
    text(title, { wght: 500, size: 21, x: tx, y: ty, tracking: -0.5 }, fg);
    lines.forEach((l, i) => text(l, { font: mono, wght: 400, size: 13.5, x: tx, y: ty + 25 + i * 21 }, dim));
  };

  // Sumber
  const left = [
    { y: 128, h: 152, ic: "db", t: "Database", l: ["MySQL · MariaDB", "PostgreSQL · SQLite", "→ dump .sql lengkap"] },
    { y: 300, h: 152, ic: "folder", t: "Folder & File", l: ["Arsip ZIP bertanggal", "Mirror 1:1 (yang berubah)", "+ pola pengecualian"] },
  ];
  // Lokasi simpan
  const right = [
    { ic: "hardDrive", t: "Komputer ini", l: ["drive lokal · USB · jaringan"] },
    { ic: "server", t: "Network share", l: ["SMB · server Windows · NAS"] },
    { ic: "terminal", t: "SFTP / SSH", l: ["Linux · VPS · OpenSSH"] },
    { ic: "cloud", t: "Cloud", l: ["S3 · Google Drive · OneDrive"] },
  ].map((r, i) => ({ ...r, y: 128 + i * 84, h: 72 }));

  // Konektor (digambar di bawah kartu)
  const ts = 156;
  const tl = cx - ts / 2;
  const tr = cx + ts / 2;
  const wire = (x1, y1, x2, y2) => {
    const mx = (x1 + x2) / 2;
    const d = `M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`;
    out.push(`<path d="${d}" fill="none" stroke="${line}" stroke-width="2"/>`);
    out.push(`<path d="${d}" fill="none" stroke="${T.accent}" stroke-width="2.4" stroke-dasharray="0.1 9" stroke-linecap="round"/>`);
    out.push(`<circle cx="${x1}" cy="${y1}" r="4.5" fill="${bg}" stroke="${fg}" stroke-width="2"/>`);
    out.push(`<circle cx="${x2}" cy="${y2}" r="4.5" fill="${bg}" stroke="${fg}" stroke-width="2"/>`);
  };
  left.forEach((c, i) => wire(L.x + L.w, c.y + c.h / 2, tl - 10, cy - 24 + i * 48));
  right.forEach((c, i) => wire(tr + 10, cy - 45 + i * 30, R.x, c.y + c.h / 2));

  left.forEach((c) => cardAt(L.x, c.y, L.w, c.h, c.ic, c.t, c.l));
  right.forEach((c) => cardAt(R.x, c.y, R.w, c.h, c.ic, c.t, c.l));

  // Tengah: tile ikon aplikasi dalam bingkai garis tipis
  const ring = ts + 20;
  out.push(`<rect x="${tl - 10}" y="${cy - ring / 2}" width="${ring}" height="${ring}" rx="${ring * (9 / 32)}" fill="${bg}" stroke="${line}" stroke-width="2"/>`);
  out.push(tileAt(tl, cy - ts / 2, ts));

  // Chip fitur 2×2
  const chips = [
    ["clock", "Jadwal"],
    ["lock", "AES-256"],
    ["shield", "Verifikasi"],
    ["history", "Restore"],
  ];
  const cw = 150;
  const ch = 46;
  const gap = 12;
  const gx = cx - cw - gap / 2;
  const gy = cy + ring / 2 + 26;
  chips.forEach(([ic, t], i) => {
    const x = gx + (i % 2) * (cw + gap);
    const y = gy + Math.floor(i / 2) * (ch + gap);
    out.push(`<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="23" fill="${card}" stroke="${line}" stroke-width="1.5"/>`);
    out.push(icon(ic, x + 26, y + ch / 2, 18, T.accent));
    text(t, { wght: 500, size: 16, x: x + 44, y: y + ch / 2 + 5.5 }, fg);
  });

  // Kaki: ringkasan & pembuat
  const fy = H - 62;
  out.push(`<line x1="72" y1="${fy - 30}" x2="${W - 72}" y2="${fy - 30}" stroke="${T.line}" stroke-width="1.5"/>`);
  text("Retensi otomatis · coba ulang · notifikasi · berjalan sebagai Service Windows", { font: mono, wght: 400, size: 13.5, x: 72, y: fy }, dim);
  const by = "BY BASEMENT WORKS";
  const BY = { font: mono, wght: 600, size: 13, tracking: 1.6 };
  text(by, { ...BY, x: W - 72 - widthOf(by, BY), y: fy }, fg);

  return svg(W, H, out.join(""));
}


// ---------- Render SVG ke PNG ----------
// Digambar ke canvas agar ukuran tidak dibatasi resolusi layar.
let painter = null;
async function rasterize(svgText, w, h) {
  if (!painter) {
    painter = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
    await painter.loadURL("data:text/html,<!doctype html><title>brand</title>");
  }
  const sized = svgText.replace(/<svg ([^>]*?)width="[^"]*" height="[^"]*"/, `<svg $1width="${w}" height="${h}"`);
  const b64 = await painter.webContents.executeJavaScript(`(async () => {
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(${JSON.stringify(sized)});
    await img.decode();
    const c = document.createElement("canvas");
    c.width = ${w}; c.height = ${h};
    const x = c.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.drawImage(img, 0, 0, ${w}, ${h});
    return c.toDataURL("image/png").split(",")[1];
  })()`);
  return Buffer.from(b64, "base64");
}

// Piksel mentah RGBA (untuk BMP installer NSIS)
async function rasterizeRaw(svgText, w, h) {
  await rasterize(svg(1, 1, ""), 1, 1); // pastikan painter siap
  const sized = svgText.replace(/<svg ([^>]*?)width="[^"]*" height="[^"]*"/, `<svg $1width="${w}" height="${h}"`);
  const b64 = await painter.webContents.executeJavaScript(`(async () => {
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(${JSON.stringify(sized)});
    await img.decode();
    const c = document.createElement("canvas");
    c.width = ${w}; c.height = ${h};
    const x = c.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.drawImage(img, 0, 0, ${w}, ${h});
    const d = x.getImageData(0, 0, ${w}, ${h}).data;
    let s = "";
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
    return btoa(s);
  })()`);
  return Buffer.from(b64, "base64");
}

// BMP 24-bit tanpa kompresi: satu-satunya format yang diterima MUI2 NSIS
function bmp24(rgba, w, h) {
  const row = Math.ceil((w * 3) / 4) * 4;
  const size = 54 + row * h;
  const b = Buffer.alloc(size);
  b.write("BM", 0);
  b.writeUInt32LE(size, 2);
  b.writeUInt32LE(54, 10);
  b.writeUInt32LE(40, 14);
  b.writeInt32LE(w, 18);
  b.writeInt32LE(h, 22);
  b.writeUInt16LE(1, 26);
  b.writeUInt16LE(24, 28);
  b.writeUInt32LE(row * h, 34);
  b.writeInt32LE(2835, 38);
  b.writeInt32LE(2835, 42);
  for (let y = 0; y < h; y++) {
    const o = 54 + (h - 1 - y) * row;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      b[o + x * 3] = rgba[i + 2];
      b[o + x * 3 + 1] = rgba[i + 1];
      b[o + x * 3 + 2] = rgba[i];
    }
  }
  return b;
}

// ---------- Installer (NSIS) ----------
// Gaya mengikuti situs web mode gelap: panel dengan garis 1px, label Geist Mono
// huruf kapital, satu aksen oranye kecil. Latar tetap #0e0e0e karena harus sama
// dengan MUI_BGCOLOR di build/installer.nsh (warna halaman wizard).
// Sidebar halaman Selamat Datang/Selesai: 164 × 314 (ukuran asli MUI2, agar tajam).
const WEB = {
  bg: "#0e0e0e",
  panel: "#121213",
  panel2: "#1c1c1e",
  line: "#2a2a2d",
  dim: "#8a8a8a",
  fg: "#ededed",
  primary: C.accentDark,
};
const SB = { W: 164, H: 314, gap: 4 };

// Ikon lucide (grid 24, stroke 2)
const LUCIDE = {
  db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/>',
  folder:
    '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  shield:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
};
const lucide = (name, cx, cy, size, stroke) =>
  `<g transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${size / 24})" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${LUCIDE[name]}</g>`;

// Teks mono kapital (label gaya web)
const monoText = (str, { x, y, size = 8, wght = 600, fill = WEB.fg, anchor = "start", tracking = 1.1 }) => {
  const t = textPath(str, { font: mono, wght, size, x: 0, y: 0, tracking });
  const dx = anchor === "end" ? x - t.width : anchor === "middle" ? x - t.width / 2 : x;
  return `<path transform="translate(${dx} ${y})" d="${t.d}" fill="${fill}"/>`;
};

// Panel bergaris 1px dengan celah 4px dari tepi
function sidebarFrame() {
  const { W, H, gap } = SB;
  const pw = W - gap * 2;
  const ph = H - gap * 2;
  return (
    `<rect width="${W}" height="${H}" fill="${WEB.bg}"/>` +
    `<rect x="${gap + 0.5}" y="${gap + 0.5}" width="${pw - 1}" height="${ph - 1}" rx="8" fill="${WEB.panel}" stroke="${WEB.line}"/>`
  );
}

// Node kotak: on = ikon terang + latar panel-2, off = ikon redup
const node = (cx, cy, name, on, size = 26) => {
  const x = Math.round(cx - size / 2);
  const y = Math.round(cy - size / 2);
  return (
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="${size - 1}" height="${size - 1}" rx="6" fill="${on ? WEB.panel2 : WEB.panel}" stroke="${WEB.line}"/>` +
    lucide(name, x + size / 2, y + size / 2, 13, on ? WEB.fg : WEB.dim)
  );
};

// Garis penghubung: aktif = putus-putus oranye, pasif = garis 1px
const wire = (d, on) =>
  on
    ? `<path d="${d}" fill="none" stroke="${WEB.primary}" stroke-width="1" stroke-dasharray="3 2"/>`
    : `<path d="${d}" fill="none" stroke="${WEB.line}" stroke-width="1"/>`;
const joint = (x, y, on) => `<circle cx="${x}" cy="${y}" r="2" fill="${on ? WEB.primary : WEB.line}"/>`;

// Kartu status kecil
function engineCard({ y, title, right, status, pct, on }) {
  const x = 18;
  const w = SB.W - 36;
  const h = 46;
  const barW = w - 20;
  return (
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="6" fill="${WEB.bg}" stroke="${WEB.line}"/>` +
    monoText(title, { x: x + 10, y: y + 15, size: 7.5, wght: 600 }) +
    monoText(right, { x: x + w - 10, y: y + 15, size: 7.5, wght: 400, fill: WEB.dim, anchor: "end", tracking: 0.4 }) +
    monoText(status, { x: x + 10, y: y + 30, size: 7.5, wght: 500, fill: on ? WEB.fg : WEB.dim }) +
    monoText(pct, { x: x + w - 10, y: y + 30, size: 7.5, wght: 400, fill: WEB.dim, anchor: "end", tracking: 0.4 }) +
    `<rect x="${x + 10}" y="${y + 36}" width="${barW}" height="2" rx="1" fill="${WEB.panel2}"/>` +
    `<rect x="${x + 10}" y="${y + 36}" width="${on ? barW : barW * 0.4}" height="2" rx="1" fill="${on ? WEB.fg : WEB.dim}"/>`
  );
}

// Label bawah: breadcrumb "BASEUP / INSTALL"
function sidebarFooter(label) {
  const { H } = SB;
  const x = 18;
  const brand = textPath("BASEUP", { font: mono, wght: 600, size: 8.5, x, y: H - 22, tracking: 1.2 });
  const slash = textPath("/", { font: mono, wght: 400, size: 8.5, x: x + brand.width + 6, y: H - 22 });
  const lab = textPath(label, { font: mono, wght: 600, size: 8.5, x: x + brand.width + 6 + slash.width + 6, y: H - 22, tracking: 1.2 });
  return (
    `<rect x="${x}" y="${H - 40}" width="16" height="2" rx="1" fill="${WEB.primary}"/>` +
    `<path d="${brand.d}" fill="${WEB.fg}"/><path d="${slash.d}" fill="${WEB.dim}"/><path d="${lab.d}" fill="${WEB.dim}"/>`
  );
}

// Tata letak bersama: tiga node sumber di atas → sambungan → mark → kartu
const LAYOUT = { nodeY: 42, jointY: 74, cx: 82, markY: 100, markH: 68, cardY: 196 };
const NODE_X = [38, 82, 126];
const NODES = ["db", "folder", "cloud"];
// y piksel puncak lapisan atas mark yang diangkat `lift` satuan grid
const markTopY = (markY, markH, lift) => markY - lift * (markH / BOX.h);

function installerSidebar() {
  const { nodeY, jointY, cx, markY, markH, cardY } = LAYOUT;
  const mw = markH * MARK_W;
  const lift = 3;
  const wires =
    NODE_X.map((x) => wire(`M${x + 0.5} ${nodeY + 13}V${jointY + 0.5}H${cx + 0.5}`, true)).join("") +
    wire(`M${cx + 0.5} ${jointY}V${markTopY(markY, markH, lift) - 3}`, true) +
    wire(`M${cx + 0.5} ${markY + markH + 4}V${cardY}`, false);
  const body =
    sidebarFrame() +
    wires +
    joint(cx + 0.5, jointY + 0.5, true) +
    markAt(cx - mw / 2, markY, markH, { accent: WEB.primary, color: WEB.fg, lift }) +
    NODE_X.map((x, i) => node(x, nodeY, NODES[i], true)).join("") +
    engineCard({ y: cardY, title: "BASEUP ENGINE", right: "SETUP", status: "READY", pct: "100%", on: true }) +
    sidebarFooter("INSTALL");
  return svg(SB.W, SB.H, body);
}

function uninstallerSidebar() {
  const { nodeY, jointY, cx, markY, markH, cardY } = LAYOUT;
  const mw = markH * MARK_W;
  const lift = 6;
  const bx = Math.round(cx + mw / 2 + 4); // node perisai di kanan bawah mark
  const by = Math.round(markY + markH - 10);
  const wires =
    NODE_X.map((x) => wire(`M${x + 0.5} ${nodeY + 13}V${jointY + 0.5}H${cx + 0.5}`, false)).join("") +
    wire(`M${cx + 0.5} ${jointY}V${markTopY(markY, markH, lift) - 3}`, false) +
    wire(`M${cx + 0.5} ${markY + markH + 4}V${cardY}`, false);
  const body =
    sidebarFrame() +
    wires +
    joint(cx + 0.5, jointY + 0.5, false) +
    markAt(cx - mw / 2, markY, markH, { accent: WEB.primary, color: "#5a5a5e", lift, ghost: "2.4 1.8" }) +
    NODE_X.map((x, i) => node(x, nodeY, NODES[i], false)).join("") +
    `<rect x="${bx - 16}" y="${by - 16}" width="32" height="32" rx="9" fill="${WEB.panel}"/>` + // celah di sekitar node
    node(bx, by, "shield", true, 26) +
    engineCard({ y: cardY, title: "FILE BACKUP", right: "TUJUAN", status: "TETAP AMAN", pct: "OK", on: true }) +
    sidebarFooter("UNINSTALL");
  return svg(SB.W, SB.H, body);
}

// Gambar header (kanan atas halaman wizard): 150 × 57, latar = MUI_BGCOLOR (#0e0e0e)
function installerHeader() {
  const W = 150;
  const H = 57;
  const mh = 20;
  const mw = mh * MARK_W;
  const mx = W - 16 - mw;
  const my = (H - mh) / 2;
  const size = 15;
  const t = wordPath(size, 0, 0);
  const tx = mx - 8 - t.width;
  return svg(
    W,
    H,
    `<rect width="${W}" height="${H}" fill="${WEB.bg}"/>` +
      markAt(mx, my, mh, { accent: WEB.primary, color: WEB.fg }) +
      `<path transform="translate(${tx} ${(H + capHeight(size)) / 2})" d="${t.d}" fill="${WEB.fg}"/>`
  );
}

function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(([s, b], i) => {
    const e = 6 + i * 16;
    header.writeUInt8(s >= 256 ? 0 : s, e);
    header.writeUInt8(s >= 256 ? 0 : s, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(b.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += b.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p[1])]);
}

async function main() {
  const dirs = ["logo", "lockup", "banner", "repo", "installer"];
  dirs.forEach((d) => fs.mkdirSync(path.join(OUT, d), { recursive: true }));
  const put = (rel, data) => {
    fs.writeFileSync(path.join(OUT, rel), data);
    console.log("dibuat", rel);
  };

  // Logo utama (tile) + ikon aplikasi. Setiap ukuran digambar langsung dari vektor
  // agar tajam; 16–24 px memakai varian kecil (lihat TILE).
  const logo = tileSvg();
  fs.writeFileSync(path.join(ROOT, "assets/logo.svg"), logo);
  put("logo/baseup-logo.svg", logo);
  const logoPng = (s) => rasterize(tileSvg({ size: tileSize(s) }), s, s);
  for (const s of [32, 64, 128, 256, 512, 1024]) put(`logo/baseup-logo-${s}.png`, await logoPng(s));
  const appIcon = (name, data) => {
    fs.writeFileSync(path.join(ROOT, "assets", name), data);
    console.log("dibuat", name);
  };
  appIcon("icon.png", await logoPng(512));
  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  appIcon("icon.ico", ico(await Promise.all(icoSizes.map(async (s) => [s, await logoPng(s)]))));
  // Tray Windows: 16 px pada skala 100%, varian @Nx dipilih Electron sesuai DPI.
  // Tile gelap tetap terbaca di taskbar terang maupun gelap.
  for (const [name, s] of [["tray.png", 16], ["tray@1.25x.png", 20], ["tray@1.5x.png", 24], ["tray@2x.png", 32]]) {
    appIcon(name, await logoPng(s));
  }

  // Mark tanpa tile (latar transparan)
  const markSvg = (accent, color) => svg(BOX.w, BOX.h, markPaths({ accent, color }), `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`);
  for (const [name, T] of [["dark", THEME.dark], ["light", THEME.light]]) {
    const m = markSvg(T.accent, T.fg);
    put(`logo/baseup-mark-for-${name}-bg.svg`, m);
    put(`logo/baseup-mark-for-${name}-bg.png`, await rasterize(m, BOX.w * 12, BOX.h * 12));
  }

  // Wordmark & lockup horizontal
  for (const [name, T] of [["dark", THEME.dark], ["light", THEME.light]]) {
    const wm = wordmark(T.fg);
    put(`lockup/baseup-wordmark-for-${name}-bg.svg`, wm);
    const l = lockup({ accent: T.accent, color: T.fg, text: T.fg });
    const lsvg = svg(l.width, l.height, l.body);
    put(`lockup/baseup-lockup-for-${name}-bg.svg`, lsvg);
    put(`lockup/baseup-lockup-for-${name}-bg.png`, await rasterize(lsvg, l.width * 2, l.height * 2));
  }

  // Banner README (2 tema) & social preview
  const tagline = "Backup otomatis untuk database dan folder.";
  const spec = "MySQL · MariaDB · PostgreSQL · SQLite  →  Lokal · SMB · SFTP · S3";
  for (const [name, dark] of [["dark", true], ["light", false]]) {
    const b = banner(1280, 320, dark, { tagline, spec });
    put(`banner/baseup-readme-banner-${name}.svg`, b);
    put(`banner/baseup-readme-banner-${name}.png`, await rasterize(b, 2560, 640));
  }
  const social = banner(1280, 640, true, { tagline, spec, big: true });
  put("banner/baseup-social-preview.svg", social);
  put("banner/baseup-social-preview.png", await rasterize(social, 1280, 640));

  // Ilustrasi alur README (2 tema)
  for (const [name, dark] of [["dark", true], ["light", false]]) {
    const o = overview(dark);
    put(`banner/baseup-overview-${name}.svg`, o);
    put(`banner/baseup-overview-${name}.png`, await rasterize(o, 2560, 1240));
  }

  // Repository: avatar & favicon
  put("repo/baseup-avatar-500.png", await logoPng(500));
  const fav = await Promise.all([16, 32, 48].map(async (s) => [s, await logoPng(s)]));
  put("repo/favicon.ico", ico(fav));
  put("repo/favicon-32.png", fav[1][1]);
  put("repo/apple-touch-icon-180.png", await logoPng(180));

  // Installer & uninstaller NSIS (BMP 24-bit, dipakai electron-builder)
  const bmp = async (rel, svgText, w, h) => {
    put(rel, bmp24(await rasterizeRaw(svgText, w, h), w, h));
    put(rel.replace(/\.bmp$/, ".png"), await rasterize(svgText, w, h)); // pratinjau
  };
  await bmp("installer/installer-sidebar.bmp", installerSidebar(), 164, 314);
  await bmp("installer/uninstaller-sidebar.bmp", uninstallerSidebar(), 164, 314);
  await bmp("installer/installer-header.bmp", installerHeader(), 150, 57);
  app.quit();
}

app.disableHardwareAcceleration();
app.whenReady().then(main).catch((e) => {
  console.error(e);
  app.exit(1);
});
