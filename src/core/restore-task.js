"use strict";
// Alur restore dari satu entri riwayat, atau dari file backup mana pun yang dipilih
// pengguna (mis. di PC baru yang riwayatnya masih kosong): kenali isinya, unduh bila file
// ada di lokasi remote, jalankan restore database/folder, lalu catat event.
// Tidak bergantung pada Electron; progres dilaporkan lewat callback.
const fs = require("fs");
const path = require("path");
const store = require("./store");
const restore = require("./restore");
const sqliteDriver = require("./drivers/sqlite");
const { targetFor } = require("./targets");
const { jobPassword, stagingFile } = require("./runners/deliver");
const { sourceLabels } = require("./runners/files");
const { openZip } = require("./unzip");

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

const BACKUP_FILE = /\.(sql|sql\.gz|zip)$/i;
const SQL_FILE = /\.sql(\.gz|\.zip)?$/i;
const TYPE_NAME = { mysql: "MySQL/MariaDB", postgres: "PostgreSQL", sqlite: "SQLite" };

// Password yang tersimpan di semua jadwal, untuk membuka arsip tanpa mengetik ulang.
const savedPasswords = (cfg) => [...new Set(cfg.jobs.map(jobPassword).filter(Boolean))];

// Password pertama yang cocok untuk arsip ini; null bila arsip tidak terenkripsi atau
// tidak ada yang cocok.
async function matchPassword(file, candidates) {
  if (!/\.zip$/i.test(file) || !candidates.length) return null;
  const z = await openZip(file);
  try {
    const entry = z.entries.find((e) => e.aes && !e.dir);
    if (entry) for (const p of candidates) if (await z.accepts(entry, p)) return p;
    return null;
  } finally {
    await z.close();
  }
}

// Info dasar dari nama file saja (untuk lokasi remote, isinya baru diketahui setelah diunduh).
function sourceInfo(cfg, { targetId, path: file, size }) {
  const name = path.basename(file);
  if (!BACKUP_FILE.test(name)) throw new Error("Ini bukan file backup. Pilih file .sql, .sql.gz, atau .zip.");
  const sql = SQL_FILE.test(name);
  return {
    kind: sql ? "database" : "files",
    path: file,
    size,
    db: sql ? name.replace(SQL_FILE, "").replace(/_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/, "") : null,
    // null = belum diketahui
    encrypted: /\.sql\.zip$/i.test(name) ? true : /\.zip$/i.test(name) ? null : false,
    jobPassword: false,
    jobName: name.replace(BACKUP_FILE, ""),
    startedAt: null,
    connectionId: null,
    connectionType: null,
    sqliteFile: null,
    sources: [],
    targetId: targetId || null,
    remote: !targetFor(cfg, targetId).fs,
  };
}

// File yang dibuat jadwal di komputer ini: pakai catatan riwayatnya, yang tahu lebih banyak.
function historyMatch(cfg, { targetId, path: file }) {
  for (const run of store.readHistory(HISTORY_LOOKUP)) {
    const job = cfg.jobs.find((j) => j.id === run.jobId);
    if (!job || (job.targetId || null) !== (targetId || null)) continue;
    const index = (run.files || []).findIndex((f) => f.ok && f.copied == null && String(f.path).toLowerCase() === String(file).toLowerCase());
    if (index >= 0) return { runId: run.id, index };
  }
  return null;
}

// Kenali file backup pilihan pengguna. -> { runId, index } atau { info }
async function inspectBackup(cfg, source) {
  const match = historyMatch(cfg, source);
  if (match) return match;
  const info = sourceInfo(cfg, source);
  if (info.remote) return { info };
  const target = targetFor(cfg, info.targetId);
  try {
    await target.prepare();
    info.size = (await fs.promises.stat(info.path)).size;
    if (/\.zip$/i.test(info.path)) {
      const z = await openZip(info.path);
      const inner = z.entries.filter((e) => !e.dir);
      info.encrypted = z.encrypted;
      await z.close();
      // arsip berisi tepat satu dump di akarnya = backup database, apa pun nama filenya
      if (inner.length === 1 && /^[^/]+\.sql$/i.test(inner[0].name)) {
        info.kind = "database";
        info.db = info.db || info.jobName;
      } else info.kind = "files";
    }
    const password = info.encrypted ? await matchPassword(info.path, savedPasswords(cfg)) : null;
    info.jobPassword = !!password;
    if (info.kind === "database" && (!info.encrypted || password)) info.connectionType = restore.dialectOf(await restore.readSqlHead(info.path, { password }));
    return { info };
  } finally {
    await target.close().catch(() => {});
  }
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
  // SQLite dari file pilihan tidak butuh koneksi tersimpan: tujuannya cukup sebuah path
  const direct = req.source && req.connectionId === "sqlite";
  if (direct && !String(req.sqlitePath || "").trim()) throw new Error("Tentukan file database tujuan.");
  const c = direct ? { type: "sqlite", path: req.sqlitePath } : cfg.connections.find((x) => x.id === req.connectionId);
  if (!c) throw new Error("Pilih koneksi database tujuan.");
  // Diperiksa sebelum ada database yang disentuh: password benar dan jenisnya cocok.
  const dialect = restore.dialectOf(await restore.readSqlHead(file, ctx));
  if (dialect && dialect !== c.type) throw new Error(`File ini berisi database ${TYPE_NAME[dialect]}, sedangkan tujuannya ${TYPE_NAME[c.type]}.`);
  const args = {
    conn: { ...c, password: store.decrypt(c.password) },
    db: direct ? path.basename(req.sqlitePath) : info.db,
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

// req: { runId, index } atau { source: { targetId, path, size } }, ditambah { mode, connectionId, dbName, sqlitePath, folderMode, destFolder, password }
// ctx: { signal, progress(obj) }
async function runRestore(cfg, req, { signal, progress = () => {} } = {}) {
  const info = req.source ? (await inspectBackup(cfg, req.source)).info || sourceInfo(cfg, req.source) : restoreInfo(cfg, req);
  const job = req.source ? null : cfg.jobs.find((j) => j.id === findRun(req.runId).jobId);
  let password = String(req.password || "") || (job ? jobPassword(job) : null);
  const label = info.db || path.basename(info.path);
  const target = targetFor(cfg, info.targetId);
  let file = info.path;
  let temp = null;
  let safety = null;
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

    if (!password && req.source) password = await matchPassword(file, savedPasswords(cfg));
    const ctx = {
      password,
      signal,
      progress(p) {
        if (p.safety) safety = p.safety;
        progress(p);
      },
    };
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
    const msg = (signal && signal.aborted ? "Restore dibatalkan." : e.message) + (safety ? ` Isi sebelumnya aman di ${safety}` : "");
    store.appendEvent({ level: "error", kind: "restore", title: `Restore gagal: ${label}`, body: msg });
    throw new Error(msg);
  } finally {
    await target.close().catch(() => {});
    if (temp) await fs.promises.unlink(temp).catch(() => {});
  }
}

module.exports = { restoreInfo, inspectBackup, BACKUP_FILE, runRestore };
