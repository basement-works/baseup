"use strict";
// Menjalankan job backup database: satu file .sql(.gz) per database, atau .sql.zip
// terenkripsi AES-256 bila jadwal memakai password.
const fs = require("fs");
const path = require("path");
const store = require("../store");
const { DumpWriter } = require("../writer");
const { stamp, safeName, friendlyError } = require("../util");
const { targetFor } = require("../targets");
const { openOutput, retention, jobPassword, stagingFile } = require("./deliver");
const { ZipWriter } = require("../zip");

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
  const target = targetFor(cfg, job.targetId);
  const items = [];
  const password = jobPassword(job);
  try {
    await target.prepare();
  } catch (e) {
    throw new Error(`Lokasi simpan "${target.name || root}" tidak bisa diakses: ${e.message}`);
  }

  try {
    for (let i = 0; i < dbs.length; i++) {
      if (ctx.signal.aborted) break;
      const db = dbs[i];
      ctx.progress({ phase: "dump", db, dbIndex: i + 1, dbCount: dbs.length, table: null, tableIndex: 0, tableCount: 0, rows: 0, bytes: 0 }, true);
      const base = fileBase(db);
      const dir = opt.subfolderPerDb ? target.join(root, base) : root;
      const t0 = Date.now();
      const item = { name: db, db, path: target.join(dir, `${base}_*.sql`), size: 0, ok: false, error: null, durationMs: 0 };
      let writer;
      let out;
      let plain = null; // dump polos sementara sebelum dienkripsi
      try {
        const name = `${base}_${stamp()}`;
        out = await openOutput(target, dir, password ? `${name}.sql.zip` : `${name}.sql${opt.gzip ? ".gz" : ""}`, base, { verify: job.verify !== false, password, signal: ctx.signal, onVerify: () => ctx.progress({ phase: "verify" }, true) });
        item.path = out.finalPath;
        if (password) plain = stagingFile(`${name}.sql`);
        writer = new DumpWriter(plain || out.writePath, { gzip: !password && opt.gzip });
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
        if (plain) {
          // Bungkus dump ke ZIP AES-256: bisa dibuka 7-Zip/WinRAR dengan password yang sama.
          ctx.progress({ phase: "encrypt" }, true);
          writer = new DumpWriter(out.writePath);
          const zip = new ZipWriter(writer, { password });
          const st = await fs.promises.stat(plain);
          const added = await zip.addFile(plain, path.basename(plain).replace(/^\d+-\d+-/, ""), { size: st.size, mtimeMs: st.mtimeMs, signal: ctx.signal });
          // Arsip tanpa isi utuh tetap lolos verifikasi ZIP: tolak di sini.
          if (!added.ok || added.partial || added.bytes !== st.size)
            throw new Error(`Gagal mengenkripsi dump: ${added.error || `hanya ${added.bytes} dari ${st.size} byte terbaca`}`);
          await zip.finish();
          await writer.close();
          item.encrypted = true;
        }
        item.size = await out.commit((sent, total) => ctx.progress({ phase: "upload", uploaded: sent, uploadTotal: total }));
        item.ok = true;
        item.verified = out.verification;
        item.removed = await retention(target, dir, base, "\\.sql(\\.gz|\\.zip)?", job.retention).catch(() => []);
      } catch (e) {
        if (writer) writer.destroy();
        await new Promise((r) => setTimeout(r, 100));
        if (out) await out.abort();
        item.error = ctx.signal.aborted ? "Dibatalkan" : e.code === "EPERM" || e.code === "EACCES" ? e.message : friendlyError(e, conn);
        ctx.log(`Backup gagal job=${job.name} db=${db}`, e);
      } finally {
        if (plain) await fs.promises.unlink(plain).catch(() => {});
      }
      item.durationMs = Date.now() - t0;
      items.push(item);
    }
  } finally {
    await target.close();
  }
  return { items, connectionName: conn.name, targetName: target.name || null };
}

module.exports = { runDatabaseJob, drivers, resolveConnection };
