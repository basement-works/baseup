"use strict";
// Perbaikan bug yang bisa menghilangkan data / membuat backup palsu, dan pengetatan keamanan.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");
const { isolate, core } = require("./helpers");

const dir = isolate("hardening");
const store = core("store");
const { runFilesJob } = core("runners/files");
const { runDatabaseJob } = core("runners/database");
const { openOutput } = core("runners/deliver");
const { DumpWriter } = core("writer");
const { ZipWriter } = core("zip");
const { pgDumpFilter } = core("restore");
const update = core("update");
const acl = core("acl");
const { DatabaseSync } = require("node:sqlite");

const ctx = () => ({ signal: new AbortController().signal, progress: () => {}, log: () => {} });

test("mirror: subfolder sumber yang gagal dibaca tidak menghapus salinannya di tujuan", async () => {
  const src = path.join(dir, "mirror-src");
  const dest = path.join(dir, "mirror-dest");
  fs.mkdirSync(path.join(src, "arsip"), { recursive: true });
  fs.writeFileSync(path.join(src, "a.txt"), "a");
  fs.writeFileSync(path.join(src, "arsip", "penting.txt"), "penting");
  const cfg = store.loadConfig();
  const job = { id: "m1", kind: "files", name: "Mirror", mode: "mirror", sources: [src], excludes: [], destination: dest, options: { mirrorDelete: true } };

  let r = await runFilesJob(job, cfg, ctx());
  const copy = path.join(dest, "mirror-src", "arsip", "penting.txt");
  assert.ok(fs.existsSync(copy), "salinan awal dibuat");

  // Subfolder sesaat tidak bisa dibaca (terkunci / akses ditolak / jaringan putus).
  const realReaddir = fs.promises.readdir;
  fs.promises.readdir = async (p, o) => {
    if (path.resolve(p) === path.resolve(src, "arsip")) throw Object.assign(new Error("EACCES"), { code: "EACCES" });
    return realReaddir(p, o);
  };
  try {
    r = await runFilesJob(job, cfg, ctx());
  } finally {
    fs.promises.readdir = realReaddir;
  }
  assert.ok(fs.existsSync(copy), "salinan tidak boleh dihapus hanya karena sumber gagal dibaca");
  assert.ok(r.warnings.some((w) => w.includes("arsip")), "ada peringatan untuk folder yang gagal dibaca");

  // File yang memang dihapus dari sumber tetap ikut dihapus dari tujuan.
  fs.unlinkSync(path.join(src, "a.txt"));
  await runFilesJob(job, cfg, ctx());
  assert.ok(!fs.existsSync(path.join(dest, "mirror-src", "a.txt")));
  assert.ok(fs.existsSync(copy));
});

test("backup DB terenkripsi gagal (bukan ZIP kosong) bila dump tidak bisa dibaca", async () => {
  const dbf = path.join(dir, "enc.db");
  const db = new DatabaseSync(dbf);
  db.exec("CREATE TABLE t(v TEXT); INSERT INTO t VALUES ('x');");
  db.close();
  const out = path.join(dir, "enc-out");
  const cfg = store.loadConfig();
  cfg.connections = [{ id: "c1", type: "sqlite", name: "Enc", path: dbf }];
  const job = { id: "e1", kind: "database", name: "Enc", connectionId: "c1", databases: { mode: "all" }, destination: out, options: {}, retention: { mode: "none" }, encryption: { enabled: true, password: store.encrypt("pw-123") } };

  const realAdd = ZipWriter.prototype.addFile;
  ZipWriter.prototype.addFile = async () => ({ ok: false, error: "file sedang dipakai/terkunci" });
  let r;
  try {
    r = await runDatabaseJob(job, cfg, ctx());
  } finally {
    ZipWriter.prototype.addFile = realAdd;
  }
  assert.equal(r.items[0].ok, false);
  assert.match(r.items[0].error, /enkripsi/i);
  const left = fs.existsSync(out) ? fs.readdirSync(out, { recursive: true }).filter((f) => /\.zip$/.test(f)) : [];
  assert.deepEqual(left, [], "tidak ada arsip kosong yang tertinggal");
});

