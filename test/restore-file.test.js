"use strict";
// Restore dari file pilihan pengguna, tanpa riwayat (mis. di PC baru).
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { isolate, core, writeZip } = require("./helpers");

const dir = isolate("restore-file");
const store = core("store");
const { inspectBackup, runRestore } = core("restore-task");
const { dialectOf, pgDumpFilter } = core("restore");
const { DatabaseSync } = require("node:sqlite");

const PW = "kunci-arsip-1";
const DUMP = `-- Baseup SQL Dump (SQLite 3)\nPRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\nCREATE TABLE kopi(nama TEXT);\nINSERT INTO kopi VALUES('Toraja');\nCOMMIT;\n-- Dump selesai: x\n`;
const at = (...p) => path.join(dir, ...p);
const src = (p) => ({ targetId: null, path: p });
const read = (f) => {
  const d = new DatabaseSync(f, { readOnly: true });
  const r = d.prepare("SELECT nama FROM kopi").all().map((x) => x.nama);
  d.close();
  return r;
};
const NAME = "kasir_2026-12-30_02-00-00";

test("mengenali isi file dari nama dan isinya", async () => {
  const cfg = store.loadConfig();
  fs.writeFileSync(at(`${NAME}.sql`), DUMP);
  fs.writeFileSync(at(`${NAME}.sql.gz`), zlib.gzipSync(DUMP));
  await writeZip(at(`${NAME}.sql.zip`), [{ name: `${NAME}.sql`, file: at(`${NAME}.sql`) }], { password: PW });
  await writeZip(at("web.zip"), [{ name: "htdocs/dump.sql", file: at(`${NAME}.sql`) }]);
  await writeZip(at("ganti-nama.zip"), [{ name: "dump.sql", file: at(`${NAME}.sql`) }]);
  const brief = async (f) => {
    const { info: i } = await inspectBackup(cfg, src(at(f)));
    return [i.kind, i.db, i.connectionType, i.encrypted];
  };
  assert.deepEqual(await brief(`${NAME}.sql`), ["database", "kasir", "sqlite", false]);
  assert.deepEqual(await brief(`${NAME}.sql.gz`), ["database", "kasir", "sqlite", false]);
  assert.deepEqual(await brief(`${NAME}.sql.zip`), ["database", "kasir", null, true], "terkunci: jenis belum diketahui");
  assert.deepEqual(await brief("web.zip"), ["files", null, null, false], "dump di dalam folder tetap arsip folder");
  assert.deepEqual(await brief("ganti-nama.zip"), ["database", "ganti-nama", "sqlite", false]);
  await assert.rejects(inspectBackup(cfg, src(at("foto.jpg"))), /bukan file backup/);
});

test("SQLite dari arsip terkunci: password salah ditolak, yang benar memulihkan", async () => {
  const cfg = store.loadConfig();
  const req = { source: src(at(`${NAME}.sql.zip`)), mode: "new", connectionId: "sqlite", sqlitePath: at("baru.db") };
  await assert.rejects(runRestore(cfg, { ...req, password: "salah" }), /Password arsip salah/);
  await assert.rejects(runRestore(cfg, req), /Masukkan password/);
  assert.ok(!fs.existsSync(at("baru.db")));
  await runRestore(cfg, { ...req, password: PW });
  assert.deepEqual(read(at("baru.db")), ["Toraja"]);
});

test("password jadwal yang tersimpan dipakai otomatis", async () => {
  const cfg = store.loadConfig();
  cfg.jobs = [{ id: "j", encryption: { enabled: true, password: store.encrypt("lain-sekali") } }, { id: "k", encryption: { enabled: true, password: store.encrypt(PW) } }];
  const { info } = await inspectBackup(cfg, src(at(`${NAME}.sql.zip`)));
  assert.deepEqual([info.jobPassword, info.connectionType], [true, "sqlite"]);
  await runRestore(cfg, { source: src(at(`${NAME}.sql.zip`)), mode: "new", connectionId: "sqlite", sqlitePath: at("otomatis.db") });
  assert.deepEqual(read(at("otomatis.db")), ["Toraja"]);
});

