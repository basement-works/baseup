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

// Pastikan folder bisa ditulis (dibuat bila belum ada).
async function assertWritable(dir) {
  await fs.promises.mkdir(dir, { recursive: true });
  const probe = path.join(dir, `.baseup-probe-${process.pid}-${Date.now()}`);
  await fs.promises.writeFile(probe, "ok");
  await fs.promises.unlink(probe);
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

// Ubah error teknis koneksi menjadi pesan yang mudah dipahami.
function friendlyError(e, c = {}) {
  const msg = (e && e.message) || String(e);
  const code = (e && e.code) || "";
  const where = c.host ? `${c.host}:${c.port}` : "";
  if (code === "ECONNREFUSED" || /ECONNREFUSED/.test(msg)) return `Server tidak bisa dihubungi di ${where} — pastikan database menyala dan port benar.`;
  if (code === "ENOTFOUND" || /ENOTFOUND|getaddrinfo/.test(msg)) return `Host "${c.host}" tidak ditemukan — periksa alamat server.`;
  if (code === "ETIMEDOUT" || /ETIMEDOUT|timeout/i.test(msg)) return `Koneksi ke ${where} timeout — server lambat, firewall, atau jaringan bermasalah.`;
  if (code === "ER_ACCESS_DENIED_ERROR" || /Access denied|password authentication failed/i.test(msg)) return `Username atau password salah untuk ${c.user || "user ini"}.`;
  if (code === "ER_BAD_DB_ERROR" || /Unknown database|does not exist/i.test(msg)) return `Database tidak ditemukan: ${msg.replace(/^.*?(Unknown database|database)\s*/i, "")}`;
  if (code === "ECONNRESET") return `Koneksi terputus oleh server ${where}.`;
  return msg;
}

module.exports = {
  friendlyError,
  cleanStaleParts,
  pad,
  stamp,
  safeName,
  escRe,
  applyRetention,
  withTimeout,
  assertWritable,
};
