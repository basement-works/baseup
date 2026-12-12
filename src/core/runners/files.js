"use strict";
// Menjalankan job backup folder/file sistem.
//   mode "zip"    : semua folder sumber dikemas jadi satu arsip .zip bertanggal (ada retensi)
//   mode "mirror" : salinan 1:1 yang selalu terbaru; hanya file berubah yang disalin
const fs = require("fs");
const path = require("path");
const { DumpWriter } = require("../writer");
const { ZipWriter } = require("../zip");
const { scan, compileExcludes } = require("../fswalk");
const { stamp, safeName } = require("../util");
const { targetFor } = require("../targets");
const { openOutput, retention, jobPassword } = require("./deliver");

// Ekstensi yang sudah terkompres: disimpan tanpa kompresi ulang (lebih cepat).
const PRECOMPRESSED = /\.(zip|gz|tgz|bz2|xz|7z|rar|zst|jpe?g|png|gif|webp|avif|heic|mp4|mkv|mov|avi|mp3|aac|ogg|flac|woff2?|pdf|docx|xlsx|pptx|jar|apk)$/i;
const LEVELS = { store: 0, fast: 1, normal: 6, max: 9 };
const MAX_WARNINGS = 200;

// Label folder sumber di dalam arsip/tujuan (nama folder, dibuat unik).
function sourceLabels(sources) {
  const used = new Map();
  return sources.map((s) => {
    let base = safeName(path.basename(path.resolve(s)) || s.replace(/[:\\/]+/g, "_"));
    const n = (used.get(base.toLowerCase()) || 0) + 1;
    used.set(base.toLowerCase(), n);
    return n > 1 ? `${base}_${n}` : base;
  });
}

async function scanAll(job, ctx, warn) {
  const sources = (job.sources || []).map((s) => String(s).trim()).filter(Boolean);
  if (!sources.length) throw new Error("Belum ada folder sumber yang dipilih.");
  const labels = sourceLabels(sources);
  const result = [];
  let files = 0;
  let bytes = 0;
  for (let i = 0; i < sources.length; i++) {
    try {
      await fs.promises.access(sources[i], fs.constants.R_OK);
    } catch {
      result.push({ source: sources[i], label: labels[i], error: `Folder tidak ditemukan atau tidak bisa diakses: ${sources[i]}` });
      continue;
    }
    const r = await scan(sources[i], job.excludes, {
      signal: ctx.signal,
      onProgress: (p) => ctx.progress({ phase: "scan", label: labels[i], files: files + p.files, totalBytes: bytes + p.bytes }),
    });
    r.warnings.forEach((w) => warn(`${labels[i]}/${w}`));
    files += r.files.length;
    bytes += r.totalBytes;
    result.push({ source: sources[i], label: labels[i], ...r });
  }
  ctx.progress({ phase: "scan", files, totalBytes: bytes }, true);
  return { list: result, files, bytes };
}

async function runZip(job, cfg, ctx, scanned, warn, target) {
  const root = job.destination || cfg.settings.defaultDestination;
  const prefix = safeName(job.name);
  const fileName = `${prefix}_${stamp()}.zip`;
  const password = jobPassword(job);
  const out = await openOutput(target, root, fileName, prefix, { verify: job.verify !== false, password, signal: ctx.signal, onVerify: () => ctx.progress({ phase: "verify" }, true) });
  const level = LEVELS[(job.options || {}).compression] ?? 6;
  const t0 = Date.now();
  const item = { name: fileName, path: out.finalPath, size: 0, ok: false, error: null, fileCount: 0, skipped: 0 };
  const writer = new DumpWriter(out.writePath);
  const zip = new ZipWriter(writer, { password });
  let done = 0;
  let doneBytes = 0;
  try {
    for (const src of scanned.list) {
      if (src.error) continue;
      for (const f of src.files) {
        if (ctx.signal.aborted) throw new Error("Dibatalkan");
        const name = `${src.label}/${f.rel}`;
        ctx.progress({ phase: "pack", current: name, done, total: scanned.files, bytes: doneBytes, totalBytes: scanned.bytes, archiveBytes: writer.bytes });
        const r = await zip.addFile(f.abs, name, {
          size: f.size,
          mtimeMs: f.mtimeMs,
          level: PRECOMPRESSED.test(f.rel) ? 0 : level,
          signal: ctx.signal,
          onBytes: (n) => {
            doneBytes += n;
          },
        });
        done++;
        if (!r.ok) {
          item.skipped++;
          warn(`${name}: dilewati (${r.error})`);
        } else {
          item.fileCount++;
          if (r.partial) warn(`${name}: ${r.error}`);
        }
      }
      for (const d of src.emptyDirs) await zip.addDirectory(`${src.label}/${d}`);
    }
    await zip.finish();
    await writer.close();
    item.size = await out.commit((sent, total) => ctx.progress({ phase: "upload", uploaded: sent, uploadTotal: total }));
    item.ok = true;
    item.encrypted = !!password;
    item.verified = out.verification;
    item.removed = await retention(target, root, prefix, "\\.zip", job.retention).catch(() => []);
  } catch (e) {
    writer.destroy();
    await new Promise((r) => setTimeout(r, 100));
    await out.abort();
    item.error = ctx.signal.aborted ? "Dibatalkan" : e.message;
  }
  item.durationMs = Date.now() - t0;
  return [item];
}

