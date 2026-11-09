"use strict";
// Jadwal backup: simpan, hapus, aktif/nonaktif, jalankan, batalkan, estimasi folder.
const store = require("../../core/store");
const { scan } = require("../../core/fswalk");
const { withTimeout } = require("../../core/util");
const { normalizeJob } = require("../sanitize");
const { state } = require("../state");
const { updateTrayMenu } = require("../tray");

const SCAN_LIMIT = 300000;
const SCAN_TIMEOUT_MS = 60000;

// Ubah satu jadwal di config lalu simpan. fn(cfg) mengembalikan hasil handler.
function editConfig(fn) {
  const cfg = store.loadConfig();
  const result = fn(cfg);
  store.saveConfig(cfg);
  return result;
}

module.exports = {
  saveJob(job) {
    const clean = editConfig((cfg) => {
      const idx = cfg.jobs.findIndex((j) => j.id === job.id);
      const normalized = normalizeJob(job, idx >= 0 ? cfg.jobs[idx] : null);
      if (idx >= 0) cfg.jobs[idx] = normalized;
      else cfg.jobs.push(normalized);
      return normalized;
    });
    updateTrayMenu();
    return clean;
  },
  deleteJob(id) {
    editConfig((cfg) => {
      cfg.jobs = cfg.jobs.filter((j) => j.id !== id);
    });
    updateTrayMenu();
    return true;
  },
  setJobEnabled({ id, enabled }) {
    editConfig((cfg) => {
      const j = cfg.jobs.find((x) => x.id === id);
      if (!j) return;
      j.enabled = !!enabled;
      j.updatedAt = new Date().toISOString();
    });
    return true;
  },
  runJob(id) {
    state.engine.requestRun(id);
    return true;
  },
  cancelJob(id) {
    state.engine.requestCancel(id);
    return true;
  },
  // Estimasi isi folder sumber (jumlah file & ukuran) untuk wizard.
  async scanFolder({ path: dir, excludes }) {
    const r = await withTimeout(scan(dir, excludes, { limit: SCAN_LIMIT }), SCAN_TIMEOUT_MS, "Folder terlalu besar untuk dihitung cepat");
    return { files: r.files.length, bytes: r.totalBytes, truncated: r.truncated, warnings: r.warnings.length };
  },
};
