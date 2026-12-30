"use strict";
// Pindah komputer: simpan pengaturan ke file terenkripsi dan pulihkan dari file itu.
const fs = require("fs");
const path = require("path");
const { app, dialog } = require("electron");
const store = require("../../core/store");
const auth = require("../../core/auth");
const { state } = require("../state");
const transfer = require("../transfer");
const { saveSettings } = require("./settings");

module.exports = {
  // File ini memuat semua password, jadi password aplikasi (bila ada) diminta lagi.
  async exportSettings({ password, current }) {
    if (auth.isEnabled() && !(await auth.verify(current)).ok) throw new Error("Password aplikasi salah.");
    const content = await transfer.seal(store.loadConfig(), password);
    const day = new Date().toLocaleDateString("sv-SE");
    const r = await dialog.showSaveDialog(state.win, {
      title: "Simpan pengaturan Baseup",
      defaultPath: path.join(app.getPath("documents"), `Pengaturan Baseup ${day}.baseup`),
      filters: [{ name: "Pengaturan Baseup", extensions: ["baseup"] }],
    });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, content);
    return r.filePath;
  },
  previewImport({ path: file, password }) {
    return transfer.preview(file, password);
  },
  async importSettings({ path: file, password, pauseJobs }) {
    const r = await transfer.apply(file, password, { pauseJobs });
    saveSettings(r.settings); // menerapkan tema dan jalan-saat-login
    return r.summary;
  },
};
