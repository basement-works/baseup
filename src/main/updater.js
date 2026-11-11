"use strict";
// Pembaruan aplikasi (electron-updater), dioperasikan manual dari Pengaturan:
// periksa → unduh → pasang. Umpan pembaruan diatur lewat build.publish di
// package.json (provider "generic"); electron-builder menuliskannya ke
// resources/app-update.yml saat build, dan updater membacanya dari sana.
//
// Urutan pemasangan: Service Windows dijeda dulu (agent berhenti dengan anggun
// lewat flag update-pending, lihat src/agent.js) supaya installer bebas
// menimpa file di Program Files — task Task Scheduler tidak di-restart di
// tengah instalasi karena agent keluar dengan exit 0. Setelah versi baru
// berjalan, src/main.js mengaktifkan service kembali secara otomatis.
const { app } = require("electron");
const { autoUpdater } = require("electron-updater");
const store = require("../core/store");
const service = require("../service");
const { send } = require("./window");

// Mode tombol manual: jangan mengunduh atau memasang tanpa perintah pengguna.
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;

let phase = "idle"; // idle | downloading | ready
let updateInfo = null;

function progress(payload) {
  send("update-progress", { phase, ...payload });
}

autoUpdater.on("download-progress", (p) => {
  progress({ percent: p.percent, transferred: p.transferred, total: p.total, bps: p.bytesPerSecond });
});

autoUpdater.on("update-downloaded", () => {
  phase = "ready";
  progress({ percent: 100 });
});

autoUpdater.on("error", (e) => {
  // Kegagalan saat memeriksa versi sudah dilaporkan lewat hasil IPC check();
  // event error hanya perlu diteruskan bila terjadi saat mengunduh.
  if (phase !== "downloading") return;
  phase = "idle";
  progress({ error: e && e.message ? e.message : String(e) });
});

// Lock agent ditulis engine tiap 5 detik dan dihapus saat berhenti dengan anggun,
// jadi cukup memantau file ini (tanpa spawn PowerShell berulang-ulang).
const agentAlive = () => {
  const l = store.readJson(store.P.lock, null);
  return !!(l && l.mode === "agent" && Date.now() - (l.at || 0) < 25000);
};

async function check() {
  if (!app.isPackaged) throw new Error("Pembaruan hanya tersedia pada aplikasi yang sudah terpasang.");
  const r = await autoUpdater.checkForUpdates();
  updateInfo = r && r.updateInfo ? r.updateInfo : null;
  const current = autoUpdater.currentVersion.version;
  const available = !!(r && (r.isUpdateAvailable || (r.version && r.version !== current)));
  return { current, available, version: updateInfo ? updateInfo.version : null, releaseDate: updateInfo ? updateInfo.releaseDate : null };
}

async function download() {
  if (!updateInfo) throw new Error("Periksa pembaruan dulu.");
  phase = "downloading";
  progress({ percent: 0 });
  await autoUpdater.downloadUpdate();
  return true;
}

async function install() {
  if (phase !== "ready") throw new Error("Pembaruan belum selesai diunduh.");
  // Jeda Service Windows bila terpasang: agent berhenti sendiri (poll 2 detik),
  // beri waktu paling lama 20 detik sebelum tetap lanjut — installer NSIS
  // juga bisa menghentikan proses yang tersisa lewat CHECK_APP_RUNNING.
  try {
    const svc = await service.status();
    if (svc && svc.installed) {
      store.writeJson(store.P.updatePending, { at: Date.now(), version: updateInfo ? updateInfo.version : null });
      const deadline = Date.now() + 20000;
      while (agentAlive() && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  } catch (e) {
    store.log("Gagal menjeda service sebelum pembaruan", e);
  }
  // Pasang senyap lalu jalankan kembali app versi baru. Karena instalasi
  // perMachine, Windows memunculkan satu prompt UAC di sini.
  autoUpdater.quitAndInstall(true, true);
}

module.exports = { check, download, install };
