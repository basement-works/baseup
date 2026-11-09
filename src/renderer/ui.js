"use strict";
// Komponen tampilan bersama: progres backup, sel tabel, path ringkas.
/* global api, S, $, esc, I, render, refresh, toast, go, cfg, settings, ACTIONS, CHANGE_FN */

// ====================================================================
// Progress
// ====================================================================
function progressFrac(p) {
  if (p.phase === "verify" || p.phase === "encrypt") return null;
  if (p.phase === "upload") return p.uploadTotal ? Math.min(1, (p.uploaded || 0) / p.uploadTotal) : null;
  if (p.kind === "files") {
    if (p.phase === "pack" || p.phase === "copy") return p.totalBytes ? Math.min(1, (p.bytes || 0) / p.totalBytes) : p.total ? (p.done || 0) / p.total : null;
    return null;
  }
  if (!p.dbCount) return null;
  if (p.tableCount) {
    const t = p.estRows ? Math.min(1, (p.rows || 0) / p.estRows) : 0;
    const inner = (Math.max(0, (p.tableIndex || 1) - 1) + t) / p.tableCount;
    return (Math.max(0, (p.dbIndex || 1) - 1) + inner) / p.dbCount;
  }
  return p.dbCount > 1 ? Math.max(0, (p.dbIndex || 1) - 1) / p.dbCount : null;
}
function progressPct(p) {
  const f = progressFrac(p);
  return f == null ? "Berjalan" : `${Math.round(f * 100)}%`;
}
function progressText(p, job) {
  if (p.phase === "verify") return "Memverifikasi hasil backup…";
  if (p.phase === "encrypt") return "Mengenkripsi arsip (AES-256)…";
  if (p.phase === "upload") return `Mengunggah ke ${job ? targetName(job.targetId) : "lokasi simpan"}… ${fmtBytes(p.uploaded || 0)} dari ${fmtBytes(p.uploadTotal || 0)}`;
  if (p.kind === "files") {
    if (p.phase === "pack" || p.phase === "copy") return `${fmtNum(p.done || 0)}/${fmtNum(p.total || 0)} file · ${fmtBytes(p.bytes || 0)} dari ${fmtBytes(p.totalBytes || 0)}`;
    return `Memindai folder… ${fmtNum(p.files || 0)} file`;
  }
  if (!p.db) return "Menyiapkan…";
  return `${p.db} (${p.dbIndex}/${p.dbCount})${p.tableCount ? ` · tabel ${p.tableIndex}/${p.tableCount}` : ""} · ${fmtBytes(p.bytes)}`;
}
function progressRow(job, p) {
  const f = progressFrac(p);
  const elapsed = fmtDur(Date.now() - new Date(p.startedAt).getTime());
  let left;
  if (p.phase === "encrypt") {
    left = `Mengenkripsi arsip<span class="sep">·</span>AES-256`;
  } else if (p.phase === "verify") {
    left = `Memverifikasi hasil backup<span class="sep">·</span>membaca ulang dari lokasi simpan`;
  } else if (p.phase === "upload") {
    left = `Mengunggah ke <b>${esc(targetName(job.targetId))}</b><span class="sep">·</span><span class="mono">${esc(job.destination)}</span>`;
  } else if (p.kind === "files") {
    left =
      p.phase === "pack" || p.phase === "copy"
        ? `<b class="num">${fmtNum(p.done || 0)}/${fmtNum(p.total || 0)}</b> file<span class="sep">·</span><span class="mono">${esc(p.current || "")}</span>`
        : `Memindai folder<span class="sep">·</span><b class="num">${fmtNum(p.files || 0)}</b> file ditemukan`;
  } else {
    left = p.db
      ? `<b>${esc(p.db)}</b> <span class="muted">(${p.dbIndex}/${p.dbCount})</span>${p.tableCount ? `<span class="sep">·</span>tabel ${p.tableIndex}/${p.tableCount} <span class="mono">${esc(p.table || "")}</span>` : p.table ? `<span class="sep">·</span>${esc(p.table)}` : ""}${p.rows ? `<span class="sep">·</span>${fmtNum(p.rows)} baris` : ""}`
      : "Menyiapkan…";
  }
  const right = p.phase === "upload" ? `${fmtBytes(p.uploaded || 0)} / ${fmtBytes(p.uploadTotal || 0)}` : p.kind === "files" && p.totalBytes && p.phase !== "scan" ? `${fmtBytes(p.bytes || 0)} / ${fmtBytes(p.totalBytes)}` : fmtBytes(p.bytes || p.totalBytes || 0);
  const pct = f == null ? "" : `<b>${Math.round(f * 100)}%</b><span class="sep">·</span>`;
  return `<div class="prog" data-key="prog-${job.id}" data-act="noop">
    <div class="bar ${f == null ? "ind" : ""}"><i style="width:${f == null ? 30 : Math.max(1, f * 100).toFixed(1)}%"></i></div>
    <div class="pt"><span class="trunc">${left}</span><span class="num" style="flex:none">${pct}${right}<span class="sep">·</span>${elapsed}</span></div></div>`;
}

// Sel tabel standar: baris utama + baris keterangan, agar semua baris sama tinggi & sejajar.
const cell = (p, sub, cls = "", title = "") =>
  `<div class="cell ${cls}"${title ? ` title="${esc(title)}"` : ""}><div class="p">${p}</div><div class="s">${sub || "&nbsp;"}</div></div>`;
const lastRunOf = (jobId) => S.history.find((h) => h.jobId === jobId);
// Path panjang dipendekkan: drive + … + 2 folder terakhir (bagian paling informatif).
function shortPath(p) {
  const parts = String(p || "").split(/[\\/]+/).filter(Boolean);
  if (parts.length <= 4) return String(p || "");
  const sep = String(p).includes("\\") ? "\\" : "/";
  return [parts[0], "…", ...parts.slice(-2)].join(sep);
}
const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
