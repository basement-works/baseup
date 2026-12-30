"use strict";
// Engine: jadwal terlewat, backup tertinggal, disk hampir penuh, verifikasi, dan retry otomatis.
const { test, after } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { isolate, core } = require("./helpers");

const dir = isolate("engine");
const store = core("store");
const schedule = core("schedule");
const { BackupEngine } = core("engine");
const { DatabaseSync } = require("node:sqlite");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = path.join(dir, "out");
const src = path.join(dir, "src");
fs.mkdirSync(src, { recursive: true });
fs.writeFileSync(path.join(src, "a.txt"), "halo ".repeat(1000));
const dbf = path.join(dir, "app.db");
const db = new DatabaseSync(dbf);
db.exec("CREATE TABLE t(id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t(v) VALUES ('a'),('b');");
db.close();

const now = Date.now();
const daily = { type: "daily", times: ["03:00"], startAt: new Date(now - 30 * 86400e3).toISOString() };
const cfg = store.loadConfig();
Object.assign(cfg.settings, { catchUpMissed: false, healthIntervalMin: 0, defaultDestination: out });
cfg.connections = [
  { id: "c1", type: "sqlite", name: "lokal", path: dbf },
  { id: "c2", type: "sqlite", name: "hilang", path: path.join(dir, "tidak-ada.db") },
];
cfg.jobs = [
  { id: "j1", kind: "database", name: "DB OK", enabled: true, connectionId: "c1", databases: { mode: "all" }, schedule: daily, destination: path.join(out, "db"), options: {}, retention: { mode: "none" } },
  { id: "j2", kind: "files", name: "Folder OK", enabled: true, sources: [src], excludes: [], mode: "zip", schedule: daily, destination: path.join(out, "zip"), options: {}, retention: { mode: "none" } },
  { id: "j3", kind: "database", name: "DB Gagal", enabled: true, connectionId: "c2", databases: { mode: "all" }, schedule: daily, destination: path.join(out, "db"), options: {}, retention: { mode: "none" }, retry: { count: 1, delayMin: 1 } },
];
store.saveConfig(cfg);
const sig = (j) => schedule.signature(j.schedule) + "|true";
store.writeJson(store.P.state, {
  // j1: jadwal 3 jam lalu terlewat, backup berhasil terakhir 4 hari lalu, ukuran "raksasa"
  j1: { sig: sig(cfg.jobs[0]), nextRunAt: new Date(now - 3 * 3600e3).toISOString(), lastSuccessAt: new Date(now - 4 * 86400e3).toISOString(), lastSize: 1e15 },
  j2: { sig: sig(cfg.jobs[1]) },
  j3: { sig: sig(cfg.jobs[2]) },
});

const engine = new BackupEngine({ mode: "desktop" });
engine.start();
after(() => engine.stop());
const events = () => store.readEvents(100);
const health = () => store.readJson(store.P.health, { items: {} }).items;
const job = (id) => cfg.jobs.find((j) => j.id === id);

test("jadwal yang terlewat dicatat sebagai peringatan", async () => {
  await sleep(2500);
  const ev = events().find((e) => /Jadwal terlewat: DB OK/.test(e.title));
  assert.ok(ev, "event terlewat ada");
  assert.equal(ev.level, "warning");
});

test("pemeriksaan berkala: backup tertinggal dan disk hampir penuh", async () => {
  while (engine.healthRunning) await sleep(50); // pemeriksaan otomatis mungkin masih berjalan
  await engine.runHealth();
  const h = health();
  assert.equal(h["stale:j1"].ok, false);
  assert.match(h["stale:j1"].error, /4 hari lalu/);
  assert.equal(h["disk:j1"].ok, false);
  const warns = events().filter((e) => /Disk hampir penuh|Backup tertinggal/.test(e.title));
  assert.ok(warns.length >= 2 && warns.every((e) => e.level === "warning"));
});

test("backup berhasil + terverifikasi, dan menghapus tanda tertinggal", async () => {
  const e1 = await engine.runJob(job("j1"), "manual");
  assert.equal(e1.status, "success");
  assert.equal(e1.files[0].verified.ok, true);
  assert.equal(health()["stale:j1"].ok, true);
  const e2 = await engine.runJob(job("j2"), "manual");
  assert.equal(e2.status, "success");
  assert.equal(e2.files[0].verified.entries, 1);
});

test("gagal -> dicoba ulang otomatis, lalu berhenti setelah jatah habis", async () => {
  const state = () => store.readJson(store.P.state, {}).j3;
  const e3 = await engine.runJob(job("j3"), "schedule");
  assert.equal(e3.status, "failed");
  assert.ok(state().retryAt && state().retryAttempt === 1);
  assert.ok(events().some((e) => /^Dicoba lagi pukul .*DB Gagal/.test(e.title)));

  engine.state.j3.retryAt = new Date(Date.now() - 1000).toISOString(); // majukan waktu retry
  await sleep(2500);
  const runs = store.readHistory(100).filter((x) => x.jobId === "j3");
  const last = runs.find((x) => x.trigger === "retry");
  assert.ok(last && last.attempt === 1, "retry berjalan dari tick engine");
  assert.ok(!state().retryAt, "tidak dijadwalkan lagi");
});
