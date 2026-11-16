"use strict";
<<<<<<< HEAD
// Alur update aplikasi: cek -> unduh (diverifikasi SHA-512) -> pasang & mulai ulang.
// Status dikirim ke renderer lewat event "update-status" setiap kali berubah.
// Pemasangan memakai satu skrip PowerShell ber-hak Administrator (satu dialog UAC):
// tunggu Baseup tertutup, hentikan Service Windows sementara, jalankan installer
// senyap, nyalakan service lagi, lalu buka Baseup sebagai pengguna biasa.
const fs = require("fs");
const path = require("path");
const { app } = require("electron");
const { execFile } = require("child_process");
const store = require("../core/store");
const update = require("../core/update");
const { state, quitApp } = require("./state");
const { send } = require("./window");
const pkg = require("../../package.json");

// Versi dari package.json (sama dengan versi installer), tidak bergantung cara aplikasi dijalankan.
const CURRENT = pkg.version;

const AUTO_FIRST_DELAY_MS = 20e3;
const AUTO_INTERVAL_MS = 12 * 3600e3;
const UPDATES_DIR = () => path.join(store.DATA_DIR, "updates");

// phase: idle | checking | latest | available | downloading | ready | installing | error
let st = { phase: "idle", info: null, error: null, checkedAt: null, progress: null, file: null };
let downloadCtrl = null;

const source = () => store.loadConfig().settings.updateSource || pkg.repository || "";

function publicState() {
  return { ...st, file: undefined, current: CURRENT, source: source(), packaged: app.isPackaged };
}

function set(patch) {
  st = { ...st, ...patch };
  send("update-status", publicState());
}

// silent: pemeriksaan otomatis; error tidak ditampilkan sebagai status gagal.
async function check({ silent = false } = {}) {
  if (["checking", "downloading", "installing"].includes(st.phase)) return publicState();
  const prev = st;
  set({ phase: "checking", error: null });
  try {
    const info = await update.checkForUpdate(source(), CURRENT);
    const sameReady = prev.phase === "ready" && prev.info && prev.info.version === info.version;
    set({ phase: sameReady ? "ready" : info.available ? "available" : "latest", info, checkedAt: new Date().toISOString(), file: sameReady ? prev.file : null });
  } catch (e) {
    if (silent) set({ phase: prev.phase === "checking" ? "idle" : prev.phase, error: null });
    else set({ phase: "error", error: e.message, checkedAt: new Date().toISOString() });
  }
  return publicState();
}

async function download() {
  if (!st.info || !st.info.available) throw new Error("Tidak ada update untuk diunduh.");
  if (st.phase === "downloading") return publicState();
  downloadCtrl = new AbortController();
  set({ phase: "downloading", error: null, progress: { got: 0, total: st.info.size } });
  let last = 0;
  try {
    const dest = path.join(UPDATES_DIR(), st.info.fileName);
    const file = await update.downloadUpdate(st.info, dest, {
      signal: downloadCtrl.signal,
      onProgress: (got, total) => {
        // batasi frekuensi kiriman ke renderer
        if (Date.now() - last > 150 || got === total) {
          last = Date.now();
          set({ progress: { got, total } });
        }
      },
    });
    set({ phase: "ready", file, progress: null });
  } catch (e) {
    set({ phase: "available", error: e.message, progress: null });
  } finally {
    downloadCtrl = null;
  }
  return publicState();
}

function cancelDownload() {
  if (downloadCtrl) downloadCtrl.abort();
}

const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;

