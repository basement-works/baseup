"use strict";
// Baseup by Basement Works — titik masuk proses utama Electron.
//   --agent  : mode headless untuk Service Windows (tanpa jendela)
//   --hidden : mulai tersembunyi di tray (autostart saat login)
// Bagian-bagiannya ada di src/main/: window, tray, lock, notifications, ipc/.
const fs = require("fs");
const { app } = require("electron");

if (process.argv.includes("--agent")) {
  app.disableHardwareAcceleration();
  app.on("window-all-closed", (e) => e.preventDefault());
  require("./agent").runAgent();
  return;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

const { nativeTheme, powerMonitor, dialog } = require("electron");
const store = require("./core/store");
const { BackupEngine } = require("./core/engine");
const { state } = require("./main/state");
const { createWindow, showWindow, send } = require("./main/window");
const { createTray, updateTrayMenu } = require("./main/tray");
const { notify, watchEvents } = require("./main/notifications");
const { applyLoginItem } = require("./main/autostart");
const { registerIpc } = require("./main/ipc");
const updater = require("./main/updater");
const lock = require("./main/lock");

const TRAY_REFRESH_MS = 5000;

app.setAppUserModelId("com.basement.baseup");
// Locale Indonesia: input jam/tanggal tampil dalam format 24 jam.
app.commandLine.appendSwitch("lang", "id");

let trayHintShown = false;
function onCloseToTray() {
  if (trayHintShown) return;
  trayHintShown = true;
  notify("Baseup tetap berjalan", "Backup terjadwal tetap berjalan di latar belakang. Buka lagi lewat ikon di system tray.");
}

// Terkunci/terbuka: renderer memuat ulang (membuang data dari memori) dan menu tray menyesuaikan.
lock.onChange((locked) => {
  send("lock-changed", locked);
  updateTrayMenu();
});

registerIpc();

app.on("second-instance", showWindow);
app.on("window-all-closed", (e) => {
  if (!state.quitting) e.preventDefault?.();
});
app.on("before-quit", () => {
  state.quitting = true;
});
app.on("will-quit", () => {
  if (state.engine) state.engine.release();
});

// Folder data dikunci untuk satu user Windows (lihat core/acl.js). User lain di
// komputer yang sama mendapat pesan jelas, bukan aplikasi kosong yang menimpa config.
function dataDirDenied() {
  try {
    store.ensureDirs();
    if (fs.existsSync(store.P.config)) fs.readFileSync(store.P.config);
    return false;
  } catch (e) {
    return e.code === "EPERM" || e.code === "EACCES";
  }
}

app.whenReady().then(() => {
  if (dataDirDenied()) {
    dialog.showErrorBox(
      "Baseup dipakai akun lain",
      `Baseup di komputer ini dikelola oleh akun Windows lain, jadi akun ini tidak bisa membuka data backup-nya (${store.DATA_DIR}).\n\nMasuk dengan akun pemilik Baseup, atau minta Administrator memberi akses.`,
    );
    app.quit();
    return;
  }
  require("./core/acl")
    .secureForCurrentUser()
    .catch((e) => store.log("secureForCurrentUser", e));
  const cfg = store.loadConfig();
  if (!fs.existsSync(store.P.config)) store.saveConfig(cfg);
  applyLoginItem(cfg.settings.startWithWindows);
  nativeTheme.themeSource = cfg.settings.theme || "system";
  lock.init();

  state.engine = new BackupEngine({ mode: "desktop" });
  state.engine.start();
  createTray();
  createWindow({
    startHidden: process.argv.includes("--hidden"),
    onHide: lock.lock, // masuk ke tray berarti harus membuka password lagi
    onCloseToTray,
  });
  watchEvents();
  setInterval(updateTrayMenu, TRAY_REFRESH_MS);
  powerMonitor.on("lock-screen", lock.lock);
  updater.init();
});
