"use strict";
// Memindahkan pengaturan Baseup ke komputer lain lewat satu file terenkripsi (.baseup):
// koneksi, lokasi simpan, jadwal, dan semua password-nya. Password di config.json hanya
// bisa dibuka di komputer asal, jadi di sini dibuka dulu lalu seluruh isi file dikunci
// dengan password pilihan pengguna (scrypt + AES-256-GCM).
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { promisify } = require("util");
const store = require("../core/store");
const { SECRET_FIELDS } = require("../core/targets");
const { stamp } = require("../core/util");
const { normalizeConnection, normalizeTarget, normalizeJob } = require("./sanitize");

const scrypt = promisify(crypto.scrypt);
const KDF = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const FORMAT = "baseup-settings";
const VERSION = 1;
const MIN_PASSWORD = 8;
const MAX_FILE = 20 * 1024 * 1024;
const ID = /^[\w-]{1,64}$/;

// Pengaturan yang ikut pindah. Lokasi program dan folder default tergantung komputernya.
const SETTINGS = ["notify", "healthIntervalMin", "closeToTray", "startWithWindows", "catchUpMissed", "theme", "autoUpdateCheck", "updateSource", "googleClientId", "googleClientSecret", "msClientId"];

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

function reveal(value, label) {
  const plain = store.decrypt(value);
  // jangan membuat file yang diam-diam kehilangan password
  if (value && !plain) throw new Error(`Password "${label}" tidak bisa dibaca lagi. Isi ulang password-nya, lalu simpan pengaturan lagi.`);
  return plain;
}

// Private key yang disimpan sebagai path file ikut dibawa isinya.
function embedKey(value, label) {
  if (!value || value.includes("PRIVATE KEY")) return value;
  try {
    return fs.readFileSync(value, "utf8");
  } catch {
    throw new Error(`File private key milik "${label}" tidak ditemukan: ${value}`);
  }
}

function collect(cfg) {
  return {
    connections: cfg.connections.map((c) => ({ ...c, password: reveal(c.password, c.name) })),
    targets: cfg.targets.map((t) => {
      const out = { ...t };
      for (const f of SECRET_FIELDS) if (t[f]) out[f] = reveal(t[f], t.name);
      if (out.privateKey) out.privateKey = embedKey(out.privateKey, t.name);
      return out;
    }),
    jobs: cfg.jobs.map((j) => (j.encryption ? { ...j, encryption: { ...j.encryption, password: reveal(j.encryption.password, j.name) } } : j)),
    settings: pick(cfg.settings, SETTINGS),
  };
}

const deriveKey = (password, salt) => scrypt(String(password).normalize("NFKC"), salt, 32, KDF);

async function seal(cfg, password) {
  if (String(password || "").length < MIN_PASSWORD) throw new Error(`Password minimal ${MIN_PASSWORD} karakter.`);
  const body = { createdAt: new Date().toISOString(), host: os.hostname(), ...collect(cfg) };
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", await deriveKey(password, salt), iv);
  const data = Buffer.concat([c.update(JSON.stringify(body), "utf8"), c.final()]);
  const b64 = (b) => b.toString("base64");
  return JSON.stringify({ format: FORMAT, version: VERSION, salt: b64(salt), iv: b64(iv), tag: b64(c.getAuthTag()), data: b64(data) }, null, 2);
}

async function open(file, password) {
  let box;
  try {
    if (fs.statSync(file).size > MAX_FILE) throw new Error("terlalu besar");
    box = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    box = null;
  }
  if (!box || box.format !== FORMAT) throw new Error("Ini bukan file pengaturan Baseup.");
  if (box.version !== VERSION) throw new Error("File ini dibuat Baseup versi lebih baru. Perbarui Baseup dulu.");
  const bin = (k) => Buffer.from(String(box[k] || ""), "base64");
  const key = await deriveKey(password, bin("salt"));
  try {
    const d = crypto.createDecipheriv("aes-256-gcm", key, bin("iv"), { authTagLength: 16 });
    d.setAuthTag(bin("tag"));
    return JSON.parse(Buffer.concat([d.update(bin("data")), d.final()]).toString("utf8"));
  } catch {
    throw new Error("Password salah, atau file ini rusak.");
  }
}

const summary = (body) => ({
  createdAt: body.createdAt,
  host: body.host,
  connections: (body.connections || []).length,
  targets: (body.targets || []).length,
  jobs: (body.jobs || []).length,
});

const preview = async (file, password) => summary(await open(file, password));

// Isi file melewati normalisasi yang sama dengan form, tetapi id-nya dipertahankan agar
// jadwal tetap menunjuk koneksi dan lokasi yang benar.
function normalized(body, pauseJobs) {
  const list = (k) => (Array.isArray(body[k]) ? body[k] : []);
  const keep = (x) => {
    if (!x || !ID.test(x.id)) throw new Error("File pengaturan ini rusak.");
    return { id: x.id, createdAt: x.createdAt };
  };
  return {
    connections: list("connections").map((c) => normalizeConnection(c, keep(c))),
    targets: list("targets").map((t) => normalizeTarget(t, { ...keep(t), refreshToken: t.refreshToken })),
    jobs: list("jobs").map((j) => normalizeJob(pauseJobs ? { ...j, enabled: false } : j, keep(j))),
  };
}

// Yang id-nya sama diganti isi file; yang lain dibiarkan, jadi tidak ada yang terhapus.
function mergeById(current, incoming) {
  const map = new Map(current.map((x) => [x.id, x]));
  for (const x of incoming) map.set(x.id, x);
  return [...map.values()];
}

async function apply(file, password, { pauseJobs = false } = {}) {
  const body = await open(file, password);
  const next = normalized(body, pauseJobs);
  const cfg = store.loadConfig();
  if (cfg.connections.length || cfg.targets.length || cfg.jobs.length)
    fs.copyFileSync(store.P.config, path.join(store.DATA_DIR, `config.sebelum-impor_${stamp()}.json`));
  for (const k of ["connections", "targets", "jobs"]) cfg[k] = mergeById(cfg[k], next[k]);
  const settings = pick(body.settings || {}, SETTINGS);
  cfg.settings = { ...cfg.settings, ...settings };
  store.saveConfig(cfg);
  return { summary: summary(body), settings };
}

module.exports = { seal, preview, apply, MIN_PASSWORD };
