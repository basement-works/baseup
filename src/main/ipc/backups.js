"use strict";
// Restore satu klik & verifikasi ulang file backup dari halaman Riwayat.
const store = require("../../core/store");
const { targetFor } = require("../../core/targets");
const { verifyFile } = require("../../core/verify");
const { jobPassword } = require("../../core/runners/deliver");
const { restoreInfo, inspectBackup, runRestore } = require("../../core/restore-task");
const { send } = require("../window");

let running = null; // AbortController restore yang sedang berjalan

module.exports = {
  restoreInfo(req) {
    return restoreInfo(store.loadConfig(), req);
  },
  // Kenali file backup yang dipilih pengguna: { targetId, path, size }
  inspectBackup(source) {
    return inspectBackup(store.loadConfig(), source);
  },
  async restoreRun(req) {
    if (running) throw new Error("Masih ada restore yang berjalan.");
    running = new AbortController();
    try {
      return await runRestore(store.loadConfig(), req, { signal: running.signal, progress: (p) => send("restore-progress", p) });
    } finally {
      running = null;
    }
  },
  restoreCancel() {
    if (running) running.abort();
  },
  // Hanya untuk lokasi berbasis disk (komputer ini / network share).
  async verifyBackup({ jobId, path: file }) {
    const cfg = store.loadConfig();
    const job = cfg.jobs.find((j) => j.id === jobId);
    const t = targetFor(cfg, job ? job.targetId : null);
    if (!t.fs) throw new Error("Verifikasi ulang hanya tersedia untuk lokasi Komputer ini dan Network share.");
    try {
      await t.prepare();
      return await verifyFile(file, null, { password: job ? jobPassword(job) : null });
    } finally {
      await t.close();
    }
  },
};
