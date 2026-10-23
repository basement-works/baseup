"use strict";
// Render assets/logo.svg menjadi ikon PNG memakai Electron (offscreen).
// Jalankan: npx electron scripts/make-icon.js
const fs = require("fs");
const path = require("path");
const { app, BrowserWindow } = require("electron");

const ASSETS = path.join(__dirname, "..", "assets");
const svg = fs.readFileSync(path.join(ASSETS, "logo.svg"), "utf8");
const OUT = [
  ["icon.png", 512],
  ["tray.png", 32],
  ["tray@2x.png", 64],
];

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const BASE = 512;
  const win = new BrowserWindow({ width: BASE, height: BASE, show: false, transparent: true, frame: false, webPreferences: { offscreen: true } });
  const html = `<html><body style="margin:0;background:transparent">${svg.replace("<svg ", `<svg width="${BASE}" height="${BASE}" `)}</body></html>`;
  await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  await new Promise((r) => setTimeout(r, 400));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: BASE, height: BASE });
  for (const [name, size] of OUT) {
    fs.writeFileSync(path.join(ASSETS, name), img.resize({ width: size, height: size, quality: "best" }).toPNG());
    console.log("dibuat", name);
  }
  // icon.ico multi-ukuran (entri PNG, didukung Windows Vista+)
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const pngs = sizes.map((s) => img.resize({ width: s, height: s, quality: "best" }).toPNG());
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((s, i) => {
    const e = 6 + i * 16;
    header.writeUInt8(s >= 256 ? 0 : s, e);
    header.writeUInt8(s >= 256 ? 0 : s, e + 1);
    header.writeUInt16LE(1, e + 4); // color planes
    header.writeUInt16LE(32, e + 6); // bit depth
    header.writeUInt32LE(pngs[i].length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += pngs[i].length;
  });
  fs.writeFileSync(path.join(ASSETS, "icon.ico"), Buffer.concat([header, ...pngs]));
  console.log("dibuat icon.ico");
  app.quit();
});