async function walkDest(dir, base = "") {
  const out = [];
  let entries = [];
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const d of entries) {
    const rel = base ? `${base}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...(await walkDest(path.join(dir, d.name), rel)));
    else if (d.isFile()) out.push(rel);
  }
  return out;
}

async function runMirror(job, cfg, ctx, scanned, warn, loc) {
  if (!loc.fs) throw new Error("Mode mirror hanya bisa ke komputer ini atau Network share. Gunakan Arsip ZIP untuk SFTP/S3.");
  const root = job.destination || cfg.settings.defaultDestination;
  await loc.mkdirp(root);
  const opt = job.options || {};
  const excluded = compileExcludes(job.excludes);
  const items = [];
  let done = 0;
  let doneBytes = 0;
  for (const src of scanned.list) {
    const t0 = Date.now();
    const target = path.join(root, src.label);
    const item = { name: src.label, path: target, size: 0, ok: false, error: src.error || null, fileCount: 0, copied: 0, unchanged: 0, deleted: 0, skipped: 0 };
    if (src.error) {
      items.push(item);
      continue;
    }
    try {
      for (const f of src.files) {
        if (ctx.signal.aborted) throw new Error("Dibatalkan");
        ctx.progress({ phase: "copy", current: `${src.label}/${f.rel}`, done, total: scanned.files, bytes: doneBytes, totalBytes: scanned.bytes });
        const dest = path.join(target, ...f.rel.split("/"));
        let same = false;
        try {
          const ds = await fs.promises.stat(dest);
          same = ds.size === f.size && Math.abs(ds.mtimeMs - f.mtimeMs) < 2000;
        } catch {}
        if (same) item.unchanged++;
        else {
          try {
            await fs.promises.mkdir(path.dirname(dest), { recursive: true });
            await fs.promises.copyFile(f.abs, dest);
            await fs.promises.utimes(dest, new Date(), new Date(f.mtimeMs));
            item.copied++;
          } catch (e) {
            item.skipped++;
            warn(`${src.label}/${f.rel}: dilewati (${e.code === "EBUSY" ? "file sedang dipakai/terkunci" : e.code || e.message})`);
          }
        }
        item.fileCount++;
        item.size += f.size;
        done++;
        doneBytes += f.size;
      }
      for (const d of src.emptyDirs) await fs.promises.mkdir(path.join(target, ...d.split("/")), { recursive: true });
      if (opt.mirrorDelete) {
        const norm = (r) => (process.platform === "win32" ? r.toLowerCase() : r);
        const keep = new Set(src.files.map((f) => norm(f.rel)));
        // Bagian sumber yang gagal dibaca (terkunci, akses ditolak, jaringan putus) bukan
        // berarti terhapus: salinannya di tujuan dibiarkan apa adanya.
        const unreadable = (src.unreadable || []).map((u) => ({ rel: norm(u.rel), dir: u.dir }));
        const protectedRel = (key) => unreadable.some((u) => (u.dir ? !u.rel || key.startsWith(u.rel + "/") : key === u.rel));
        for (const rel of await walkDest(target)) {
          const key = norm(rel);
          if (keep.has(key) || excluded(rel, false) || protectedRel(key)) continue;
          try {
            await fs.promises.unlink(path.join(target, ...rel.split("/")));
            item.deleted++;
          } catch {}
        }
      }
      item.ok = true;
    } catch (e) {
      item.error = ctx.signal.aborted ? "Dibatalkan" : e.message;
    }
    item.durationMs = Date.now() - t0;
    items.push(item);
  }
  return items;
}

async function runFilesJob(job, cfg, ctx) {
  const warnings = [];
  let warnCount = 0;
  const warn = (w) => {
    warnCount++;
    if (warnings.length < MAX_WARNINGS) warnings.push(w);
  };
  const scanned = await scanAll(job, ctx, warn);
  if (!scanned.list.some((s) => !s.error)) throw new Error(scanned.list[0].error);
  const target = targetFor(cfg, job.targetId);
  let items;
  try {
    try {
      await target.prepare();
    } catch (e) {
      throw new Error(`Lokasi simpan "${target.name || job.destination}" tidak bisa diakses: ${e.message}`);
    }
    items = job.mode === "mirror" ? await runMirror(job, cfg, ctx, scanned, warn, target) : await runZip(job, cfg, ctx, scanned, warn, target);
  } finally {
    await target.close();
  }
  if (job.mode !== "mirror") {
    // sumber yang tidak bisa diakses tetap dilaporkan
    for (const s of scanned.list.filter((x) => x.error)) items.push({ name: s.label, path: s.source, ok: false, error: s.error, size: 0 });
  }
  return { items, warnings, warnCount, sourceFiles: scanned.files, sourceBytes: scanned.bytes };
}

module.exports = { runFilesJob, sourceLabels };
