"use strict";
// Pemeriksaan kesehatan berkala: koneksi database, folder sumber & folder tujuan.
// Hasil: { [key]: { ok, error, label, kind, ref } }
const fs = require("fs");
const { drivers, resolveConnection } = require("./runners/database");
const { withTimeout, friendlyError } = require("./util");
const { targetFor } = require("./targets");
const schedule = require("./schedule");
const { fmtBytes } = require("./messages");

const GB = 1024 ** 3;

function ago(ms) {
  const h = ms / 3600e3;
  return h < 48 ? `${Math.round(h)} jam` : `${Math.round(h / 24)} hari`;
}

// Jarak antar-jadwal (ms), diperkirakan dari dua jadwal berikutnya.
function periodOf(sched) {
  const a = schedule.nextRun(sched, new Date());
  const b = a && schedule.nextRun(sched, new Date(a.getTime() + 1000));
  return a && b ? b - a : null;
}

// Backup "tertinggal": backup berhasil terakhir sudah lebih dari 2x jarak jadwal
// (minimal +1 jam), misalnya karena komputer sering mati atau backup terus gagal.
function staleCheck(job, st) {
  const period = periodOf(job.schedule);
  if (!period || !st || !st.lastSuccessAt) return null;
  const age = Date.now() - new Date(st.lastSuccessAt).getTime();
  const limit = 2 * period + 3600e3;
  const ok = age <= limit;
  return { ok, error: ok ? null : `Backup terakhir yang berhasil ${ago(age)} lalu, padahal jadwalnya tiap ${ago(period)}.`, kind: "stale", ref: job.id, label: job.name };
}

// Disk hampir penuh: sisa ruang kurang dari 2x ukuran backup terakhir, kurang dari
// 1 GB, atau kurang dari 5% kapasitas.
function diskCheck(space, need, dir, label, ref) {
  if (!space || !space.total) return null;
  const low = space.free < Math.max(GB, need * 2) || space.free / space.total < 0.05;
  return {
    ok: !low,
    error: low ? `Sisa ruang di ${dir} tinggal ${fmtBytes(space.free)} dari ${fmtBytes(space.total)}${need ? `; backup terakhir ${fmtBytes(need)}` : ""}.` : null,
    kind: "disk",
    ref,
    label,
    free: space.free,
    total: space.total,
  };
}

async function check(fn) {
  try {
    await fn();
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

async function checkAll(cfg, state = {}) {
  const out = {};
  const jobs = cfg.jobs.filter((j) => j.enabled);
  const usedConns = new Set(jobs.filter((j) => j.kind !== "files").map((j) => j.connectionId));

  await Promise.all(
    cfg.connections.filter((c) => usedConns.has(c.id)).map(async (c) => {
      const conn = resolveConnection(cfg, c.id);
      const r = await check(() => withTimeout(drivers[conn.type].testConnection(conn), 20000, "Server tidak merespons (20 dtk)"));
      out[`conn:${c.id}`] = { ...r, error: r.ok ? null : friendlyError({ message: r.error }, conn), kind: "connection", ref: c.id, label: c.name };
    }),
  );

  const dests = new Map();
  for (const j of jobs) {
    if (j.kind === "files") {
      const missing = [];
      for (const s of j.sources || []) {
        try {
          await fs.promises.access(s, fs.constants.R_OK);
        } catch {
          missing.push(s);
        }
      }
      out[`src:${j.id}`] = {
        ok: !missing.length,
        error: missing.length ? `Folder sumber tidak ditemukan: ${missing.join(", ")}` : null,
        kind: "source",
        ref: j.id,
        label: j.name,
      };
    }
    const d = j.destination || cfg.settings.defaultDestination;
    const key = `${j.targetId || "local"}|${d}`;
    const stale = staleCheck(j, state[j.id]);
    if (stale) out[`stale:${j.id}`] = stale;
    if (!dests.has(key)) dests.set(key, { dir: d, targetId: j.targetId, jobs: [] });
    dests.get(key).jobs.push(j);
  }

  await Promise.all(
    [...dests.values()].map(async ({ dir, targetId, jobs: js }) => {
      let space = null;
      const r = await check(async () => {
        const t = targetFor(cfg, targetId);
        try {
          await withTimeout(t.prepare().then(() => t.writable(dir)), 30000, "Lokasi simpan tidak merespons (30 dtk)");
          // Disk lokal/share melaporkan sisa ruang; Google Drive/OneDrive melaporkan kuota.
          if (t.space) space = await withTimeout(t.space(dir), 15000, "").catch(() => null);
        } finally {
          await t.close();
        }
      });
      const need = Math.max(0, ...js.map((j) => (state[j.id] && state[j.id].lastSize) || 0));
      for (const j of js) {
        out[`dest:${j.id}`] = { ...r, error: r.ok ? null : `Folder tujuan tidak bisa ditulis (${dir}): ${r.error}`, kind: "destination", ref: j.id, label: j.name };
        const disk = r.ok && diskCheck(space, need, dir, j.name, j.id);
        if (disk) out[`disk:${j.id}`] = disk;
      }
    }),
  );
  return out;
}

module.exports = { checkAll };
