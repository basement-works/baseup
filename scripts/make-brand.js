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

const C = { gun: "#1d1f23", steel: "#eceae6", accent: "#ff5a1f", paper: "#f6f2ea", ink: "#1d1f23", dimDark: "#9a9c9f", dimLight: "#6a665f", lineDark: "#2c2f35", lineLight: "#e2dccf" };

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

// ---------- Bentuk logo (grid 256) ----------
// Simbol database: silinder dari dua irisan dan tutup oranye yang sedikit terangkat,
// seperti data yang "naik" ke tempat aman. Celah antar-bagian mengikuti kurva elips.
const RX = 76;
const RY = 26;
const sliceD = (y, h) => `M${128 - RX} ${y}A${RX} ${RY} 0 0 0 ${128 + RX} ${y}V${y + h}A${RX} ${RY} 0 0 1 ${128 - RX} ${y + h}Z`;
const capD = (y) => `M${128 - RX} ${y}A${RX} ${RY} 0 1 1 ${128 + RX} ${y}A${RX} ${RY} 0 1 1 ${128 - RX} ${y}Z`;
// tutup di y 58 (32..84), irisan 86..136 dan 148..198 (+ lengkung bawah sampai 224)
const PARTS = [
  { d: capD(58), accent: true },
  { d: sliceD(86, 50), accent: false },
  { d: sliceD(148, 50), accent: false },
];
const tile = (fill) => `<rect width="256" height="256" rx="58" fill="${fill}"/>`;
const mark = (fill) => PARTS.map((p) => `<path d="${p.d}" fill="${p.accent ? C.accent : fill}"/>`).join("");
// Batas mark
const BOX = { x: 128 - RX, y: 32, w: 2 * RX, h: 192 };
const markAt = (x, y, h, fill) => {
  const s = h / BOX.h;
  return `<g transform="translate(${x} ${y}) scale(${s}) translate(${-BOX.x} ${-BOX.y})">${mark(fill)}</g>`;
};
const MARK_W = BOX.w / BOX.h; // rasio lebar/tinggi mark

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>\n`;
const logoSvg = () => svg(256, 256, `<!-- Baseup by basement. -->${tile(C.gun)}${mark(C.steel)}`);

// ---------- Lockup: mark + wordmark ----------
function lockup(plate, text, h = 160) {
  const size = h * 0.92;
  const capH = sans.getVariation({ wght: 600 }).capHeight * (size / sans.unitsPerEm);
  const baseline = (h + capH) / 2;
  const gap = h * 0.26;
  const mw = h * MARK_W;
  const w = textPath("Baseup", { wght: 600, size, x: mw + gap, y: baseline, tracking: -size * 0.025 });
  const width = Math.ceil(mw + gap + w.width + 2);
  return { width, height: h, body: `${markAt(0, 0, h, plate)}<path d="${w.d}" fill="${text}"/>` };
}

function wordmark(text, h = 120) {
  const size = h * 1.05;
  const f = sans.getVariation({ wght: 600 });
  const baseline = (h + f.capHeight * (size / sans.unitsPerEm)) / 2;
  const w = textPath("Baseup", { wght: 600, size, y: baseline, tracking: -size * 0.025 });
  return svg(Math.ceil(w.width + 2), h, `<path d="${w.d}" fill="${text}"/>`);
}

// ---------- Banner ----------
// Motif: garis luar logo di sisi kanan, di dalam bingkai bersudut bulat.
function banner(W, H, dark, { tagline, spec, big = false }) {
  const bg = dark ? C.gun : C.paper;
  const fg = dark ? C.steel : C.ink;
  const dim = dark ? C.dimDark : C.dimLight;
  const line = dark ? C.lineDark : C.lineLight;
  const m = Math.round(H * (big ? 0.075 : 0.1));
  const k = Math.round(H * (big ? 0.05 : 0.09));
  const lh = Math.round(H * (big ? 0.2 : 0.3));
  const lock = lockup(fg, fg, lh);
  const gh = H * (big ? 0.5 : 0.62);
  const s = gh / BOX.h;
  const gx = W - m - H * (big ? 0.1 : 0.14) - gh * MARK_W;
  const gy = (H - gh) / 2;
  const outline = (d, stroke) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${2 / s}"/>`;
  const ghost =
    `<g transform="translate(${gx} ${gy}) scale(${s}) translate(${-BOX.x} ${-BOX.y})">` +
    PARTS.map((p) => `<path d="${p.d}" fill="none" stroke="${p.accent ? C.accent : line}" stroke-width="${2 / s}"/>`).join("") +
    "</g>";
  const frameBox = `x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" rx="${k}"`;
  const frame = `<rect ${frameBox} fill="none" stroke="${line}" stroke-width="2"/>`;
  const px = m + Math.round(H * (big ? 0.075 : 0.11));
  const totalH = lh + (big ? H * 0.17 : H * 0.215);
  const py = Math.round((H - totalH) / 2);
  const t = textPath(tagline, { wght: 450, size: H * (big ? 0.042 : 0.068), x: px, y: py + lh + H * (big ? 0.085 : 0.125) });
  const sp = textPath(spec, { font: mono, wght: 400, size: H * (big ? 0.027 : 0.042), x: px, y: py + lh + H * (big ? 0.14 : 0.2), tracking: 0.2 });
  const body =
    `<rect width="${W}" height="${H}" fill="${bg}"/><defs><clipPath id="c"><rect ${frameBox}/></clipPath></defs>` +
    `<g clip-path="url(#c)">${ghost}</g>${frame}` +
    `<g transform="translate(${px} ${py})">${lock.body}</g>` +
    `<path d="${t.d}" fill="${fg}"/><path d="${sp.d}" fill="${dim}"/>`;
  return svg(W, H, body);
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
// Sidebar halaman Selamat Datang/Selesai: 164 × 314. Installer gelap, uninstaller terang.
function sidebar(dark, { label }) {
  const W = 164;
  const H = 314;
  const bg = dark ? C.gun : C.paper;
  const fg = dark ? C.steel : C.ink;
  const dim = dark ? C.dimDark : C.dimLight;
  const line = dark ? C.lineDark : C.lineLight;
  // mark besar bergaris di kanan bawah, terpotong tepi
  const gh = 250;
  const s = gh / BOX.h;
  const ghost =
    `<g transform="translate(${W - gh * MARK_W * 0.62} ${H - gh * 0.66}) scale(${s}) translate(${-BOX.x} ${-BOX.y})">` +
    PARTS.map((p) => `<path d="${p.d}" fill="none" stroke="${p.accent ? C.accent : line}" stroke-width="${1.5 / s}"/>`).join("") +
    "</g>";
  const x = 22;
  const name = textPath("Baseup", { wght: 600, size: 30, x, y: 112, tracking: -0.75 });
  const by = textPath("by basement.", { font: mono, wght: 400, size: 10, x, y: 132 });
  const lab = textPath(label, { font: mono, wght: 500, size: 9, x, y: H - 22, tracking: 1.2 });
  const body =
    `<rect width="${W}" height="${H}" fill="${bg}"/>${ghost}` +
    markAt(x, 30, 46, fg) +
    `<path d="${name.d}" fill="${fg}"/><path d="${by.d}" fill="${dim}"/>` +
    `<rect x="${x}" y="${H - 44}" width="18" height="3" rx="1.5" fill="${C.accent}"/>` +
    `<path d="${lab.d}" fill="${dim}"/>`;
  return svg(W, H, body);
}

