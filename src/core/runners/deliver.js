"use strict";
// Mengantar file hasil backup ke lokasi simpan.
//   target fs (lokal/SMB) : ditulis ke "<file>.part" di tujuan, lalu di-rename
//   target remote (SFTP/S3): ditulis ke staging lokal, diunggah, lalu dihapus
const fs = require("fs");
const path = require("path");
const store = require("../store");
const { applyRetention, cleanStaleParts, permissionError } = require("../util");
const { remoteRetention } = require("../targets");
const { verifyFile } = require("../verify");

const STAGING = path.join(store.DATA_DIR, "staging");

function cleanStaging() {
  const limit = Date.now() - 6 * 3600e3;
  try {
    for (const f of fs.readdirSync(STAGING)) {
      const p = path.join(STAGING, f);
      if (fs.statSync(p).mtimeMs < limit) fs.unlinkSync(p);
    }
  } catch {}
}

// Verifikasi gagal -> backup dianggap gagal (dan bisa dicoba ulang otomatis).
function assertVerified(r) {
  if (!r.ok) throw new Error(`Verifikasi gagal: ${r.error}`);
  return r;
}

// -> { writePath, finalPath, commit(onUpload) => size, abort(), verification }
// opts.verify: baca ulang hasil backup sebelum dinyatakan berhasil.
async function openOutput(target, dir, fileName, prefix, opts = {}) {
  const finalPath = target.join(dir, fileName);
  const onVerify = opts.onVerify || (() => {});
  if (target.fs) {
    await target.mkdirp(dir);
    cleanStaleParts(dir, prefix);
    const writePath = finalPath + ".part";
    return {
      writePath,
      finalPath,
      verification: null,
      async commit() {
        try {
          await fs.promises.rename(writePath, finalPath);
        } catch (e) {
          throw permissionError(e, finalPath);
        }
        if (opts.verify) {
          // Dibaca dari lokasi simpan itu sendiri (termasuk share jaringan).
          onVerify();
          const r = await verifyFile(finalPath, opts.signal, { password: opts.password });
          if (!r.ok) await fs.promises.unlink(finalPath).catch(() => {});
          this.verification = assertVerified(r);
        }
        return (await fs.promises.stat(finalPath)).size;
      },
      async abort() {
        await fs.promises.unlink(writePath).catch(() => {});
      },
    };
  }
  fs.mkdirSync(STAGING, { recursive: true });
  cleanStaging();
  const writePath = path.join(STAGING, `${Date.now()}-${process.pid}-${fileName}`);
  return {
    writePath,
    finalPath,
    verification: null,
    async commit(onUpload) {
      const size = (await fs.promises.stat(writePath)).size;
      let local = null;
      if (opts.verify) {
        onVerify();
        local = assertVerified(await verifyFile(writePath, opts.signal, { password: opts.password }));
      }
      let sent = 0;
      if (onUpload) onUpload(0, size);
      await target.upload(writePath, finalPath, (n) => {
        sent += n;
        if (onUpload) onUpload(sent, size);
      });
      await fs.promises.unlink(writePath).catch(() => {});
      if (local) {
        // Isi sudah diperiksa sebelum diunggah; di server cukup dicocokkan ukurannya.
        const remote = (await target.listFiles(dir)).find((f) => f.name === fileName);
        if (!remote) throw new Error("Verifikasi gagal: file tidak ditemukan di lokasi simpan setelah diunggah");
        if (remote.size !== undefined && remote.size !== size) {
          // File rusak jangan dibiarkan: namanya cocok dengan pola retensi, sehingga bisa
          // ikut dihitung dan menggeser backup lama yang masih bagus.
          await Promise.resolve(target.remove(finalPath)).catch(() => {});
          throw new Error(`Verifikasi gagal: ukuran di lokasi simpan ${remote.size} byte, seharusnya ${size} byte`);
        }
        this.verification = { ...local, remoteSize: remote.size };
      }
      return size;
    },
    async abort() {
      await fs.promises.unlink(writePath).catch(() => {});
    },
  };
}

// Password enkripsi milik jadwal (terenkripsi di config), atau null bila tidak dienkripsi.
function jobPassword(job) {
  const e = job.encryption;
  return e && e.enabled && e.password ? store.decrypt(e.password) : null;
}

// File sementara di staging lokal (dihapus pemanggil setelah dipakai).
function stagingFile(name) {
  fs.mkdirSync(STAGING, { recursive: true });
  cleanStaging();
  return path.join(STAGING, `${Date.now()}-${process.pid}-${name}`);
}

async function retention(target, dir, prefix, extPattern, ret) {
  if (target.fs) return applyRetention(dir, prefix, extPattern, ret);
  return remoteRetention(target, dir, prefix, extPattern, ret);
}

module.exports = { openOutput, retention, jobPassword, stagingFile };
