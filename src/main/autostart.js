"use strict";
// Jalankan saat login Windows. Hanya untuk aplikasi terpasang (bukan saat development
// atau pengujian dengan BASEUP_DATA_DIR), dan selalu menunjuk ke exe yang sedang
// dipakai sehingga versi lama tidak ikut menyala saat login.
const { app } = require("electron");

const LEGACY_LOGIN_NAMES = ["com.baseup.app"];

function applyLoginItem(enabled) {
  if (process.platform !== "win32" && process.platform !== "darwin") return;
  if (!app.isPackaged || process.env.BASEUP_DATA_DIR) return;
  for (const name of LEGACY_LOGIN_NAMES) app.setLoginItemSettings({ openAtLogin: false, name });
  app.setLoginItemSettings({ openAtLogin: !!enabled, path: process.execPath, args: ["--hidden"] });
}

module.exports = { applyLoginItem };
