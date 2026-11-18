"use strict";
// Ikon & menu system tray. Saat aplikasi terkunci, menu hanya berisi "Buka Baseup"
// agar nama jadwal dan tombol backup tidak bisa dipakai tanpa password.
const fs = require("fs");
const path = require("path");
const { Tray, Menu, nativeImage, shell } = require("electron");
const store = require("../core/store");
const { state, quitApp } = require("./state");
const { ASSETS, showWindow } = require("./window");
const lock = require("./lock");

let tray = null;

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(ASSETS, "tray.png")));
  tray.setToolTip("Baseup — backup otomatis by Basement Works");
  tray.on("click", showWindow);
  updateTrayMenu();
}

function ownerLabel() {
  const owner = store.readJson(store.P.lock, null);
  if (owner && owner.mode === "agent") return "Dijalankan oleh Service Windows";
  return state.engine && state.engine.isOwner() ? "Scheduler aktif di aplikasi ini" : "Scheduler tidak aktif";
}

function updateTrayMenu() {
  if (!tray) return;
  if (lock.isLocked()) {
    tray.setContextMenu(Menu.buildFromTemplate([{ label: "Buka Baseup", click: showWindow }]));
    return;
  }
  const cfg = store.loadConfig();
  const running = Object.keys(store.readJson(store.P.status, {}).running || {}).length;
  const jobItems = cfg.jobs.slice(0, 20).map((j) => ({
    label: `${j.kind === "files" ? "Folder" : "Database"} · ${j.name}`,
    click: () => state.engine.requestRun(j.id),
  }));
  const backupDir = cfg.settings.defaultDestination;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Buka Baseup", click: showWindow },
      { type: "separator" },
      { label: running ? `${running} backup sedang berjalan` : "Tidak ada backup berjalan", enabled: false },
      { label: ownerLabel(), enabled: false },
      { type: "separator" },
      { label: "Backup sekarang", submenu: jobItems.length ? jobItems : [{ label: "Belum ada jadwal", enabled: false }] },
      { label: "Buka folder backup", click: () => fs.promises.mkdir(backupDir, { recursive: true }).catch(() => {}).then(() => shell.openPath(backupDir)) },
      { type: "separator" },
      { label: "Keluar dari Baseup", click: quitApp },
    ]),
  );
}

module.exports = { createTray, updateTrayMenu };
