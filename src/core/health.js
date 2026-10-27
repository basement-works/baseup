"use strict";
// Pemeriksaan kesehatan berkala: koneksi database, folder sumber & folder tujuan.
// Hasil: { [key]: { ok, error, label, kind, ref } }
const fs = require("fs");
const { drivers, resolveConnection } = require("./runners/database");
const { withTimeout, friendlyError } = require("./util");
const { targetFor } = require("./targets");

async function check(fn) {
  try {
    await fn();
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

async function checkAll(cfg) {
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
    if (!dests.has(key)) dests.set(key, { dir: d, targetId: j.targetId, jobs: [] });
    dests.get(key).jobs.push(j);
  }

  await Promise.all(
    [...dests.values()].map(async ({ dir, targetId, jobs: js }) => {
      const r = await check(async () => {
        const t = targetFor(cfg, targetId);
        try {
          await withTimeout(t.prepare().then(() => t.writable(dir)), 30000, "Lokasi simpan tidak merespons (30 dtk)");
        } finally {
          await t.close();
        }
      });
      for (const j of js) {
        out[`dest:${j.id}`] = { ...r, error: r.ok ? null : `Folder tujuan tidak bisa ditulis (${dir}): ${r.error}`, kind: "destination", ref: j.id, label: j.name };
      }
    }),
  );
  return out;
}

module.exports = { checkAll };
