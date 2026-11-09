"use strict";
// Teks event engine: level, judul, dan isi untuk tiap hasil backup & pemeriksaan.
const { test } = require("node:test");
const assert = require("node:assert");
const { isolate, core } = require("./helpers");

isolate("messages");
const m = core("messages");
const job = { id: "j1", name: "Harian" };

test("fmtBytes", () => {
  assert.equal(m.fmtBytes(0), "0 B");
  assert.equal(m.fmtBytes(512), "512 B");
  assert.equal(m.fmtBytes(1536), "1.5 KB");
  assert.equal(m.fmtBytes(5 * 1024 ** 3), "5.0 GB");
});

test("event hasil backup", () => {
  const ok = m.runEvents(job, { id: "r", kind: "database", status: "success", files: [{ ok: true }], totalBytes: 2048 });
  assert.deepEqual(ok.map((e) => [e.level, e.title]), [["success", "Backup berhasil: Harian"]]);
  assert.equal(ok[0].body, "1 database · 2.0 KB");
  const partial = m.runEvents(job, { id: "r", kind: "database", status: "partial", files: [{ ok: true }, { ok: false, db: "toko", error: "putus" }] });
  assert.equal(partial[0].body, "1 dari 2 database gagal — toko: putus");
  const retry = m.runEvents(job, { id: "r", kind: "files", status: "failed", error: "x", files: [], attempt: 0, retryOf: 2, retryAt: new Date().toISOString() });
  assert.deepEqual(retry.map((e) => e.level), ["error", "info"]);
  assert.match(retry[1].body, /Percobaan ulang 1 dari 2/);
});

test("event kesehatan: disk & tertinggal hanya peringatan", () => {
  assert.equal(m.healthEvent({ kind: "disk", label: "Harian" }, false, "x").level, "warning");
  assert.equal(m.healthEvent({ kind: "connection", label: "DB" }, false, "x").level, "error");
  assert.equal(m.healthEvent({ kind: "connection", label: "DB" }, true, "x").title, 'Koneksi "DB" pulih');
});
