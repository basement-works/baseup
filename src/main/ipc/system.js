"use strict";
// Integrasi sistem: dialog file, clipboard, Explorer, tema bilah judul, Service Windows, keluar.
const fs = require("fs");
const path = require("path");
const { app, dialog, shell, clipboard } = require("electron");
const service = require("../../service");
const { state, quitApp } = require("../state");
const { setTitleBarTheme } = require("../window");
const { saveSettings } = require("./settings");

const openDialog = (options) => dialog.showOpenDialog(state.win, options);

module.exports = {
  copyText(text) {
    clipboard.writeText(String(text || ""));
    return true;
  },
  async saveTextFile({ defaultName, content, title }) {
    const r = await dialog.showSaveDialog(state.win, { title: title || "Simpan file", defaultPath: path.join(app.getPath("desktop"), defaultName || "file.txt") });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, content, "utf8");
    return r.filePath;
  },
  async pickFolder(defaultPath) {
    const r = await openDialog({ title: "Pilih folder", defaultPath: defaultPath || undefined, properties: ["openDirectory", "createDirectory"] });
    return r.canceled ? null : r.filePaths[0];
  },
  async pickFolders(defaultPath) {
    const r = await openDialog({ title: "Pilih folder yang akan dibackup", defaultPath: defaultPath || undefined, properties: ["openDirectory", "multiSelections"] });
    return r.canceled ? [] : r.filePaths;
  },
  async pickFile({ title, defaultPath, filters } = {}) {
    const r = await openDialog({ title, defaultPath: defaultPath || undefined, properties: ["openFile"], filters: filters || [{ name: "Semua file", extensions: ["*"] }] });
    return r.canceled ? null : r.filePaths[0];
  },
  openPath(p) {
    if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
    return shell.openPath(p);
  },
  showItem(p) {
    if (fs.existsSync(p)) shell.showItemInFolder(p);
    else shell.openPath(path.dirname(p));
    return true;
  },
  setTitleBar({ dark }) {
    setTitleBarTheme(!!dark);
    return true;
  },

  serviceStatus() {
    return service.status();
  },
  async installService() {
    const r = await service.install(app);
    if (r.ok) saveSettings({ serviceInstalled: true });
    return r;
  },
  async uninstallService() {
    const r = await service.uninstall(app);
    if (r.ok) {
      saveSettings({ serviceInstalled: false });
      state.engine.takeOver(); // kembali ke mode tray: scheduler aplikasi ini langsung aktif
    }
    return r;
  },
  restartService() {
    return service.restart();
  },
  quit() {
    quitApp();
  },
};
