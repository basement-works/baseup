"use strict";
// Pindah komputer: pengaturan dikunci dengan password, dibuka di "komputer lain" (kunci
// secret.key berbeda), dan digabung tanpa menghapus yang sudah ada.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { isolate, core } = require("./helpers");

const dir = isolate("transfer");
const store = core("store");
const T = path.join(__dirname, "..", "src", "main", "transfer");
const transfer = require(T);
const file = path.join(dir, "a.baseup");
const PW = "kunci-pindah-1";
const daily = { type: "daily", times: ["02:00"] };

function seed() {
  const key = path.join(dir, "id_ed25519");
  fs.writeFileSync(key, "-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----");
  const cfg = store.loadConfig();
  cfg.connections = [{ id: "con_1", type: "mysql", name: "Produksi", host: "db", port: 3306, user: "root", password: store.encrypt("rahasia-db"), ssl: false }];
  cfg.targets = [
    { id: "tgt_1", type: "sftp", name: "VPS", host: "vps", port: 22, user: "u", hostKey: "ssh-ed25519 SHA256:x", privateKey: store.encrypt(key) },
    { id: "tgt_2", type: "gdrive", name: "Drive", clientId: "cid", account: "a@b.c", refreshToken: store.encrypt("rahasia-token") },
  ];
  cfg.jobs = [{ id: "job_1", kind: "database", name: "Harian", enabled: true, connectionId: "con_1", databases: { mode: "all" }, schedule: daily, destination: "/b", targetId: "tgt_1", options: {}, retention: { mode: "count", value: 7 }, encryption: { enabled: true, password: store.encrypt("rahasia-zip") } }];
  Object.assign(cfg.settings, { theme: "dark", pgDumpPath: "C:\\alat\\pg_dump.exe" });
  store.saveConfig(cfg);
}

test("file terkunci: tidak ada rahasia terbaca, password salah ditolak", async () => {
  seed();
  await assert.rejects(transfer.seal(store.loadConfig(), "pendek"), /minimal 8/);
  const text = await transfer.seal(store.loadConfig(), PW);
  fs.writeFileSync(file, text);
  for (const s of ["rahasia", "Produksi", "enc:"]) assert.ok(!text.includes(s));
  await assert.rejects(transfer.preview(file, "salah-salah"), /Password salah/);
  const p = await transfer.preview(file, PW);
  assert.deepEqual([p.connections, p.targets, p.jobs], [1, 2, 1]);
  const other = path.join(dir, "lain.json");
  fs.writeFileSync(other, "{}");
  await assert.rejects(transfer.preview(other, PW), /bukan file pengaturan/);
});

test("dipulihkan di komputer lain dengan semua password utuh", () => {
  // proses terpisah dengan folder data kosong = secret.key yang berbeda
  const code = `
    const store = require(${JSON.stringify(path.join(__dirname, "..", "src", "core", "store"))});
    require(${JSON.stringify(T)}).apply(${JSON.stringify(file)}, ${JSON.stringify(PW)}, { pauseJobs: true }).then(() => {
      const c = store.loadConfig();
      process.stdout.write(JSON.stringify({ c, plain: [c.connections[0].password, c.targets[0].privateKey, c.targets[1].refreshToken, c.jobs[0].encryption.password].map(store.decrypt) }));
    });`;
  const r = spawnSync(process.execPath, ["-e", code], { env: { ...process.env, BASEUP_DATA_DIR: path.join(dir, "pc-baru") }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const { c, plain } = JSON.parse(r.stdout);
  assert.equal(plain[0], "rahasia-db");
  assert.match(plain[1], /BEGIN OPENSSH PRIVATE KEY/, "isi private key ikut, bukan path-nya");
  assert.deepEqual(plain.slice(2), ["rahasia-token", "rahasia-zip"]);
  assert.deepEqual([c.jobs[0].id, c.jobs[0].connectionId, c.jobs[0].targetId, c.jobs[0].enabled], ["job_1", "con_1", "tgt_1", false]);
  assert.equal(c.targets[0].hostKey, "ssh-ed25519 SHA256:x");
  assert.equal(c.settings.theme, "dark");
  assert.equal(c.settings.pgDumpPath, "", "lokasi program tidak ikut pindah");
});

test("impor menggabungkan: yang sudah ada tidak terhapus, salinan lama disimpan", async () => {
  const cfg = store.loadConfig();
  cfg.connections[0].name = "Diubah";
  cfg.connections.push({ id: "con_2", type: "sqlite", name: "Lokal", path: "x.db" });
  store.saveConfig(cfg);
  await transfer.apply(file, PW);
  const after = store.loadConfig();
  assert.deepEqual(after.connections.map((c) => c.name), ["Produksi", "Lokal"]);
  assert.equal(after.jobs[0].enabled, true);
  assert.equal(fs.readdirSync(store.DATA_DIR).filter((f) => f.startsWith("config.sebelum-impor_")).length, 1);
});

test("ekspor menolak password yang tidak bisa dibaca, bukan menghilangkannya diam-diam", async () => {
  const cfg = store.loadConfig();
  cfg.connections[0].password = "enc:AAAA";
  await assert.rejects(transfer.seal(cfg, PW), /Password "Produksi" tidak bisa dibaca lagi/);
});
