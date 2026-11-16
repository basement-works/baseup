"use strict";
// Baseup by basement — titik masuk proses utama Electron.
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

const { nativeTheme, powerMonitor } = require("electron");
const store = require("./core/store");
const { BackupEngine } = require("./core/engine");
const { state } = require("./main/state");
const { createWindow, showWindow, send } = require("./main/window");
const { createTray, updateTrayMenu } = require("./main/tray");
const { notify, watchEvents } = require("./main/notifications");
const { applyLoginItem } = require("./main/autostart");
const { registerIpc } = require("./main/ipc");
<<<<<<< HEAD
const updater = require("./main/updater");
=======
const service = require("./service");
>>>>>>> 066a4d287808e122fae188ccc3eff6885bc9ae55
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

// Setelah pembaruan aplikasi: service sengaja dijeda saat instalasi (flag
// update-pending, ditulis src/main/updater.js). Versi baru yang sedang berjalan
// ini mengaktifkan kembali tasknya — satu prompt izin Administrator, sama
// seperti restart manual dari Pengaturan. Sementara itu backup tetap berjalan
// dari aplikasi desktop (engine mengambil alih lock sampai agent siap).
async function resumeServiceAfterUpdate() {
  if (!store.readJson(store.P.updatePending, null)) return;
  try {
    fs.unlinkSync(store.P.updatePending);
  } catch {}
  let installed = true;
  try {
    const st = await service.status();
    installed = !!(st && st.installed);
  } catch {}
  if (!installed) return;
  store.log(`Menjalankan ulang service setelah pembaruan ke v${app.getVersion()}`);
  try {
    const r = await service.resume();
    if (!r || !r.ok) throw new Error((r && r.error) || "Gagal menjalankan task service.");
  } catch (e) {
    store.log("Gagal menjalankan service setelah pembaruan", e);
    notify("Service belum aktif lagi", "Backup sementara berjalan dari aplikasi desktop. Jalankan ulang lewat Pengaturan → Layanan latar belakang → Restart.");
  }
}

app.whenReady().then(() => {
  store.ensureDirs();
  const cfg = store.loadConfig();
  if (!fs.existsSync(store.P.config)) store.saveConfig(cfg);
  applyLoginItem(cfg.settings.startWithWindows);
  nativeTheme.themeSource = cfg.settings.theme || "system";
  lock.init();

  state.engine = new BackupEngine({ mode: "desktop" });
  state.engine.start();
  resumeServiceAfterUpdate();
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
