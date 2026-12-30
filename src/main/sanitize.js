"use strict";
// Normalisasi data dari form (renderer) sebelum disimpan, dan penyamaran data
// rahasia sebelum dikirim ke renderer. Fungsi murni (tanpa Electron) agar mudah diuji.
const path = require("path");
const store = require("../core/store");
const { readCa } = require("../core/tls");
const { SECRET_FIELDS, CLOUD_TYPES } = require("../core/targets");

const DEFAULT_PORT = { mysql: 3306, postgres: 5432 };
const MIN_ENCRYPTION_PASSWORD = 8;

// Field non-rahasia yang disimpan per tipe lokasi simpan.
const TARGET_FIELDS = {
  smb: ["host", "user", "domain"],
  sftp: ["host", "port", "user", "hostKey"],
  s3: ["endpoint", "region", "accessKey", "bucket", "pathStyle"],
  gdrive: ["clientId", "account"],
  onedrive: ["clientId", "account"],
};
const TARGET_LABEL = { gdrive: "Google Drive", onedrive: "OneDrive" };

const now = () => new Date().toISOString();
const text = (v, fallback = "") => String(v == null ? fallback : v).trim();

// ---------- Ke renderer: rahasia diganti penanda has_* ----------
function maskTarget(t) {
  const o = { ...t };
  for (const f of SECRET_FIELDS) {
    o["has_" + f] = !!o[f];
    o[f] = "";
  }
  return o;
}

const maskConnection = (c) => ({ ...c, password: "", hasPassword: !!c.password });

const maskJob = (j) => (j.encryption ? { ...j, encryption: { enabled: !!j.encryption.enabled, hasPassword: !!j.encryption.password } } : j);

function publicConfig(cfg) {
  return {
    ...cfg,
    connections: (cfg.connections || []).map(maskConnection),
    jobs: (cfg.jobs || []).map(maskJob),
    targets: (cfg.targets || []).map(maskTarget),
  };
}

// ---------- Dari form ----------
// Password kosong = pakai yang tersimpan (kecuali clearPassword).
function normalizeConnection(payload, prev) {
  const type = ["postgres", "sqlite"].includes(payload.type) ? payload.type : "mysql";
  const conn = { id: prev ? prev.id : store.uid("con_"), type, createdAt: prev ? prev.createdAt : now() };
  if (type === "sqlite") {
    conn.path = text(payload.path);
    conn.name = text(payload.name) || path.basename(conn.path) || "SQLite";
    return conn;
  }
  let password = prev ? prev.password || "" : "";
  if (payload.password) password = store.encrypt(payload.password);
  else if (payload.clearPassword) password = "";
  Object.assign(conn, {
    host: text(payload.host, "127.0.0.1"),
    port: Number(payload.port) || DEFAULT_PORT[type],
    user: text(payload.user),
    password,
    ssl: !!payload.ssl,
    sslVerify: !!payload.ssl && !!payload.sslVerify,
    sslCa: payload.ssl && payload.sslVerify ? readCa(payload.sslCa) : "",
  });
  conn.name = text(payload.name) || `${conn.host}:${conn.port}`;
  return conn;
}

// auth: kredensial akun cloud yang baru dihubungkan ({ refreshToken, clientId, ... }) atau null.
function normalizeTarget(payload, prev, auth) {
  const type = TARGET_FIELDS[payload.type] ? payload.type : "smb";
  if (CLOUD_TYPES.includes(type) && !auth && !(prev && prev.refreshToken)) throw new Error("Hubungkan akun terlebih dahulu.");
  const src = auth ? { ...payload, ...auth } : payload;
  const t = { id: prev ? prev.id : store.uid("tgt_"), type, name: text(src.name), createdAt: prev ? prev.createdAt : now() };
  for (const k of TARGET_FIELDS[type]) if (src[k] !== undefined) t[k] = typeof src[k] === "string" ? src[k].trim() : src[k];
  for (const f of SECRET_FIELDS) {
    if (src[f]) t[f] = store.encrypt(src[f]);
    else if (prev && prev[f] && !src["clear_" + f]) t[f] = prev[f];
  }
  if (!t.name) t.name = t.host || t.bucket || t.endpoint || TARGET_LABEL[type] || type.toUpperCase();
  return t;
}

// Password enkripsi jadwal: kosong = pakai yang tersimpan; disimpan terenkripsi.
function normalizeEncryption(job, prev) {
  const e = job.encryption || {};
  if (!e.enabled) return undefined;
  const pw = String(e.password || "");
  if (pw) {
    if (pw.length < MIN_ENCRYPTION_PASSWORD) throw new Error(`Password enkripsi minimal ${MIN_ENCRYPTION_PASSWORD} karakter.`);
    return { enabled: true, password: store.encrypt(pw) };
  }
  if (prev && prev.encryption && prev.encryption.password) return { enabled: true, password: prev.encryption.password };
  throw new Error("Isi password enkripsi.");
}

function normalizeRetry(retry) {
  if (!retry) return undefined;
  return { count: Math.max(0, Number(retry.count) || 0), delayMin: Math.max(1, Number(retry.delayMin) || 5) };
}

function normalizeJob(job, prev) {
  const common = {
    id: prev ? prev.id : store.uid("job_"),
    kind: job.kind === "files" ? "files" : "database",
    name: text(job.name, "Backup") || "Backup",
    enabled: job.enabled !== false,
    schedule: job.schedule,
    destination: text(job.destination),
    targetId: job.targetId || null,
    options: job.options || {},
    retention: job.retention,
    retry: normalizeRetry(job.retry),
    verify: job.verify !== false,
    encryption: normalizeEncryption(job, prev),
    createdAt: prev ? prev.createdAt : now(),
    updatedAt: now(),
  };
  if (common.kind === "files") {
    return {
      ...common,
      sources: (job.sources || []).map((s) => text(s)).filter(Boolean),
      excludes: job.excludes || [],
      mode: job.mode === "mirror" ? "mirror" : "zip",
    };
  }
  return { ...common, connectionId: job.connectionId, databases: job.databases };
}

module.exports = { publicConfig, maskTarget, maskConnection, normalizeConnection, normalizeTarget, normalizeJob, normalizeEncryption };
