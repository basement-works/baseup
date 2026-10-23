"use strict";
// Menjalankan job backup database: satu file .sql(.gz) per database.
const fs = require("fs");
const path = require("path");
const store = require("../store");
const { DumpWriter } = require("../writer");
const { stamp, safeName, applyRetention, friendlyError, cleanStaleParts } = require("../util");

const drivers = {
  mysql: require("../drivers/mysql"),
  postgres: require("../drivers/postgres"),
  sqlite: require("../drivers/sqlite"),
};

function resolveConnection(cfg, id) {
  const c = cfg.connections.find((x) => x.id === id);
  if (!c) return null;
  return { ...c, password: store.decrypt(c.password) };
}

// Nama dasar file backup; ekstensi file SQLite (.db/.sqlite) dibuang.
function fileBase(db) {
  return safeName(String(db).replace(/\.(sqlite3?|db3?|s3db)$/i, ""));
}

async function resolveDatabases(job, conn) {
  const d = job.databases || {};
  if (d.mode === "all") {
    const list = await drivers[conn.type].listDatabases(conn);
    const ex = new Set(d.exclude || []);
    return list.map((x) => x.name).filter((n) => !ex.has(n));
  }
  return d.list || [];
}

// ctx: { signal, progress(obj), settings, log(...) } -> { items, connectionName }
async function runDatabaseJob(job, cfg, ctx) {
  const conn = resolveConnection(cfg, job.connectionId);
  if (!conn) throw new Error("Koneksi untuk jadwal ini tidak ditemukan.");
  const driver = drivers[conn.type];
  if (!driver) throw new Error(`Tipe database tidak didukung: ${conn.type}`);
  let dbs;
  try {
    dbs = await resolveDatabases(job, conn);
  } catch (e) {
    throw new Error(`Koneksi ke "${conn.name}" gagal: ${friendlyError(e, conn)}`);
  }
  if (!dbs.length) throw new Error("Tidak ada database yang dipilih untuk dibackup.");

  const opt = { gzip: false, subfolderPerDb: true, createDatabase: true, dropTable: true, stripDefiner: true, engine: "builtin", ...(job.options || {}) };
  const root = job.destination || cfg.settings.defaultDestination;
  const items = [];

  for (let i = 0; i < dbs.length; i++) {
    if (ctx.signal.aborted) break;
    const db = dbs[i];
    ctx.progress({ phase: "dump", db, dbIndex: i + 1, dbCount: dbs.length, table: null, tableIndex: 0, tableCount: 0, rows: 0, bytes: 0 }, true);
    const base = fileBase(db);
    const dir = opt.subfolderPerDb ? path.join(root, base) : root;
    const finalPath = path.join(dir, `${base}_${stamp()}.sql${opt.gzip ? ".gz" : ""}`);
    const partPath = finalPath + ".part";
    const t0 = Date.now();
    const item = { name: db, db, path: finalPath, size: 0, ok: false, error: null, durationMs: 0 };
    let writer;
    try {
      fs.mkdirSync(dir, { recursive: true });
      cleanStaleParts(dir, base);
      writer = new DumpWriter(partPath, { gzip: opt.gzip });
      await driver.dump(
        conn,
        db,
        writer,
        opt,
        (p) => ctx.progress({ ...p, bytes: p.bytes === undefined ? writer.bytes : p.bytes }),
        ctx.signal,
        cfg.settings,
      );
      await writer.close();
      if (ctx.signal.aborted) throw new Error("Dibatalkan");
      fs.renameSync(partPath, finalPath);
      item.size = fs.statSync(finalPath).size;
      item.ok = true;
      item.removed = applyRetention(dir, base, "\\.sql(\\.gz)?", job.retention);
    } catch (e) {
      if (writer) writer.destroy();
      await new Promise((r) => setTimeout(r, 100));
      try {
        fs.unlinkSync(partPath);
      } catch {}
      item.error = ctx.signal.aborted ? "Dibatalkan" : friendlyError(e, conn);
      ctx.log(`Backup gagal job=${job.name} db=${db}`, e);
    }
    item.durationMs = Date.now() - t0;
    items.push(item);
  }
  return { items, connectionName: conn.name };
}

module.exports = { runDatabaseJob, drivers, resolveConnection };