test("writer gzip: error pada file tujuan menggagalkan write, bukan menggantung", async () => {
  const w = new DumpWriter(path.join(dir, "hang.sql.gz"), { gzip: true });
  const chunk = crypto.randomBytes(1 << 20).toString("hex"); // sulit dikompres -> cepat penuh
  const writing = (async () => {
    for (let i = 0; i < 200; i++) await w.write(chunk);
  })();
  setTimeout(() => w.file.destroy(Object.assign(new Error("ENOSPC: disk penuh"), { code: "ENOSPC" })), 30);
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("write menggantung")), 5000));
  await assert.rejects(Promise.race([writing, timeout]), (e) => e.message !== "write menggantung");
  w.destroy();
});

test("restore PostgreSQL: UTF-8 yang terbelah di batas potongan tetap utuh", async () => {
  const sql = "\\connect toko\nCREATE DATABASE toko;\nINSERT INTO t VALUES ('Kopi ☕ Toraja — ü✓ 日本');\n";
  const buf = Buffer.from(sql, "utf8");
  const parts = [];
  for (let i = 0; i < buf.length; i += 3) parts.push(buf.subarray(i, i + 3)); // memotong di tengah karakter
  let out = "";
  await pipeline(Readable.from(parts), pgDumpFilter(), async function* (src) {
    for await (const c of src) out += c.toString("utf8");
  });
  assert.ok(out.includes("Kopi ☕ Toraja — ü✓ 日本"), out);
  assert.ok(!out.includes("\uFFFD"));
  assert.ok(!/CREATE DATABASE|\\connect/.test(out), "baris database dibuang");
});

test("upload yang ukurannya tidak cocok dihapus dari lokasi simpan", async () => {
  const removed = [];
  const target = {
    fs: false,
    join: (...p) => path.posix.join(...p),
    upload: async () => {},
    listFiles: async () => [{ name: "db_2026-01-01_00-00-00.sql", size: 3 }],
    remove: async (p) => removed.push(p),
  };
  const out = await openOutput(target, "/backup", "db_2026-01-01_00-00-00.sql", "db", { verify: true });
  fs.writeFileSync(out.writePath, "SELECT 1;\n-- Dump completed\n");
  await assert.rejects(out.commit(), /ukuran di lokasi simpan/);
  assert.deepEqual(removed, ["/backup/db_2026-01-01_00-00-00.sql"]);
});

test("sumber update wajib HTTPS (kecuali localhost)", async () => {
  assert.throws(() => update.parseSource("http://cdn.contoh.id/baseup/"), /HTTPS/);
  assert.equal(update.parseSource("http://localhost:8080/baseup").type, "url");
  // Feed HTTPS yang menunjuk installer lewat HTTP juga ditolak.
  const yml = "version: 9.9.9\nfiles:\n  - url: http://cdn.contoh.id/Baseup.exe\n    sha512: abc\n    size: 1\npath: http://cdn.contoh.id/Baseup.exe\nsha512: abc\n";
  const fetchImpl = async () => ({ ok: true, status: 200, text: async () => yml });
  await assert.rejects(update.checkForUpdate("https://cdn.contoh.id/baseup", "1.0.0", { fetchImpl }), /HTTPS/);
});

test("izin folder data: hanya SYSTEM, Administrators, dan satu user", () => {
  const sid = "S-1-5-21-1111111111-2222222222-3333333333-1001";
  const [self, children] = acl.lockdownCommands("C:\\ProgramData\\Baseup", sid);
  assert.ok(self.includes("/inheritance:r"));
  assert.ok(self.includes("*S-1-5-18:(OI)(CI)F") && self.includes("*S-1-5-32-544:(OI)(CI)F"));
  assert.ok(self.includes(`*${sid}:(OI)(CI)M`));
  assert.ok(self.includes("*S-1-5-32-545"), "grup Users dicabut");
  assert.ok(!self.some((a) => /S-1-5-32-545:/.test(a)), "Users tidak diberi hak");
  assert.deepEqual(children.slice(1), ["/reset", "/T", "/C", "/Q"]);
  assert.throws(() => acl.lockdownCommands("C:\\x", "S-1-5-32-545"), /SID/);
  assert.throws(() => acl.lockdownCommands("C:\\x", "'; calc"), /SID/);
});
