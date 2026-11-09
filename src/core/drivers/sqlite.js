"use strict";
// Driver SQLite (database berbasis file) memakai modul bawaan node:sqlite.
// "Koneksi" SQLite adalah sebuah file .db atau sebuah folder berisi beberapa
// file SQLite (tiap file = satu database). Output setara `sqlite3 .dump`.
const fs = require("fs");
const path = require("path");

const HEADER = Buffer.from("SQLite format 3\0", "latin1");
const BATCH_ROWS = 200;

function sqlite() {
  try {
    return require("node:sqlite");
  } catch {
    throw new Error("Modul SQLite tidak tersedia di runtime ini (butuh Node 22.13+ / Electron 35+).");
  }
}

function isSqliteFile(file) {
  let fd;
  try {
    fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(16);
    fs.readSync(fd, buf, 0, 16, 0);
    return buf.equals(HEADER);
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function target(c) {
  const p = String(c.path || "").trim();
  if (!p) throw new Error("Lokasi file/folder SQLite belum diisi.");
  let st;
  try {
    st = fs.statSync(p);
  } catch {
    throw new Error(`File/folder tidak ditemukan: ${p}`);
  }
  return { p, isDir: st.isDirectory() };
}

function resolveFile(c, db) {
  const t = target(c);
  return t.isDir ? path.join(t.p, db) : t.p;
}

// Seperti resolveFile, tapi tidak melempar error bila path belum ada
// (dipakai untuk menampilkan / memilih file tujuan restore).
function filePathOf(c, db) {
  try {
    return resolveFile(c, db);
  } catch {
    return c.path;
  }
}

async function listDatabases(c) {
  const t = target(c);
  const files = t.isDir
    ? fs.readdirSync(t.p).map((n) => path.join(t.p, n)).filter((f) => {
        try {
          return fs.statSync(f).isFile() && isSqliteFile(f);
        } catch {
          return false;
        }
      })
    : [t.p];
  if (!t.isDir && !isSqliteFile(t.p)) throw new Error("File ini bukan database SQLite.");
  return files.map((f) => ({ name: path.basename(f), size: fs.statSync(f).size, tables: null, system: false }));
}

async function testConnection(c) {
  const dbs = await listDatabases(c);
  const { DatabaseSync } = sqlite();
  const mem = new DatabaseSync(":memory:");
  const v = mem.prepare("SELECT sqlite_version() AS v").get().v;
  mem.close();
  return { version: `SQLite ${v} · ${dbs.length} file database` };
}

const qi = (s) => '"' + String(s).replace(/"/g, '""') + '"';

function literal(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "number") {
    if (Number.isNaN(v)) return "NULL";
    if (!Number.isFinite(v)) return v > 0 ? "9e999" : "-9e999";
    // nilai REAL yang bulat tetap ditulis sebagai real
    return Number.isInteger(v) ? v.toFixed(1) : String(v);
  }
  if (v instanceof Uint8Array) return "X'" + Buffer.from(v).toString("hex") + "'";
  return "'" + String(v).replace(/'/g, "''") + "'";
}

async function dump(c, db, writer, opt, onProgress, signal) {
  const file = resolveFile(c, db);
  const { DatabaseSync } = sqlite();
  const conn = new DatabaseSync(file, { readOnly: true, timeout: 15000 });
  const w = (s) => writer.write(s);
  const check = () => {
    if (signal && signal.aborted) throw new Error("Dibatalkan");
  };
  try {
    conn.exec("BEGIN"); // snapshot baca yang konsisten (termasuk isi WAL)
    const schema = conn.prepare("SELECT type, name, tbl_name, sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid").all();
    const tables = schema.filter((r) => r.type === "table" && r.name !== "sqlite_sequence" && !r.name.startsWith("sqlite_stat"));
    const virtuals = tables.filter((t) => /^CREATE\s+VIRTUAL\s+TABLE/i.test(t.sql)).map((t) => t.name);
    // tabel bayangan milik virtual table (mis. FTS) dibuat ulang otomatis
    const isShadow = (n) => virtuals.some((v) => n.startsWith(v + "_"));
    const real = tables.filter((t) => !isShadow(t.name));
    const v = conn.prepare("SELECT sqlite_version() AS v").get().v;

    await w(
      `-- Baseup SQL Dump (SQLite ${v})\n-- File     : ${file}\n-- Dibuat   : ${new Date().toISOString()}\n\n` +
        "PRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\n\n",
    );

    let index = 0;
    for (const t of real) {
      check();
      index++;
      onProgress({ table: t.name, tableIndex: index, tableCount: real.length, rows: 0, estRows: 0 });
      if (opt.dropTable) await w(`DROP TABLE IF EXISTS ${qi(t.name)};\n`);
      await w(`${t.sql};\n`);

      const cols = conn
        .prepare(`PRAGMA table_xinfo(${qi(t.name)})`)
        .all()
        .filter((col) => !(col.hidden === 2 || col.hidden === 3 || col.hidden === 1));
      if (!cols.length) continue;
      const colList = cols.map((col) => qi(col.name)).join(",");
      const stmt = conn.prepare(`SELECT ${colList} FROM ${qi(t.name)}`);
      stmt.setReadBigInts(true);
      stmt.setReturnArrays(true);
      const head = `INSERT INTO ${qi(t.name)}(${colList}) VALUES\n`;
      let batch = [];
      let rows = 0;
      for (const row of stmt.iterate()) {
        batch.push("(" + row.map(literal).join(",") + ")");
        rows++;
        if (batch.length >= BATCH_ROWS) {
          await w(head + batch.join(",\n") + ";\n");
          batch = [];
          if (rows % 5000 === 0) {
            check();
            onProgress({ table: t.name, tableIndex: index, tableCount: real.length, rows, estRows: 0 });
          }
        }
      }
      if (batch.length) await w(head + batch.join(",\n") + ";\n");
      await w("\n");
    }

    if (schema.some((r) => r.name === "sqlite_sequence")) {
      const seqStmt = conn.prepare("SELECT name, seq FROM sqlite_sequence");
      seqStmt.setReadBigInts(true);
      const seq = seqStmt.all();
      await w("DELETE FROM sqlite_sequence;\n");
      for (const s of seq) await w(`INSERT INTO sqlite_sequence(name,seq) VALUES(${literal(s.name)},${literal(s.seq)});\n`);
      await w("\n");
    }

    for (const r of schema.filter((x) => ["index", "trigger", "view"].includes(x.type) && !isShadow(x.tbl_name))) {
      if (opt.dropTable && r.type !== "index") await w(`DROP ${r.type.toUpperCase()} IF EXISTS ${qi(r.name)};\n`);
      await w(`${r.sql};\n`);
    }
    await w(`\nCOMMIT;\n-- Dump selesai: ${new Date().toISOString()}\n`);
    conn.exec("COMMIT");
  } finally {
    try {
      conn.close();
    } catch {}
  }
}

module.exports = { testConnection, listDatabases, dump, defaultPort: null, isSqliteFile, filePathOf };