// Gambar header (kanan atas halaman wizard): 150 × 57, latar mengikuti MUI_BGCOLOR (paper)
function installerHeader() {
  const W = 150;
  const H = 57;
  const l = lockup(C.ink, C.ink, 160);
  const lh = 24;
  const s = lh / l.height;
  const x = W - 14 - l.width * s;
  return svg(W, H, `<rect width="${W}" height="${H}" fill="${C.paper}"/><g transform="translate(${x} ${(H - lh) / 2}) scale(${s})">${l.body}</g>`);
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

  // Logo utama + ikon aplikasi
  const logo = logoSvg();
  fs.writeFileSync(path.join(ROOT, "assets/logo.svg"), logo);
  put("logo/baseup-logo.svg", logo);
  const logoPng = (s) => rasterize(logo, s, s);
  for (const s of [32, 64, 128, 256, 512, 1024]) put(`logo/baseup-logo-${s}.png`, await logoPng(s));
  // ikon aplikasi: tiap ukuran digambar langsung dari vektor agar tajam
  const appIcon = (name, data) => {
    fs.writeFileSync(path.join(ROOT, "assets", name), data);
    console.log("dibuat", name);
  };
  appIcon("icon.png", await logoPng(512));
  appIcon("tray.png", await logoPng(32));
  appIcon("tray@2x.png", await logoPng(64));
  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  appIcon("icon.ico", ico(await Promise.all(icoSizes.map(async (s) => [s, await logoPng(s)]))));

  // Mark tanpa tile (latar transparan)
  const markSvg = (fill) => svg(BOX.w, BOX.h, `<g transform="translate(${-BOX.x} ${-BOX.y})">${mark(fill)}</g>`);
  for (const [name, fill] of [["dark", C.steel], ["light", C.ink]]) {
    const m = markSvg(fill);
    put(`logo/baseup-mark-for-${name}-bg.svg`, m);
    put(`logo/baseup-mark-for-${name}-bg.png`, await rasterize(m, BOX.w * 3, BOX.h * 3));
  }

  // Wordmark & lockup horizontal
  for (const [name, text] of [["dark", C.steel], ["light", C.ink]]) {
    const wm = wordmark(text);
    put(`lockup/baseup-wordmark-for-${name}-bg.svg`, wm);
    const l = lockup(text, text);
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
  await bmp("installer/installer-sidebar.bmp", sidebar(true, { label: "INSTALL" }), 164, 314);
  await bmp("installer/uninstaller-sidebar.bmp", sidebar(false, { label: "UNINSTALL" }), 164, 314);
  await bmp("installer/installer-header.bmp", installerHeader(), 150, 57);
  app.quit();
}

app.disableHardwareAcceleration();
app.whenReady().then(main).catch((e) => {
  console.error(e);
  app.exit(1);
});
