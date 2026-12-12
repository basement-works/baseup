"use strict";
// Penyimpanan berbasis file di folder data bersama. Folder ini dipakai bersama oleh
// aplikasi desktop (UI) dan agent/service latar belakang, sehingga keduanya selalu
// melihat konfigurasi yang sama.

const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

function resolveDataDir() {
  if (process.env.BASEUP_DATA_DIR) return process.env.BASEUP_DATA_DIR;
  if (process.platform === "win32") {
    return path.join(process.env.PROGRAMDATA || "C:\\ProgramData", "Baseup");
  }
  return path.join(os.homedir(), ".baseup");
}

const DATA_DIR = resolveDataDir();
const P = {
  config: path.join(DATA_DIR, "config.json"),
  state: path.join(DATA_DIR, "state.json"),
  status: path.join(DATA_DIR, "status.json"),
  history: path.join(DATA_DIR, "history.jsonl"),
  events: path.join(DATA_DIR, "events.jsonl"),
  health: path.join(DATA_DIR, "health.json"),
  key: path.join(DATA_DIR, "secret.key"),
  auth: path.join(DATA_DIR, "auth.json"),
  updateResult: path.join(DATA_DIR, "update-result.json"), // ditulis skrip pemasang update
  lock: path.join(DATA_DIR, "engine.lock"),
  queue: path.join(DATA_DIR, "queue"),
  logs: path.join(DATA_DIR, "logs"),
};

function ensureDirs() {
  for (const d of [DATA_DIR, P.queue, P.logs])
    fs.mkdirSync(d, { recursive: true });
}

function readJson(file, fallback) {
  try {
    // BOM diabaikan: file JSON dari PowerShell 5 / Notepad lama diawali BOM UTF-8.
    return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
  } catch {
    return fallback;
  }
}

