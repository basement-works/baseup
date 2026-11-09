"use strict";
// Backup terenkripsi lalu restore: SQLite (baru, timpa, batal) dan folder (baru, asli, zip slip).
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { isolate, core, writeZip } = require("./helpers");

const dir = isolate("restore");
const store = core("store");
const restore = core("restore");
const { verifyFile } = core("verify");
const { BackupEngine } = core("engine");
const { sourceLabels } = core("runners/files");
const { DatabaseSync } = require("node:sqlite");

const PASSWORD = "rahasia-kantor-1";
const dbf = path.join(dir, "kasir.db");
const web = path.join(dir, "htdocs");

function seedSqlite() {
  const db = new DatabaseSync(dbf);
  db.exec(`CREATE TABLE barang(id INTEGER PRIMARY KEY, nama TEXT, harga REAL, foto BLOB);
    CREATE TABLE log(id INTEGER PRIMARY KEY, isi TEXT);
    CREATE INDEX ix_nama ON barang(nama);
    CREATE VIEW mahal AS SELECT * FROM barang WHERE harga > 100;
    CREATE TRIGGER tg AFTER INSERT ON barang BEGIN INSERT INTO log(isi) VALUES ('tambah; ' || NEW.nama); END;`);
  const ins = db.prepare("INSERT INTO barang(nama,harga,foto) VALUES (?,?,?)");
  for (let i = 0; i < 3000; i++) ins.run(`Kopi 'Toraja' ${i}; C:\\path\\x — ü✓`, i * 1.5, crypto.randomBytes(20));
  db.close();
}

// Sidik jari seluruh isi database untuk membandingkan sebelum/sesudah restore.
function fingerprint(file) {
  const d = new DatabaseSync(file, { readOnly: true });
  const data = [
    d.prepare("SELECT id,nama,harga,hex(foto) h FROM barang ORDER BY id").all(),
    d.prepare("SELECT * FROM log ORDER BY id").all(),
    d.prepare("SELECT type,name FROM sqlite_schema ORDER BY name").all(),
  ];
  d.close();
  return crypto.createHash("sha1").update(JSON.stringify(data)).digest("hex");
}

const WEB_FILES = { "index.php": "<?php echo 'hai';", "app/config.php": "<?php $db='x';", "app/upload/foto.jpg": crypto.randomBytes(400000) };

seedSqlite();
fs.mkdirSync(path.join(web, "app", "upload"), { recursive: true });
fs.mkdirSync(path.join(web, "kosong"));
for (const [n, b] of Object.entries(WEB_FILES)) fs.writeFileSync(path.join(web, n), b);

const cfg = store.loadConfig();
const daily = { type: "daily", times: ["02:00"] };
const encryption = { enabled: true, password: store.encrypt(PASSWORD) };
cfg.connections = [{ id: "c1", type: "sqlite", name: "Kasir", path: dbf }];
cfg.jobs = [
  { id: "j1", kind: "database", name: "Kasir", enabled: true, connectionId: "c1", databases: { mode: "all" }, schedule: daily, destination: path.join(dir, "out"), options: { gzip: true }, retention: { mode: "none" }, encryption },
  { id: "j2", kind: "files", name: "Web", enabled: true, sources: [web], excludes: [], mode: "zip", schedule: daily, destination: path.join(dir, "out"), options: {}, retention: { mode: "none" }, encryption },
];
store.saveConfig(cfg);
const engine = new BackupEngine({ mode: "desktop" });
engine.reloadConfig();
const conn = { ...cfg.connections[0] };
const noop = () => {};

