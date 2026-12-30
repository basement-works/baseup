"use strict";
// Restore satu klik: mengembalikan file backup ke database atau folder.
//   Database: .sql, .sql.gz, .sql.zip (termasuk terenkripsi AES-256)
//     mode "new"       -> ke database / file SQLite baru (paling aman)
//     mode "overwrite" -> menimpa database asli; backup pengaman dibuat lebih dulu
//   Folder  : arsip .zip diekstrak ke folder baru atau ke lokasi asli
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { spawn } = require("child_process");
const { pipeline } = require("stream/promises");
const { Transform, Writable, PassThrough } = require("stream");
const store = require("./store");
const { openZip } = require("./unzip");
const { DumpWriter } = require("./writer");
const { stamp, safeName } = require("./util");
const { findTool } = require("./tools");
const { pgSslEnv } = require("./tls");

const SAFETY_DIR = () => path.join(store.DATA_DIR, "restore-safety");
const { quoteIdent: qi } = require("./drivers/mysql");
const qpg = (n) => '"' + String(n).replace(/"/g, '""') + '"';

// ====================================================================
// Pemecah pernyataan SQL streaming
// ====================================================================
// Paham kutipan ('..', "..", `..`), komentar (--, #, /* */), perintah DELIMITER
// (MySQL), dan badan CREATE TRIGGER ... END (SQLite).
class SqlSplitter {
  constructor({ sqlite = false } = {}) {
    this.sqlite = sqlite;
    this.buf = "";
    this.start = 0;
    this.pos = 0;
    this.delim = ";";
    this.quote = null;
    this.comment = null; // "line" | "block"
    this.content = false; // pernyataan saat ini sudah berisi sesuatu selain spasi & komentar
  }

  // -> [{ sql, compound }] pernyataan yang sudah lengkap
  push(text) {
    this.buf += text;
    const out = [];
    const b = this.buf;
    let i = this.pos;
    while (i < b.length) {
      const c = b[i];
      if (this.comment === "line") {
        if (c === "\n") this.comment = null;
        i++;
        continue;
      }
      if (this.comment === "block") {
        if (c === "*" && b[i + 1] === "/") {
          this.comment = null;
          i += 2;
        } else if (c === "*" && i + 1 >= b.length) break;
        else i++;
        continue;
      }
      if (this.quote) {
        if (c === "\\" && !this.sqlite && this.quote !== "`") {
          if (i + 1 >= b.length) break;
          i += 2;
          continue;
        }
        if (c === this.quote) this.quote = null;
        i++;
        continue;
      }
      // DELIMITER hanya dikenali di awal pernyataan (MySQL); komentar boleh mendahuluinya,
      // seperti "-- Trigger" di dump Baseup sendiri
      if (!this.sqlite && (c === "D" || c === "d") && !this.content) {
        if (i + 10 > b.length) break;
        if (/^DELIMITER\s/i.test(b.slice(i, i + 10))) {
          const nl = b.indexOf("\n", i);
          if (nl < 0) break;
          this.delim = b.slice(i + 10, nl).trim() || ";";
          this.start = i = nl + 1;
          continue;
        }
      }
      if (c === "'" || c === '"' || c === "`") {
        this.quote = c;
        this.content = true;
        i++;
        continue;
      }
      // "-" atau "/" di ujung potongan: tunggu data berikutnya untuk tahu apakah awal komentar
      if ((c === "-" || c === "/") && i + 1 >= b.length) break;
      if (c === "-" && b[i + 1] === "-") {
        if (i + 2 >= b.length) break;
        if (this.sqlite || /\s/.test(b[i + 2])) {
          this.comment = "line";
          i += 2;
          continue;
        }
      }
      if (c === "#" && !this.sqlite) {
        this.comment = "line";
        i++;
        continue;
      }
      if (c === "/" && b[i + 1] === "*") {
        if (i + 2 >= b.length) break;
        this.comment = "block";
        if (b[i + 2] === "!") this.content = true; // /*! ... */ dijalankan oleh MySQL
        i += 2;
        continue;
      }
      if (c === this.delim[0]) {
        if (i + this.delim.length > b.length) break;
        if (b.startsWith(this.delim, i)) {
          const sql = b.slice(this.start, i);
          // SQLite: titik koma di dalam badan trigger bukan akhir pernyataan
          if (this.sqlite && /^\s*CREATE\s+(TEMP\s+|TEMPORARY\s+)?TRIGGER\b/i.test(stripLead(sql)) && !/\bEND\s*$/i.test(sql)) {
            i++;
            continue;
          }
          if (!isEmptySql(sql)) out.push({ sql: sql.trim(), compound: this.delim !== ";" });
          i += this.delim.length;
          this.start = i;
          this.content = false;
          continue;
        }
      }
      if (c > " ") this.content = true;
      i++;
    }
    // buang bagian yang sudah diproses agar buffer tidak membengkak
    this.buf = b.slice(this.start);
    this.pos = i - this.start;
    this.start = 0;
    return out;
  }

  end() {
    const rest = this.buf.trim();
    this.buf = "";
    return rest && !isEmptySql(rest) ? [{ sql: rest, compound: false }] : [];
  }
}

// Membuang komentar dan baris kosong sebelum pernyataan. Baris kosongnya wajib ikut: tanpa itu
// "USE `asal`" di file mysqldump lolos dan restore berjalan di database asal.
const stripLead = (sql) => sql.replace(/^(\s*(--[^\n]*(\n|$)|#[^\n]*(\n|$)|\/\*(?!!)[\s\S]*?\*\/))*\s*/, "");
const isEmptySql = (sql) =>
  !sql
    .replace(/--[^\n]*/g, "")
    .replace(/#[^\n]*/g, "")
    .replace(/\/\*(?!!)[\s\S]*?\*\//g, "")
    .trim();

// ====================================================================
// Sumber SQL: membuka .sql / .sql.gz / .zip (AES) sebagai aliran teks
// ====================================================================
async function sqlSource(file, { password, signal, onRead }) {
  const total = (await fs.promises.stat(file)).size;
  let read = 0;
  const counter = () =>
    new Transform({
      transform(chunk, _e, cb) {
        read += chunk.length;
        if (onRead) onRead(read, total);
        cb(null, chunk);
      },
    });
  const lower = file.toLowerCase();
  if (lower.endsWith(".zip")) {
    const z = await openZip(file);
    const entry = z.entries.find((e) => !e.dir && /\.sql$/i.test(e.name));
    if (!entry) {
      await z.close();
      throw new Error("Arsip tidak berisi file .sql.");
    }
    let steps;
    try {
      steps = await z.stream(entry, { password });
    } catch (e) {
      await z.close();
      if (e.code === "BAD_PASSWORD") throw new Error("Password arsip salah.");
      if (e.code === "NEED_PASSWORD") throw new Error("Arsip terenkripsi. Masukkan password-nya.");
      throw e;
    }
    // hitung progres dari ukuran isi yang sudah didekompresi
    let done = 0;
    const prog = new Transform({
      transform(chunk, _e, cb) {
        done += chunk.length;
        if (onRead) onRead(done, entry.usize);
        cb(null, chunk);
      },
    });
    return { steps: [...steps, prog], close: () => z.close() };
  }
  const steps = [fs.createReadStream(file), counter()];
  if (lower.endsWith(".gz")) steps.push(zlib.createGunzip());
  return { steps, close: async () => {} };
}

// Menjalankan pernyataan secara berurutan dalam kelompok; exec(batch) dipanggil per kelompok.
function statementSink(splitter, execBatch, { signal, onStatements, maxBytes = 1 << 20, maxCount = 500 }) {
  let batch = [];
  let size = 0;
  let count = 0;
  const flush = async () => {
    if (!batch.length) return;
    const b = batch;
    batch = [];
    size = 0;
    await execBatch(b);
    count += b.length;
    if (onStatements) onStatements(count);
  };
  const take = async (list) => {
    for (const st of list) {
      if (signal && signal.aborted) throw new Error("Dibatalkan");
      if (st.compound) {
        await flush();
        batch.push(st);
        await flush();
        continue;
      }
      batch.push(st);
      size += st.sql.length;
      if (size >= maxBytes || batch.length >= maxCount) await flush();
    }
  };
  const decoder = new TextDecoder("utf-8");
  return new Writable({
    write(chunk, _e, cb) {
      take(splitter.push(decoder.decode(chunk, { stream: true })))
        .then(() => cb())
        .catch(cb);
    },
    final(cb) {
      take(splitter.push(decoder.decode()))
        .then(() => take(splitter.end()))
        .then(flush)
        .then(() => cb())
        .catch(cb);
    },
  });
}

// Dump berisi beberapa database sekaligus (mysqldump --all-databases, pg_dumpall) ditolak:
// isinya akan tercampur menjadi satu database.
function singleDatabase() {
  let first = null;
  return (name) => {
    const n = name.trim().replace(/^[`"]|[`"]$/g, "");
    if (first !== null && n !== first) throw new Error(`File ini berisi beberapa database ("${first}", "${n}"). Baseup hanya bisa memulihkan file berisi satu database.`);
    first = n;
  };
}

// Mengenali jenis database dari awal isi dump; null bila tidak bisa dipastikan.
function dialectOf(head) {
  if (/-- PostgreSQL database( cluster)? dump|^\\connect |^SELECT pg_catalog\./m.test(head)) return "postgres";
  if (/SQL Dump \(SQLite|^PRAGMA foreign_keys/m.test(head)) return "sqlite";
  if (/Baseup SQL Dump|BaseUp SQL Dump|MySQL dump|MariaDB dump|phpMyAdmin SQL Dump|HeidiSQL|\/\*!\d{5}|ENGINE=\w+/i.test(head)) return "mysql";
  return null;
}

// Membaca awal isi dump saja. Sekaligus memastikan password arsip benar SEBELUM ada
// database yang disentuh.
async function readSqlHead(file, { password } = {}) {
  const src = await sqlSource(file, { password });
  const chunks = [];
  let size = 0;
  const done = new Error("cukup");
  const sink = new Writable({
    write(chunk, _e, cb) {
      chunks.push(chunk);
      size += chunk.length;
      cb(size >= 65536 ? done : null);
    },
  });
  try {
    await pipeline(...src.steps, sink);
  } catch (e) {
    if (e !== done) throw new Error(`File backup tidak bisa dibaca: ${e.message}`);
  } finally {
    await src.close();
  }
  return Buffer.concat(chunks).toString("utf8");
}

const sqlError = (e, sql) => {
  const snippet = String(sql || "").replace(/\s+/g, " ").slice(0, 160);
  return new Error(`${e.message}${snippet ? ` — pada: ${snippet}${sql.length > 160 ? "…" : ""}` : ""}`);
};

// ====================================================================
// Backup pengaman sebelum menimpa
// ====================================================================
async function safetyBackup(driver, conn, db, settings, progress) {
  fs.mkdirSync(SAFETY_DIR(), { recursive: true });
  const file = path.join(SAFETY_DIR(), `${safeName(String(db).replace(/\.(sqlite3?|db3?|s3db)$/i, ""))}_sebelum-restore_${stamp()}.sql`);
  const w = new DumpWriter(file);
  try {
    await driver.dump(conn, db, w, { createDatabase: false, dropTable: true, stripDefiner: false, engine: "builtin" }, () => {}, null, settings || {});
    await w.close();
  } catch (e) {
    w.destroy();
    await fs.promises.unlink(file).catch(() => {});
    throw new Error(`Backup pengaman gagal dibuat, restore dibatalkan: ${e.message}`);
  }
  // dicatat pemanggil: bila restore gagal di tengah, pengguna tahu di mana isi lamanya
  progress({ safety: file });
  return file;
}

// ====================================================================
// MySQL / MariaDB
// ====================================================================
// Dump Baseup sampai 1.8.3 menulis view lengkap dengan nama database asal. Dibuang, agar
// view dibuat di database tujuan dan database asal tidak tersentuh.
const localView = (sql, origin) =>
  /^CREATE\s[^(]*?\bVIEW\s/i.test(stripLead(sql)) ? sql.replaceAll(`${qi(origin)}.`, "") : sql;

async function restoreMysql({ conn, file, mode, dbName, password, signal, progress, settings }) {
  const mysql = require("./drivers/mysql");
  const c = await mysql.connect(conn);
  let safety = null;
  try {
    await c.query("SET SESSION sql_mode = 'NO_AUTO_VALUE_ON_ZERO'");
    const [rows] = await c.query("SELECT COUNT(*) AS n, (SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?) AS e FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?", [dbName, dbName]);
    const exists = Number(rows[0].e) > 0;
    const tables = Number(rows[0].n);
    if (mode === "new" && tables > 0) throw new Error(`Database "${dbName}" sudah ada dan berisi ${tables} tabel. Pilih nama lain, atau pilih mode timpa.`);
    if (mode === "overwrite" && exists) {
      progress({ phase: "safety" });
      safety = await safetyBackup(mysql, conn, dbName, settings, progress);
      await c.query(`DROP DATABASE ${qi(dbName)}`);
    }
    await c.query(`CREATE DATABASE IF NOT EXISTS ${qi(dbName)} /*!40100 DEFAULT CHARACTER SET utf8mb4 */`);
    await c.query(`USE ${qi(dbName)}`);
    await c.end();
  } catch (e) {
    await c.end().catch(() => {});
    throw e;
  }

  // koneksi kedua untuk eksekusi massal (multi statement)
  const x = await mysql.connect(conn, dbName, { multipleStatements: true });
  const src = await sqlSource(file, { password, signal, onRead: (read, total) => progress({ phase: "restore", read, total }) });
  try {
    await x.query("SET FOREIGN_KEY_CHECKS=0, UNIQUE_CHECKS=0");
    const single = singleDatabase();
    let origin = null; // nama database asal di dalam dump
    const exec = async (batch) => {
      const list = [];
      for (const st of batch) {
        const s = st.sql;
        if (origin === null) origin = (/^-- Database +: (.+)$/m.exec(s) || [])[1]?.trim() || "";
        const use = /^USE\s+(\S.*)$/i.exec(stripLead(s));
        if (use) {
          single(use[1]); // database tujuan dipilih pengguna
          origin = use[1].trim().replace(/^`|`$/g, "").replace(/``/g, "`");
          continue;
        }
        const m = /^CREATE\s+DATABASE\s+(?:IF\s+NOT\s+EXISTS\s+|\/\*!\d+\s+IF\s+NOT\s+EXISTS\s*\*\/\s*)?(?:`(?:``|[^`])+`|\S+)\s*([\s\S]*)$/i.exec(stripLead(s));
        if (m) {
          // pertahankan charset/collation asli, tapi untuk database tujuan
          if (m[1].trim()) list.push({ sql: `ALTER DATABASE ${qi(dbName)} ${m[1]}`, compound: false });
          continue;
        }
        list.push(origin ? { ...st, sql: localView(s, origin) } : st);
      }
      if (!list.length) return;
      if (list.length === 1 || list.some((s) => s.compound)) {
        for (const st of list) {
          try {
            await x.query(st.sql);
          } catch (e) {
            throw sqlError(e, st.sql);
          }
        }
        return;
      }
      try {
        await x.query(list.map((s) => s.sql).join(";\n"));
      } catch (e) {
        // ulangi satu per satu untuk menemukan pernyataan yang gagal
        throw sqlError(e, e.sql && e.sql.length < 400 ? e.sql : list[0].sql);
      }
    };
    let statements = 0;
    await pipeline(...src.steps, statementSink(new SqlSplitter(), exec, { signal, onStatements: (n) => progress({ statements: (statements = n) }) }), signal ? { signal } : {});
    await x.query("SET FOREIGN_KEY_CHECKS=1, UNIQUE_CHECKS=1").catch(() => {});
    const [[t]] = await x.query("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?", [dbName]);
    return { database: dbName, tables: Number(t.n), statements, safety };
  } finally {
    await src.close();
    await x.end().catch(() => {});
  }
}

// ====================================================================
// SQLite
// ====================================================================
async function restoreSqlite({ conn, db, file, mode, sqlitePath, password, signal, progress }) {
  const { DatabaseSync } = require("node:sqlite");
  const sqliteDrv = require("./drivers/sqlite");
  const original = sqliteDrv.filePathOf(conn, db);
  const dest = mode === "overwrite" ? original : path.resolve(sqlitePath || "");
  if (!dest) throw new Error("Tentukan lokasi file SQLite tujuan.");
  if (mode === "new" && fs.existsSync(dest)) throw new Error(`File "${dest}" sudah ada. Pilih nama file lain.`);
  let safety = null;
  if (mode === "overwrite" && fs.existsSync(dest)) {
    progress({ phase: "safety" });
    safety = await safetyBackup(sqliteDrv, conn, db, {}, progress);
  }
  // buka sumber dulu: password salah gagal sebelum ada file yang dibuat
  const src = await sqlSource(file, { password, signal, onRead: (read, total) => progress({ phase: "restore", read, total }) });
  const tmp = `${dest}.baseup-restore`;
  await fs.promises.unlink(tmp).catch(() => {});
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  const target = new DatabaseSync(tmp);
  let statements = 0;
  try {
    const exec = async (batch) => {
      try {
        target.exec(batch.map((s) => s.sql).join(";\n") + ";");
      } catch (e) {
        throw sqlError(e, batch.length === 1 ? batch[0].sql : "");
      }
    };
    await pipeline(...src.steps, statementSink(new SqlSplitter({ sqlite: true }), exec, { signal, onStatements: (n) => progress({ statements: (statements = n) }) }), signal ? { signal } : {});
    if (target.isTransaction) target.exec("COMMIT");
    const tables = target.prepare("SELECT COUNT(*) AS n FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").get().n;
    target.close();
    // ganti file tujuan; WAL/SHM lama dibuang agar tidak diterapkan ke isi baru
    if (mode === "overwrite") {
      for (const f of [dest, `${dest}-wal`, `${dest}-shm`, `${dest}-journal`]) {
        try {
          await fs.promises.unlink(f);
        } catch (e) {
          if (e.code === "EBUSY" || e.code === "EPERM") throw new Error(`File "${f}" sedang dipakai aplikasi lain. Tutup aplikasinya lalu coba lagi.`);
        }
      }
    }
    await fs.promises.rename(tmp, dest);
    return { file: dest, tables: Number(tables), statements, safety };
  } catch (e) {
    try {
      target.close();
    } catch {}
    await fs.promises.unlink(tmp).catch(() => {});
    throw e;
  } finally {
    await src.close();
  }
}


// Baris yang membuat/berpindah database diabaikan: database tujuan dipilih pengguna.
// Memakai dekoder streaming agar karakter UTF-8 multi-byte yang terbelah di batas
// potongan data tidak berubah menjadi U+FFFD.
function pgDumpFilter() {
  const single = singleDatabase();
  let rest = "";
  const decoder = new TextDecoder("utf-8");
  return new Transform({
    transform(chunk, _e, cb) {
      const lines = (rest + decoder.decode(chunk, { stream: true })).split("\n");
      rest = lines.pop();
      try {
        for (const l of lines) if (l.startsWith("\\connect ")) single(l.slice(9));
      } catch (e) {
        return cb(e);
      }
      cb(null, lines.filter((l) => !/^(DROP DATABASE|CREATE DATABASE|ALTER DATABASE \S+ OWNER|\\connect)\b/i.test(l)).join("\n") + "\n");
    },
    flush(cb) {
      cb(null, rest + decoder.decode());
    },
  });
}

// ====================================================================
// PostgreSQL (memakai psql dari PostgreSQL client tools)
// ====================================================================
async function restorePostgres({ conn, file, mode, dbName, password, signal, progress, settings }) {
  const pgDrv = require("./drivers/postgres");
  const dumpExe = findTool("pg_dump", settings.pgDumpPath);
  const exe = findTool("psql", dumpExe ? path.join(path.dirname(dumpExe), "psql.exe") : "");
  if (!exe) throw new Error("psql tidak ditemukan. Install PostgreSQL client tools (psql) untuk restore PostgreSQL.");
  const admin = pgDrv.client(conn);
  await admin.connect();
  let safety = null;
  try {
    const r = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    const exists = r.rowCount > 0;
    if (mode === "new" && exists) throw new Error(`Database "${dbName}" sudah ada. Pilih nama lain, atau pilih mode timpa.`);
    if (mode === "overwrite" && exists) {
      progress({ phase: "safety" });
      safety = await safetyBackup(pgDrv, conn, dbName, settings, progress);
      await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", [dbName]);
      await admin.query(`DROP DATABASE ${qpg(dbName)}`);
    }
    await admin.query(`CREATE DATABASE ${qpg(dbName)}`);
  } finally {
    await admin.end().catch(() => {});
  }
  const src = await sqlSource(file, { password, signal, onRead: (read, total) => progress({ phase: "restore", read, total }) });
  try {
    const filter = pgDumpFilter();
    const child = spawn(exe, ["-X", "-q", "-v", "ON_ERROR_STOP=1", `--host=${conn.host || "127.0.0.1"}`, `--port=${Number(conn.port) || 5432}`, `--username=${conn.user}`, `--dbname=${dbName}`, "-f", "-"], {
      env: { ...process.env, PGPASSWORD: conn.password || "", ...pgSslEnv(conn) },
      windowsHide: true,
    });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-4000)));
    const done = new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(stderr.trim() || `psql keluar dengan kode ${code}`))));
    });
    const sink = new PassThrough();
    sink.pipe(child.stdin);
    child.stdin.on("error", () => {});
    try {
      await pipeline(...src.steps, filter, sink, signal ? { signal } : {});
    } catch (e) {
      child.kill();
      throw e;
    }
    await done;
    return { database: dbName, safety };
  } finally {
    await src.close();
  }
}

// ====================================================================
// Folder: ekstrak arsip ZIP
// ====================================================================
// destFor(entryName) -> path absolut tujuan, atau null untuk dilewati
async function restoreFolder({ file, password, signal, progress, destFor }) {
  const z = await openZip(file);
  let files = 0;
  let bytes = 0;
  const total = z.entries.reduce((a, e) => a + e.usize, 0);
  try {
    for (const e of z.entries) {
      if (signal && signal.aborted) throw new Error("Dibatalkan");
      const out = destFor(e.name);
      if (!out) continue;
      if (e.dir) {
        await fs.promises.mkdir(out, { recursive: true });
        continue;
      }
      await fs.promises.mkdir(path.dirname(out), { recursive: true });
      let steps;
      try {
        steps = await z.stream(e, { password });
      } catch (err) {
        if (err.code === "BAD_PASSWORD") throw new Error("Password arsip salah.");
        if (err.code === "NEED_PASSWORD") throw new Error("Arsip terenkripsi. Masukkan password-nya.");
        throw err;
      }
      const tmp = `${out}.baseup-restore`;
      const count = new Transform({
        transform(chunk, _e, cb) {
          bytes += chunk.length;
          progress({ phase: "restore", read: bytes, total, current: e.name });
          cb(null, chunk);
        },
      });
      try {
        await pipeline(...steps, count, fs.createWriteStream(tmp), signal ? { signal } : {});
        await fs.promises.rm(out, { force: true });
        await fs.promises.rename(tmp, out);
      } catch (err) {
        await fs.promises.unlink(tmp).catch(() => {});
        if (err.code === "EBUSY" || err.code === "EPERM") throw new Error(`"${out}" sedang dipakai program lain.`);
        throw err;
      }
      if (e.mtime) await fs.promises.utimes(out, new Date(), new Date(e.mtime)).catch(() => {});
      files++;
    }
    return { files, bytes };
  } finally {
    await z.close();
  }
}

// Jalur aman di dalam base (mencegah "zip slip": ../ atau path absolut di arsip).
function safeJoin(base, rel) {
  const root = path.resolve(base);
  const out = path.resolve(root, rel.replace(/\\/g, "/"));
  if (out !== root && !out.startsWith(root + path.sep)) throw new Error(`Entri arsip tidak aman ditolak: ${rel}`);
  return out;
}

module.exports = { SqlSplitter, dialectOf, readSqlHead, pgDumpFilter, restoreMysql, restoreSqlite, restorePostgres, restoreFolder, safeJoin, SAFETY_DIR };