// Tulis atomik (tmp lalu rename) agar proses lain tidak membaca file setengah jadi.
function writeJson(file, data) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  for (let i = 0; i < 5; i++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (e) {
      if (i === 4) {
        try {
          fs.unlinkSync(tmp);
        } catch {}
        throw e;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

function mtime(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

// ---------- Enkripsi password ----------
let cachedKey = null;
function getKey() {
  if (cachedKey) return cachedKey;
  ensureDirs();
  try {
    cachedKey = Buffer.from(fs.readFileSync(P.key, "utf8").trim(), "hex");
    if (cachedKey.length === 32) return cachedKey;
  } catch {}
  // Dibuat eksklusif ("wx"): bila desktop & agent membuat kunci bersamaan, yang kalah
  // memakai kunci pemenang (bukan menimpanya, yang membuat password tak bisa dibuka).
  const fresh = crypto.randomBytes(32);
  try {
    fs.writeFileSync(P.key, fresh.toString("hex"), { flag: "wx" });
    cachedKey = fresh;
    return cachedKey;
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  // Pemenang mungkin belum selesai menulis: coba baca beberapa kali.
  for (let i = 0; i < 10; i++) {
    const existing = Buffer.from(fs.readFileSync(P.key, "utf8").trim(), "hex");
    if (existing.length === 32) return (cachedKey = existing);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
  // Benar-benar rusak: simpan salinannya, lalu buat kunci baru.
  const broken = `${P.key}.rusak-${Date.now()}`;
  fs.renameSync(P.key, broken);
  log(`secret.key rusak, dipindah ke ${broken}; password tersimpan perlu diisi ulang`);
  fs.writeFileSync(P.key, fresh.toString("hex"), { flag: "wx" });
  cachedKey = fresh;
  return cachedKey;
}

function encrypt(text) {
  if (!text) return "";
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const enc = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return `enc:${Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64")}`;
}

function decrypt(value) {
  if (!value) return "";
  if (!String(value).startsWith("enc:")) return value;
  try {
    const raw = Buffer.from(value.slice(4), "base64");
    const d = crypto.createDecipheriv(
      "aes-256-gcm",
      getKey(),
      raw.subarray(0, 12),
    );
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString(
      "utf8",
    );
  } catch {
    return "";
  }
}

// ---------- Config ----------
const DEFAULT_SETTINGS = {
  defaultDestination: path.join(os.homedir(), "Documents", "Baseup Backups"),
  notify: "all", // all | failure | none
  healthIntervalMin: 10, // pemeriksaan koneksi & folder berkala (0 = mati)
  closeToTray: true,
  startWithWindows: true,
  catchUpMissed: true,
  mysqldumpPath: "",
  pgDumpPath: "",
  theme: "system",
  autoUpdateCheck: true, // cek update saat aplikasi dibuka & tiap 12 jam
  updateSource: "", // kosong = repository di package.json
};

function defaultConfig() {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    connections: [],
    jobs: [],
  };
}

function loadConfig() {
  ensureDirs();
  const cfg = readJson(P.config, null) || defaultConfig();
  cfg.settings = { ...DEFAULT_SETTINGS, ...(cfg.settings || {}) };
  cfg.connections = cfg.connections || [];
  cfg.jobs = cfg.jobs || [];
  cfg.targets = cfg.targets || [];
  return cfg;
}

function saveConfig(cfg) {
  ensureDirs();
  writeJson(P.config, cfg);
}

// ---------- File JSONL (history & events) ----------
function appendJsonl(file, entry) {
  ensureDirs();
  fs.appendFileSync(file, JSON.stringify(entry) + "\n");
}

function readJsonl(file, limit) {
  let text = "";
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return [];
  }
  const lines = text.split("\n").filter(Boolean);
  const out = [];
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
    try {
      out.push(JSON.parse(lines[i]));
    } catch {}
  }
  return out; // terbaru lebih dulu
}

// Rapikan file agar tidak membesar tanpa batas.
function trimJsonl(file, max) {
  try {
    const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
    if (lines.length > max * 1.2)
      fs.writeFileSync(file, lines.slice(-max).join("\n") + "\n");
  } catch {}
}

const appendHistory = (entry) => appendJsonl(P.history, entry);
const readHistory = (limit = 1000) => readJsonl(P.history, limit);
const trimHistory = (max = 5000) => trimJsonl(P.history, max);
function clearHistory() {
  try {
    fs.writeFileSync(P.history, "");
  } catch {}
}

// Event = bahan notifikasi (backup berhasil/gagal, koneksi error/pulih).
// level: success | error | warning | info
function appendEvent(ev) {
  const entry = { id: uid("ev_"), at: new Date().toISOString(), ...ev };
  appendJsonl(P.events, entry);
  trimJsonl(P.events, 1000);
  return entry;
}
const readEvents = (limit = 100) => readJsonl(P.events, limit);
function clearEvents() {
  try {
    fs.writeFileSync(P.events, "");
  } catch {}
}

// ---------- Log ----------
function log(...args) {
  const line = `[${new Date().toISOString()}] ${args.map((a) => (a instanceof Error ? a.stack : typeof a === "string" ? a : JSON.stringify(a))).join(" ")}`;
  try {
    ensureDirs();
    const file = path.join(
      P.logs,
      `engine-${new Date().toISOString().slice(0, 7)}.log`,
    );
    fs.appendFileSync(file, line + "\n");
  } catch {}
  if (process.env.BASEUP_DEBUG) console.log(line);
}

function uid(prefix = "") {
  return prefix + crypto.randomBytes(6).toString("hex");
}

module.exports = {
  DATA_DIR,
  P,
  ensureDirs,
  readJson,
  writeJson,
  mtime,
  encrypt,
  decrypt,
  loadConfig,
  saveConfig,
  defaultConfig,
  DEFAULT_SETTINGS,
  appendHistory,
  readHistory,
  trimHistory,
  clearHistory,
  log,
  uid,
  appendEvent,
  readEvents,
  clearEvents,
};
