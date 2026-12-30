"use strict";
// Sumber database (koneksi MySQL/MariaDB, PostgreSQL, SQLite).
const store = require("../../core/store");
const { drivers } = require("../../core/engine");
const { friendlyError, withTimeout } = require("../../core/util");
const { readCa } = require("../../core/tls");
const { normalizeConnection, maskConnection } = require("../sanitize");

const TEST_TIMEOUT_MS = 20000;

// Koneksi dari form; password kosong = pakai yang tersimpan.
function connFromPayload(payload) {
  const existing = payload.id ? store.loadConfig().connections.find((c) => c.id === payload.id) : null;
  let password = payload.password;
  if (!password && existing && !payload.clearPassword) password = store.decrypt(existing.password);
  return { ...(existing || {}), ...payload, password: password || "", sslCa: readCa(payload.sslCa === undefined && existing ? existing.sslCa : payload.sslCa) };
}

// Jalankan operasi driver; error teknis diterjemahkan ke pesan yang mudah dipahami.
async function withDriver(payload, fn) {
  const c = connFromPayload(payload);
  try {
    return await fn(drivers[c.type], c);
  } catch (e) {
    throw new Error(friendlyError(e, c));
  }
}

module.exports = {
  saveConnection(payload) {
    const cfg = store.loadConfig();
    const idx = cfg.connections.findIndex((c) => c.id === payload.id);
    const conn = normalizeConnection(payload, idx >= 0 ? cfg.connections[idx] : null);
    if (idx >= 0) cfg.connections[idx] = conn;
    else cfg.connections.push(conn);
    store.saveConfig(cfg);
    return maskConnection(conn);
  },
  deleteConnection(id) {
    const cfg = store.loadConfig();
    const used = cfg.jobs.filter((j) => j.connectionId === id);
    if (used.length) throw new Error(`Koneksi masih dipakai oleh: ${used.map((j) => j.name).join(", ")}`);
    cfg.connections = cfg.connections.filter((c) => c.id !== id);
    store.saveConfig(cfg);
    return true;
  },
  testConnection(payload) {
    const t0 = Date.now();
    return withDriver(payload, async (driver, c) => {
      const r = await withTimeout(driver.testConnection(c), TEST_TIMEOUT_MS, "Server tidak merespons (20 dtk)");
      return { ...r, ms: Date.now() - t0 };
    });
  },
  listDatabases(payload) {
    return withDriver(payload, (driver, c) => driver.listDatabases(c, { includeSystem: !!payload.includeSystem }));
  },
};