test("timpa membuat backup pengaman; bila gagal, lokasinya disebutkan", async () => {
  const cfg = store.loadConfig();
  const req = { mode: "overwrite", connectionId: "sqlite", sqlitePath: at("baru.db") };
  const r = await runRestore(cfg, { ...req, source: src(at(`${NAME}.sql`)) });
  assert.ok(fs.existsSync(r.safety));
  fs.writeFileSync(at("rusak.sql"), DUMP.replace("INSERT INTO kopi", "INSERT INTO teh"));
  await assert.rejects(runRestore(cfg, { ...req, source: src(at("rusak.sql")) }), /Isi sebelumnya aman di .*restore-safety/);
  assert.deepEqual(read(at("baru.db")), ["Toraja"]);
});

test("dump yang salah jenis ditolak sebelum menyentuh database", async () => {
  fs.writeFileSync(at("toko.sql"), "-- MySQL dump 10.13\nCREATE TABLE `a` (id int) ENGINE=InnoDB;\n");
  await assert.rejects(
    runRestore(store.loadConfig(), { source: src(at("toko.sql")), mode: "overwrite", connectionId: "sqlite", sqlitePath: at("baru.db") }),
    /berisi database MySQL\/MariaDB, sedangkan tujuannya SQLite/,
  );
  assert.deepEqual(read(at("baru.db")), ["Toraja"]);
});

test("arsip folder diekstrak ke folder baru", async () => {
  const r = await runRestore(store.loadConfig(), { source: src(at("web.zip")), folderMode: "new", destFolder: at("hasil") });
  assert.equal(r.files, 1);
  assert.equal(fs.readFileSync(at("hasil", "htdocs", "dump.sql"), "utf8"), DUMP);
});

test("jenis dump dikenali; pg_dumpall ditolak", async () => {
  assert.equal(dialectOf("--\n-- PostgreSQL database dump\n--"), "postgres");
  assert.equal(dialectOf("-- phpMyAdmin SQL Dump"), "mysql");
  assert.equal(dialectOf("SELECT 1;"), null);
  const run = (text) =>
    new Promise((resolve, reject) => {
      const f = pgDumpFilter();
      f.on("error", reject).on("end", resolve).resume();
      f.end(text);
    });
  await run("\\connect toko\nSELECT 1;\n");
  await assert.rejects(run("\\connect toko\nSELECT 1;\n\\connect gudang\n"), /beberapa database/);
});

test("file mysqldump: USE dan CREATE DATABASE setelah komentar dan baris kosong tidak dijalankan", async (t) => {
  const mysql = core("drivers/mysql");
  const { restoreMysql } = core("restore");
  const sent = [];
  const fake = {
    query: async (sql) => {
      sent.push(sql);
      return [[{ n: 0, e: 0 }]];
    },
    end: async () => {},
  };
  t.mock.method(mysql, "connect", async () => fake);
  const file = path.join(dir, "mysqldump.sql");
  fs.writeFileSync(file, "-- MySQL dump 10.13\r\n--\r\n-- Current Database: `asal`\r\n--\r\n\r\nCREATE DATABASE /*!32312 IF NOT EXISTS*/ `asal` /*!40100 DEFAULT CHARACTER SET utf8mb4 */;\r\n\r\nUSE `asal`;\r\nCREATE TABLE a (i int);\r\n--\r\n-- Current Database: `asal`\r\n--\r\n\r\nUSE `asal`;\r\n/*!50001 DROP VIEW IF EXISTS `v`*/;\r\n");
  await restoreMysql({ conn: { type: "mysql" }, file, mode: "new", dbName: "baru", progress: () => {}, settings: {} });
  const all = sent.join(";\n");
  assert.ok(!all.includes("`asal` ") && !/USE `asal`/.test(all.replace(/--[^\n]*/g, "")), all);
  assert.match(all, /ALTER DATABASE `baru` \/\*!40100 DEFAULT CHARACTER SET utf8mb4 \*\//);
  assert.match(all, /CREATE TABLE a/);
});
