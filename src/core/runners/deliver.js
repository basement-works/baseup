"use strict";
// Mengantar file hasil backup ke lokasi simpan.
//   target fs (lokal/SMB) : ditulis ke "<file>.part" di tujuan, lalu di-rename
//   target remote (SFTP/S3): ditulis ke staging lokal, diunggah, lalu dihapus
const fs = require("fs");
const path = require("path");
const store = require("../store");
const { applyRetention, cleanStaleParts, permissionError } = require("../util");
const { remoteRetention } = require("../targets");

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

// -> { writePath, finalPath, commit(onUpload) => size, abort() }
async function openOutput(target, dir, fileName, prefix) {
  const finalPath = target.join(dir, fileName);
  if (target.fs) {
    await target.mkdirp(dir);
    cleanStaleParts(dir, prefix);
    const writePath = finalPath + ".part";
    return {
      writePath,
      finalPath,
      async commit() {
        try {
          await fs.promises.rename(writePath, finalPath);
        } catch (e) {
          throw permissionError(e, finalPath);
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
    async commit(onUpload) {
      const size = (await fs.promises.stat(writePath)).size;
      let sent = 0;
      if (onUpload) onUpload(0, size);
      await target.upload(writePath, finalPath, (n) => {
        sent += n;
        if (onUpload) onUpload(sent, size);
      });
      await fs.promises.unlink(writePath).catch(() => {});
      return size;
    },
    async abort() {
      await fs.promises.unlink(writePath).catch(() => {});
    },
  };
}

async function retention(target, dir, prefix, extPattern, ret) {
  if (target.fs) return applyRetention(dir, prefix, extPattern, ret);
  return remoteRetention(target, dir, prefix, extPattern, ret);
}

module.exports = { openOutput, retention };
