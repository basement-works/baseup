"use strict";
// ZIP (biasa & AES-256), verifikasi file backup, dan interop dengan tar Windows.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const { isolate, core, writeZip } = require("./helpers");

const dir = isolate("zip");
const { verifyFile } = core("verify");
const PASSWORD = "Pa$$w0rd rahasia";

const src = path.join(dir, "src");
fs.mkdirSync(src);
const FILES = {
  "a.txt": Buffer.from("halo dunia ".repeat(5000)),
  "kosong.txt": Buffer.alloc(0),
  "acak.bin": crypto.randomBytes(3 * 1024 * 1024 + 7),
  "db.sql": Buffer.from("CREATE TABLE t(x);\n-- Dump selesai: x\n"),
};
for (const [n, b] of Object.entries(FILES)) fs.writeFileSync(path.join(src, n), b);
const entries = [...Object.keys(FILES).map((n) => ({ name: `isi/${n}`, file: path.join(src, n) })), { name: "isi/folder-kosong", dir: true }];

test("ZIP biasa: utuh lolos, isi diubah dan terpotong terdeteksi", async () => {
  const zf = await writeZip(path.join(dir, "plain.zip"), entries);
  const ok = await verifyFile(zf);
  assert.equal(ok.ok, true, ok.error);
  assert.equal(ok.entries, 5);

  const buf = fs.readFileSync(zf);
  const bad = Buffer.from(buf);
  bad[2000] ^= 0xff;
  fs.writeFileSync(path.join(dir, "bad.zip"), bad);
  assert.equal((await verifyFile(path.join(dir, "bad.zip"))).ok, false);

  fs.writeFileSync(path.join(dir, "cut.zip"), buf.subarray(0, buf.length - 30));
  assert.match((await verifyFile(path.join(dir, "cut.zip"))).error, /penutup arsip/);
});

test("dump SQL: harus diakhiri penanda selesai (.sql dan .sql.gz)", async () => {
  const f = (n, data) => {
    fs.writeFileSync(path.join(dir, n), data);
    return path.join(dir, n);
  };
  assert.equal((await verifyFile(f("ok.sql", "CREATE TABLE a(x);\n-- Dump selesai: 2026\n"))).ok, true);
  assert.match((await verifyFile(f("half.sql", "CREATE TABLE a(x);\nINSERT INTO"))).error, /tidak lengkap/);
  assert.equal((await verifyFile(f("ok.sql.gz", zlib.gzipSync("x\n-- PostgreSQL database dump complete\n")))).ok, true);
  const gz = zlib.gzipSync("x".repeat(5000) + "\n-- Dump selesai: x\n");
  assert.equal((await verifyFile(f("cut.sql.gz", gz.subarray(0, gz.length - 12)))).ok, false);
});

test("ZIP AES-256: password benar/salah/kosong, isi tersembunyi, perubahan terdeteksi", async () => {
  const zf = await writeZip(path.join(dir, "rahasia.zip"), entries, { password: PASSWORD });
  const ok = await verifyFile(zf, null, { password: PASSWORD });
  assert.equal(ok.ok, true, ok.error);
  assert.equal(ok.encrypted, true);
  assert.match((await verifyFile(zf, null, { password: "salah" })).error, /password salah/);
  assert.match((await verifyFile(zf)).error, /password diperlukan/);

  const raw = fs.readFileSync(zf);
  assert.ok(!raw.includes(Buffer.from("halo dunia")), "isi tidak boleh terbaca polos");

  const bad = Buffer.from(raw);
  bad[2000] ^= 1;
  fs.writeFileSync(path.join(dir, "ubah.zip"), bad);
  assert.match((await verifyFile(path.join(dir, "ubah.zip"), null, { password: PASSWORD })).error, /autentikasi|rusak/);
});

const TAR = "C:\\Windows\\System32\\tar.exe";
test("ZIP AES-256 bisa dibuka implementasi lain (tar/libarchive Windows)", { skip: !fs.existsSync(TAR) && "tar.exe tidak ada" }, async () => {
  const zf = await writeZip(path.join(dir, "interop.zip"), entries, { password: PASSWORD });
  const out = path.join(dir, "tarx");
  fs.mkdirSync(out);
  execFileSync(TAR, ["-xf", zf, "-C", out, "--passphrase", PASSWORD]);
  for (const [n, b] of Object.entries(FILES)) assert.ok(fs.readFileSync(path.join(out, "isi", n)).equals(b), n);
});
