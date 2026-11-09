"use strict";
// Normalisasi form & penyamaran rahasia sebelum data dikirim ke tampilan.
const { test } = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { isolate, core } = require("./helpers");

isolate("sanitize");
const store = core("store");
const s = require(path.join(__dirname, "..", "src", "main", "sanitize"));

test("publicConfig tidak pernah membawa rahasia", () => {
  const cfg = {
    settings: {},
    connections: [{ id: "c", password: store.encrypt("db-pw") }],
    targets: [{ id: "t", type: "gdrive", refreshToken: store.encrypt("rt"), clientSecret: store.encrypt("cs") }],
    jobs: [{ id: "j", encryption: { enabled: true, password: store.encrypt("enc-pw") } }],
  };
  const pub = s.publicConfig(cfg);
  const raw = JSON.stringify(pub);
  for (const secret of [cfg.connections[0].password, cfg.targets[0].refreshToken, cfg.targets[0].clientSecret, cfg.jobs[0].encryption.password]) assert.ok(!raw.includes(secret));
  assert.equal(pub.connections[0].hasPassword, true);
  assert.equal(pub.targets[0].has_refreshToken, true);
  assert.deepEqual(pub.jobs[0].encryption, { enabled: true, hasPassword: true });
});

test("koneksi: password kosong mempertahankan yang lama, clearPassword menghapus", () => {
  const prev = s.normalizeConnection({ type: "mysql", host: " db ", user: "root", password: "a" }, null);
  assert.equal(prev.host, "db");
  assert.equal(prev.port, 3306);
  assert.equal(store.decrypt(prev.password), "a");
  assert.equal(s.normalizeConnection({ type: "mysql", user: "root" }, prev).password, prev.password);
  assert.equal(s.normalizeConnection({ type: "mysql", user: "root", clearPassword: true }, prev).password, "");
  assert.equal(s.normalizeConnection({ type: "sqlite", path: "C:\\data\\kasir.db" }, null).name, "kasir.db");
});

test("lokasi cloud wajib terhubung; token dari login disimpan terenkripsi", () => {
  assert.throws(() => s.normalizeTarget({ type: "gdrive" }, null, null), /Hubungkan akun/);
  const t = s.normalizeTarget({ type: "gdrive" }, null, { refreshToken: "RT", clientId: "CID", clientSecret: "SEC", account: "a@b.c" });
  assert.equal(store.decrypt(t.refreshToken), "RT");
  assert.equal(t.name, "Google Drive");
  assert.equal(t.account, "a@b.c");
  const kept = s.normalizeTarget({ type: "gdrive", name: "Drive kantor" }, t, null);
  assert.equal(kept.refreshToken, t.refreshToken);
});

test("jadwal: enkripsi, retry, dan field per jenis", () => {
  assert.throws(() => s.normalizeJob({ kind: "database", encryption: { enabled: true } }, null), /Isi password/);
  assert.throws(() => s.normalizeJob({ kind: "database", encryption: { enabled: true, password: "pendek" } }, null), /minimal 8/);
  const j = s.normalizeJob({ kind: "files", name: " Web ", sources: [" C:\\web ", ""], retry: { count: "3", delayMin: 0 }, encryption: { enabled: true, password: "panjang-sekali" } }, null);
  assert.equal(j.name, "Web");
  assert.deepEqual(j.sources, ["C:\\web"]);
  assert.deepEqual(j.retry, { count: 3, delayMin: 5 });
  assert.equal(j.mode, "zip");
  const again = s.normalizeJob({ ...j, encryption: { enabled: true } }, j);
  assert.equal(again.encryption.password, j.encryption.password, "password kosong = yang tersimpan");
  assert.equal(s.normalizeJob({ ...j, encryption: { enabled: false } }, j).encryption, undefined);
});
