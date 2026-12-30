"use strict";
// Pendaftaran semua handler IPC. Setiap handler dipanggil dari renderer sebagai
// window.api.<nama>(arg) dan menjawab { ok, data } atau { ok:false, error }.
// Daftar nama dikirim ke preload, jadi menambah handler cukup di modul domainnya.
const { ipcMain } = require("electron");
const lock = require("../lock");

const MODULES = {
  data: require("./data"),
  settings: require("./settings"),
  connections: require("./connections"),
  targets: require("./targets"),
  jobs: require("./jobs"),
  backups: require("./backups"),
  system: require("./system"),
  security: require("./security"),
  update: require("./update"),
  transfer: require("./transfer"),
};

function collectHandlers() {
  const all = {};
  for (const [mod, handlers] of Object.entries(MODULES)) {
    for (const [name, fn] of Object.entries(handlers)) {
      if (all[name]) throw new Error(`Handler IPC "${name}" didefinisikan dua kali (${mod})`);
      all[name] = fn;
    }
  }
  return all;
}

function registerIpc() {
  const handlers = collectHandlers();
  for (const [name, fn] of Object.entries(handlers)) {
    ipcMain.handle(name, async (_e, arg) => {
      try {
        if (lock.isLocked() && !lock.OPEN_WHILE_LOCKED.has(name)) throw new Error("Aplikasi terkunci.");
        return { ok: true, data: await fn(arg) };
      } catch (e) {
        return { ok: false, error: e && e.message ? e.message : String(e) };
      }
    });
  }
  // dipakai preload.js untuk membangun window.api
  ipcMain.on("baseup:handlers", (e) => {
    e.returnValue = Object.keys(handlers);
  });
}

module.exports = { registerIpc };
