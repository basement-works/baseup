"use strict";
// Lokasi simpan (target) backup.
//   local : komputer ini (drive, USB, drive jaringan yang di-map)
//   smb   : share Windows/NAS di server lain (dengan kredensial)
//   sftp  : server via SSH/SFTP (Linux, Windows OpenSSH, VPS)
//   s3    : object storage S3-compatible (AWS, R2, MinIO, Wasabi, B2, ...)
//   gdrive / onedrive : Google Drive dan OneDrive lewat API resmi (OAuth)
// Target "fs" (local, smb) ditulis langsung; target lain lewat file staging
// lokal yang kemudian diunggah.
const { LocalTarget } = require("./local");
const { SmbTarget } = require("./smb");
const { SftpTarget } = require("./sftp");
const { S3Target } = require("./s3");
const { CloudTarget } = require("./cloud");
const store = require("../store");

const SECRET_FIELDS = ["password", "secretKey", "passphrase", "privateKey", "refreshToken", "clientSecret"];
const CLOUD_TYPES = ["gdrive", "onedrive"];

function decryptTarget(t) {
  const out = { ...t };
  for (const f of SECRET_FIELDS) if (out[f]) out[f] = store.decrypt(out[f]);
  return out;
}

function createTarget(t) {
  if (!t || t.type === "local") return new LocalTarget();
  if (t.type === "smb") return new SmbTarget(t);
  if (t.type === "sftp") return new SftpTarget(t);
  if (t.type === "s3") return new S3Target(t);
  if (CLOUD_TYPES.includes(t.type)) return new CloudTarget(t);
  throw new Error(`Tipe lokasi simpan tidak dikenal: ${t.type}`);
}

// Simpan kunci server SFTP yang baru dikenal, kecuali lokasinya sudah berubah sementara itu.
function rememberHostKey(id, host, key) {
  const cfg = store.loadConfig();
  const t = (cfg.targets || []).find((x) => x.id === id);
  if (!t || t.hostKey || t.host !== host) return;
  t.hostKey = key;
  store.saveConfig(cfg);
}

// Target untuk sebuah job (targetId kosong = komputer ini).
function targetFor(cfg, targetId) {
  if (!targetId) return createTarget(null);
  const t = (cfg.targets || []).find((x) => x.id === targetId);
  if (!t) throw new Error("Lokasi simpan ini sudah dihapus. Pilih lokasi lain.");
  const inst = createTarget(decryptTarget(t));
  inst.name = t.name;
  inst.onHostKey = (key) => rememberHostKey(t.id, t.host, key);
  return inst;
}

// Retensi di target non-fs: hapus file "<prefix>_<timestamp><ext>" lama.
async function remoteRetention(target, dir, prefix, extPattern, ret) {
  if (!ret || ret.mode === "none" || !(Number(ret.value) > 0)) return [];
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}_\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}${extPattern}$`);
  const files = (await target.listFiles(dir)).filter((f) => re.test(f.name)).sort((a, b) => (a.name < b.name ? 1 : -1));
  let remove = [];
  if (ret.mode === "count") remove = files.slice(Number(ret.value));
  if (ret.mode === "days") {
    const limit = Date.now() - Number(ret.value) * 86400e3;
    remove = files.filter((f) => f.mtimeMs < limit);
    if (remove.length === files.length) remove = remove.slice(1);
  }
  const deleted = [];
  for (const f of remove) {
    try {
      await target.remove(target.join(dir, f.name));
      deleted.push(f.name);
    } catch {}
  }
  return deleted;
}

module.exports = { createTarget, targetFor, decryptTarget, remoteRetention, SECRET_FIELDS, CLOUD_TYPES };
