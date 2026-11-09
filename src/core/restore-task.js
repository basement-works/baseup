"use strict";
// Alur restore dari satu entri riwayat: cari file & jadwalnya, unduh bila file ada
// di lokasi remote, jalankan restore database/folder, lalu catat event.
// Tidak bergantung pada Electron; progres dilaporkan lewat callback.
const fs = require("fs");
const path = require("path");
const store = require("./store");
const restore = require("./restore");
const sqliteDriver = require("./drivers/sqlite");
const { targetFor } = require("./targets");
const { jobPassword, stagingFile } = require("./runners/deliver");
const { sourceLabels } = require("./runners/files");

const HISTORY_LOOKUP = 5000;

function findRun(runId) {
  return store.readHistory(HISTORY_LOOKUP).find((x) => x.id === runId) || null;
}

// Info untuk dialog restore: file, jadwal, koneksi, dan apakah password jadwal tersedia.
function restoreInfo(cfg, { runId, index }) {
  const run = findRun(runId);
  const item = run && (run.files || [])[index];
  if (!item || !item.ok) throw new Error("File backup ini tidak ditemukan di riwayat.");
  const job = cfg.jobs.find((j) => j.id === run.jobId) || null;
  const conn = job && job.connectionId ? cfg.connections.find((c) => c.id === job.connectionId) : null;
  return {
    kind: run.kind,
    path: item.path,
    size: item.size,
    db: item.db || null,
    encrypted: !!item.encrypted || /\.sql\.zip$/i.test(item.path || ""),
    jobPassword: !!(job && jobPassword(job)),
    jobName: run.jobName,
    startedAt: run.startedAt,
    connectionId: conn ? conn.id : null,
    connectionType: conn ? conn.type : null,
    sqliteFile: conn && conn.type === "sqlite" ? sqliteDriver.filePathOf(conn, item.db) : null,
    sources: job && job.kind === "files" ? job.sources || [] : [],
    targetId: job ? job.targetId || null : null,
    remote: job ? !!(job.targetId && !targetFor(cfg, job.targetId).fs) : false,
  };
}

// Pemetaan nama entri arsip ("label/sub/file") ke path tujuan di disk.
function folderDestination(info, req) {
  if (req.folderMode === "original") {
    const labels = sourceLabels(info.sources);
    return (name) => {
      const [label, ...rest] = name.split("/");
      const i = labels.indexOf(label);
      if (i < 0 || !rest.join("/")) return null;
      return restore.safeJoin(info.sources[i], rest.join("/"));
    };
  }
  if (!String(req.destFolder || "").trim()) throw new Error("Tentukan folder tujuan.");
  return (name) => restore.safeJoin(req.destFolder, name);
}

async function restoreDatabase(cfg, info, req, file, ctx) {
  const c = cfg.connections.find((x) => x.id === req.connectionId);
  if (!c) throw new Error("Pilih koneksi database tujuan.");
  const args = {
    conn: { ...c, password: store.decrypt(c.password) },
    db: info.db,
    file,
    mode: req.mode,
    dbName: String(req.dbName || "").trim(),
    sqlitePath: req.sqlitePath,
    settings: cfg.settings,
    ...ctx,
  };
  if (c.type !== "sqlite" && !args.dbName) throw new Error("Isi nama database tujuan.");
  if (c.type === "mysql") return restore.restoreMysql(args);
  if (c.type === "postgres") return restore.restorePostgres(args);
  return restore.restoreSqlite(args);
}

function describeResult(r) {
  if (r.database) return `Ke database "${r.database}"${r.tables != null ? ` · ${r.tables} tabel` : ""}`;
  if (r.file) return `Ke file ${r.file}`;
  return `${r.files} file ke ${r.dest}`;
}

// req: { runId, index, mode, connectionId, dbName, sqlitePath, folderMode, destFolder, password }
// ctx: { signal, progress(obj) }
async function runRestore(cfg, req, { signal, progress = () => {} } = {}) {
  const info = restoreInfo(cfg, req);
  const job = cfg.jobs.find((j) => j.id === (findRun(req.runId) || {}).jobId);
  const password = String(req.password || "") || (job ? jobPassword(job) : null);
  const label = info.db || path.basename(info.path);
  const target = targetFor(cfg, info.targetId);
  let file = info.path;
  let temp = null;
  try {
    await target.prepare();
    if (!target.fs) {
      // file di SFTP/S3/Drive/OneDrive diunduh dulu ke staging lokal
      temp = stagingFile(path.basename(info.path));
      let got = 0;
      progress({ phase: "download", read: 0, total: info.size });
      await target.download(info.path, temp, (n) => progress({ phase: "download", read: (got += n), total: info.size }));
      file = temp;
    } else if (!fs.existsSync(file)) throw new Error(`File backup tidak ditemukan: ${file}`);

    const ctx = { password, signal, progress };
    let result;
    if (info.kind === "files") {
      result = await restore.restoreFolder({ file, destFor: folderDestination(info, req), ...ctx });
      result.dest = req.folderMode === "original" ? info.sources.join(", ") : req.destFolder;
    } else {
      result = await restoreDatabase(cfg, info, req, file, ctx);
    }
    store.appendEvent({ level: "success", kind: "restore", title: `Restore selesai: ${label}`, body: describeResult(result) });
    return result;
  } catch (e) {
    const msg = signal && signal.aborted ? "Restore dibatalkan." : e.message;
    store.appendEvent({ level: "error", kind: "restore", title: `Restore gagal: ${label}`, body: msg });
    throw new Error(msg);
  } finally {
    await target.close().catch(() => {});
    if (temp) await fs.promises.unlink(temp).catch(() => {});
  }
}

module.exports = { restoreInfo, runRestore };