function installerScript({ installer, exe, version, resultFile }) {
  return `$ErrorActionPreference = 'Stop'
$exe = ${psQuote(exe)}
function Write-Result($ok, $msg) {
  $json = @{ ok = $ok; version = ${psQuote(version)}; message = $msg; at = (Get-Date).ToString('o') } | ConvertTo-Json
  [IO.File]::WriteAllText(${psQuote(resultFile)}, $json) # UTF-8 tanpa BOM
}
try {
  # tunggu Baseup menutup sendiri (maks 30 detik)
  $deadline = (Get-Date).AddSeconds(30)
  while ((Get-Process | Where-Object { $_.Path -eq $exe }) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
  $task = Get-ScheduledTask -TaskPath '\\Baseup\\' -TaskName 'BackupAgent' -ErrorAction SilentlyContinue
  if ($task) { Stop-ScheduledTask -InputObject $task -ErrorAction SilentlyContinue }
  Get-Process | Where-Object { $_.Path -eq $exe } | Stop-Process -Force -ErrorAction SilentlyContinue
  $p = Start-Process -FilePath ${psQuote(installer)} -ArgumentList '/S' -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "Installer keluar dengan kode $($p.ExitCode)" }
  if ($task) { Start-ScheduledTask -InputObject $task }
  Write-Result $true ''
} catch {
  Write-Result $false $_.Exception.Message
}
# buka lagi sebagai pengguna biasa, bukan Administrator
Start-Process explorer.exe -ArgumentList ('"' + $exe + '"')
`;
}

// Jalankan skrip ber-hak Administrator tanpa menunggu selesai. false bila UAC ditolak.
function startElevated(script) {
  const ps = `try { Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',${psQuote(script)}; 'started' } catch { 'cancelled' }`;
  return new Promise((resolve) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ps], { windowsHide: true }, (_err, stdout) => resolve(String(stdout).includes("started")));
  });
}

async function install() {
  if (st.phase !== "ready" || !st.file || !fs.existsSync(st.file)) throw new Error("Unduh update terlebih dahulu.");
  if (!app.isPackaged) throw new Error("Pemasangan update hanya tersedia di aplikasi yang terpasang.");
  if (process.platform !== "win32") throw new Error("Pemasangan update otomatis hanya untuk Windows.");
  const running = Object.keys(store.readJson(store.P.status, {}).running || {}).length;
  if (running) throw new Error(`Masih ada ${running} backup berjalan. Tunggu sampai selesai, lalu pasang update.`);

  const script = path.join(UPDATES_DIR(), "install-update.ps1");
  fs.writeFileSync(script, installerScript({ installer: st.file, exe: process.execPath, version: st.info.version, resultFile: store.P.updateResult }), "utf8");
  set({ phase: "installing", error: null });
  if (!(await startElevated(script))) {
    set({ phase: "ready", error: "Izin Administrator ditolak. Update belum dipasang." });
    return publicState();
  }
  setTimeout(quitApp, 500); // beri waktu renderer menampilkan status
  return publicState();
}

// Dipanggil saat aplikasi dibuka: catat hasil pemasangan update sebelumnya.
function consumeInstallResult() {
  const r = store.readJson(store.P.updateResult, null);
  if (!r) return;
  try {
    fs.rmSync(store.P.updateResult, { force: true });
  } catch {}
  const now = CURRENT;
  if (r.ok && update.compareVersions(now, r.version) >= 0) {
    store.appendEvent({ level: "success", kind: "update", title: `Baseup diperbarui ke v${now}`, body: "Update terpasang. Jadwal dan pengaturan tetap seperti sebelumnya." });
  } else {
    store.appendEvent({ level: "error", kind: "update", title: `Update ke v${r.version} gagal`, body: r.message || "Installer tidak menyelesaikan pemasangan." });
  }
}

// Bersihkan installer lama yang sudah tidak diperlukan.
function cleanDownloads() {
  try {
    for (const f of fs.readdirSync(UPDATES_DIR())) fs.rmSync(path.join(UPDATES_DIR(), f), { force: true });
  } catch {}
}

function startAutoCheck() {
  const tick = () => {
    if (store.loadConfig().settings.autoUpdateCheck !== false) check({ silent: true });
  };
  setTimeout(tick, AUTO_FIRST_DELAY_MS);
  setInterval(tick, AUTO_INTERVAL_MS);
}

function init() {
  consumeInstallResult();
  cleanDownloads();
  startAutoCheck();
}

module.exports = { init, check, download, cancelDownload, install, status: publicState, installerScript, startElevated };
=======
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
>>>>>>> 066a4d287808e122fae188ccc3eff6885bc9ae55
