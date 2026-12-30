"use strict";
const fs = require("fs");
const path = require("path");

function pad(n) {
  return String(n).padStart(2, "0");
}

function stamp(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function safeName(s) {
  return (
    String(s)
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      .trim() || "backup"
  );
}

function escRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Hapus backup lama sesuai retensi. File dicocokkan dengan pola "<prefix>_<timestamp><ext>".
function applyRetention(dir, prefix, extPattern, ret) {
  if (!ret || ret.mode === "none" || !(Number(ret.value) > 0)) return [];
  const re = new RegExp(
    `^${escRe(prefix)}_\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}${extPattern}$`,
  );
  let files;
  try {
    files = fs
      .readdirSync(dir)
      .filter((f) => re.test(f))
      .sort()
      .reverse();
  } catch {
    return [];
  }
  let remove = [];
  if (ret.mode === "count") remove = files.slice(Number(ret.value));
  if (ret.mode === "days") {
    const limit = Date.now() - Number(ret.value) * 86400e3;
    remove = files.filter((f) => {
      try {
        return fs.statSync(path.join(dir, f)).mtimeMs < limit;
      } catch {
        return false;
      }
    });
    if (remove.length === files.length) remove = remove.slice(1); // selalu sisakan minimal 1 backup
  }
  const deleted = [];
  for (const f of remove) {
    try {
      fs.unlinkSync(path.join(dir, f));
      deleted.push(f);
    } catch {}
  }
  return deleted;
}

function withTimeout(promise, ms, message) {
  let t;
  return Promise.race([
    promise.finally(() => clearTimeout(t)),
    new Promise((_, rej) => {
      t = setTimeout(
        () =>
          rej(
            new Error(message || `Waktu habis (${Math.round(ms / 1000)} dtk)`),
          ),
        ms,
      );
    }),
  ]);
}

const runningAsSystem = () => {
  try {
    const u = require("os").userInfo().username;
    return /^SYSTEM$/i.test(u) || u.endsWith("$");
  } catch {
    return false;
  }
};

// Error izin yang menjelaskan penyebab & solusinya.
function permissionError(e, target, action = "menulis ke") {
  if (!["EPERM", "EACCES", "ENOENT", "EBADF"].includes(e.code)) return e;
  const unc = /^\\\\/.test(target);
  let hint = "Pastikan akun Windows ini punya izin tulis di folder tersebut.";
  if (runningAsSystem()) hint = "Backup sedang dijalankan Service Windows (akun SYSTEM) yang tidak bisa memakai izin/kredensial user. Gunakan Lokasi Simpan tipe Network share dengan username & password server, atau kembali ke mode tray.";
  else if (unc) hint = "Folder jaringan menolak akses. Tambahkan Lokasi Simpan tipe Network share dengan username & password server.";
  if (e.code === "ENOENT" && unc) hint = "Server/share tidak ditemukan atau belum terautentikasi. " + hint;
  const err = new Error(`Tidak punya izin ${action} "${target}" (${e.code}). ${hint}`);
  err.code = e.code;
  return err;
}

// mkdir -p yang tahan path UNC (\\server\share\...) dan folder induk yang tidak
// bisa dibaca: fs.mkdir({recursive}) bawaan bisa gagal EPERM di root share.
async function mkdirp(dir) {
  try {
    await fs.promises.mkdir(dir, { recursive: true });
    return;
  } catch (e) {
    if (!["EPERM", "EACCES", "ENOENT"].includes(e.code)) throw e;
  }
  const abs = path.resolve(dir);
  const root = path.parse(abs).root; // "C:\\" atau "\\\\server\\share\\"
  const parts = abs.slice(root.length).split(/[\\/]+/).filter(Boolean);
  let cur = root;
  for (const seg of parts) {
    cur = path.join(cur, seg);
    try {
      const st = await fs.promises.stat(cur);
      if (!st.isDirectory()) throw new Error(`Bukan folder: ${cur}`);
      continue;
    } catch (e) {
      if (e.code !== "ENOENT") {
        if (e.code === "EPERM" || e.code === "EACCES") continue; // tidak bisa dibaca, tapi mungkin ada
        throw e;
      }
    }
    try {
      await fs.promises.mkdir(cur);
    } catch (e) {
      if (e.code !== "EEXIST") throw permissionError(e, cur, "membuat folder");
    }
  }
}

// Pastikan folder bisa ditulis (dibuat bila belum ada).
async function assertWritable(dir) {
  await mkdirp(dir);
  const probe = path.join(dir, `.baseup-probe-${process.pid}-${Date.now()}`);
  try {
    await fs.promises.writeFile(probe, "ok");
  } catch (e) {
    throw permissionError(e, dir);
  }
  await fs.promises.unlink(probe).catch(() => {});
}

// Hapus file "<prefix>_*.part" sisa proses yang terhenti paksa (aplikasi dimatikan
// saat backup berjalan). Hanya yang tidak berubah > 1 jam, agar file yang sedang
// ditulis proses lain tidak tersentuh.
function cleanStaleParts(dir, prefix) {
  const limit = Date.now() - 3600e3;
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const n of names) {
    if (!n.startsWith(prefix + "_") || !n.endsWith(".part")) continue;
    const f = path.join(dir, n);
    try {
      if (fs.statSync(f).mtimeMs < limit) fs.unlinkSync(f);
    } catch {}
  }
}

// Pesan OpenSSL/Node saat keaslian sertifikat server tidak bisa dipastikan.
const CERT_ERROR = /self[- ]signed certificate|unable to (verify the first|get (local )?issuer) certificate|certificate has expired|certificate is not yet valid|does not match certificate/i;

// Ubah error teknis koneksi menjadi pesan yang mudah dipahami.
function friendlyError(e, c = {}) {
  const msg = (e && e.message) || String(e);
  const code = (e && e.code) || "";
  const where = c.host ? `${c.host}:${c.port}` : "";
  if (code === "ECONNREFUSED" || /ECONNREFUSED/.test(msg)) return `Server tidak bisa dihubungi di ${where} — pastikan database menyala dan port benar.`;
  if (code === "ENOTFOUND" || /ENOTFOUND|getaddrinfo/.test(msg)) return `Host "${c.host}" tidak ditemukan — periksa alamat server.`;
  if (CERT_ERROR.test(msg)) return `Sertifikat server ${where} tidak bisa dipercaya (${msg}). Pilih file sertifikat CA dari penyedia server, atau pastikan alamatnya benar.`;
  if (code === "ETIMEDOUT" || /ETIMEDOUT|timeout/i.test(msg)) return `Koneksi ke ${where} timeout — server lambat, firewall, atau jaringan bermasalah.`;
  if (code === "ER_ACCESS_DENIED_ERROR" || /Access denied|password authentication failed/i.test(msg)) return `Username atau password salah untuk ${c.user || "user ini"}.`;
  if (code === "ER_BAD_DB_ERROR" || /Unknown database|does not exist/i.test(msg)) return `Database tidak ditemukan: ${msg.replace(/^.*?(Unknown database|database)\s*/i, "")}`;
  if (code === "ECONNRESET") return `Koneksi terputus oleh server ${where}.`;
  return msg;
}

module.exports = {
  friendlyError,
  mkdirp,
  permissionError,
  runningAsSystem,
  cleanStaleParts,
  pad,
  stamp,
  safeName,
  escRe,
  applyRetention,
  withTimeout,
  assertWritable,
};