test("SQLite: backup terenkripsi, restore ke file baru identik, password salah ditolak", async () => {
  const before = fingerprint(dbf);
  const run = await engine.runJob(cfg.jobs[0], "manual");
  const item = run.files[0];
  assert.equal(run.status, "success", item.error);
  assert.ok(item.encrypted && /\.sql\.zip$/.test(item.path) && item.verified.encrypted);
  assert.ok(!fs.readFileSync(item.path).includes(Buffer.from("Toraja")));
  assert.equal((await verifyFile(item.path)).ok, false, "tanpa password tidak bisa diverifikasi");

  const progress = [];
  const newFile = path.join(dir, "kasir_restore.db");
  await restore.restoreSqlite({ conn, db: "kasir.db", file: item.path, mode: "new", sqlitePath: newFile, password: PASSWORD, progress: (p) => progress.push(p) });
  assert.equal(fingerprint(newFile), before);
  assert.ok(progress.some((p) => p.read && p.total) && progress.some((p) => p.statements > 0));

  const wrong = path.join(dir, "x.db");
  await assert.rejects(restore.restoreSqlite({ conn, db: "kasir.db", file: item.path, mode: "new", sqlitePath: wrong, password: "salah", progress: noop }), /Password arsip salah/);
  assert.ok(!fs.existsSync(`${wrong}.baseup-restore`), "file sementara dibersihkan");
  await assert.rejects(restore.restoreSqlite({ conn, db: "kasir.db", file: item.path, mode: "new", sqlitePath: newFile, password: PASSWORD, progress: noop }), /sudah ada/);

  // timpa: data asli diubah, restore mengembalikannya; isi lama disimpan sebagai backup pengaman
  const d = new DatabaseSync(dbf);
  d.exec("DELETE FROM barang WHERE id > 10; PRAGMA journal_mode=WAL; INSERT INTO log(isi) VALUES ('sesudah backup');");
  d.close();
  const r = await restore.restoreSqlite({ conn, db: "kasir.db", file: item.path, mode: "overwrite", password: PASSWORD, progress: noop });
  assert.equal(fingerprint(dbf), before);
  assert.ok(fs.readFileSync(r.safety, "utf8").includes("sesudah backup"));

  // dibatalkan di tengah jalan: tidak ada file yang tertinggal
  const ac = new AbortController();
  const cancelled = path.join(dir, "batal.db");
  await assert.rejects(restore.restoreSqlite({ conn, db: "kasir.db", file: item.path, mode: "new", sqlitePath: cancelled, password: PASSWORD, signal: ac.signal, progress: (p) => p.statements && ac.abort() }));
  assert.ok(!fs.existsSync(cancelled) && !fs.existsSync(`${cancelled}.baseup-restore`));
});

test("folder: restore ke folder baru dan ke lokasi asli", async () => {
  const run = await engine.runJob(cfg.jobs[1], "manual");
  const item = run.files[0];
  assert.equal(run.status, "success", item.error);
  assert.ok(item.encrypted && item.verified.ok);

  const dest = path.join(dir, "pulih");
  await restore.restoreFolder({ file: item.path, password: PASSWORD, progress: noop, destFor: (n) => restore.safeJoin(dest, n) });
  for (const [n, b] of Object.entries(WEB_FILES)) assert.ok(fs.readFileSync(path.join(dest, "htdocs", n)).equals(Buffer.from(b)), n);
  assert.ok(fs.existsSync(path.join(dest, "htdocs", "kosong")));

  fs.writeFileSync(path.join(web, "index.php"), "RUSAK");
  const [label] = sourceLabels([web]);
  const destFor = (n) => {
    const [lab, ...rest] = n.split("/");
    return lab === label && rest.length && rest.join("/") ? restore.safeJoin(web, rest.join("/")) : null;
  };
  await restore.restoreFolder({ file: item.path, password: PASSWORD, progress: noop, destFor });
  assert.equal(fs.readFileSync(path.join(web, "index.php"), "utf8"), WEB_FILES["index.php"]);
});

test("zip slip: entri ../ ditolak", async () => {
  fs.writeFileSync(path.join(dir, "e.txt"), "x");
  const evil = await writeZip(path.join(dir, "evil.zip"), [{ name: "../../keluar.txt", file: path.join(dir, "e.txt") }]);
  await assert.rejects(restore.restoreFolder({ file: evil, progress: noop, destFor: (n) => restore.safeJoin(path.join(dir, "aman"), n) }), /tidak aman/);
});
