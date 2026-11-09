"use strict";
// Teks event & notifikasi yang dibuat engine (fungsi murni, tanpa efek samping).
// Event berbentuk { level, kind, ref, title, body, runId? } dan ditulis ke events.jsonl.

function fmtBytes(n) {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
}

const fmtDate = (d) => d.toLocaleString("id-ID", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtTime = (d) => d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

// Judul untuk hasil pemeriksaan kesehatan (ok = pulih).
function healthTitle(r, ok) {
  if (r.kind === "disk") return ok ? `Ruang disk cukup lagi: ${r.label}` : `Disk hampir penuh: ${r.label}`;
  if (r.kind === "stale") return ok ? `Backup kembali berjalan: ${r.label}` : `Backup tertinggal: ${r.label}`;
  const what = { connection: `Koneksi "${r.label}"`, source: `Folder sumber "${r.label}"`, destination: `Folder tujuan "${r.label}"` }[r.kind] || r.label;
  return ok ? `${what} pulih` : `${what} bermasalah`;
}

// Peringatan disk & backup tertinggal bukan error: backup masih bisa berjalan.
const healthLevel = (r) => (r.kind === "disk" || r.kind === "stale" ? "warning" : "error");

function healthEvent(r, ok, body) {
  return { level: ok ? "success" : healthLevel(r), kind: r.kind, ref: r.ref, title: healthTitle(r, ok), body };
}

function missedEvent(job, due, catchUp) {
  return {
    level: "warning",
    kind: "job",
    ref: job.id,
    title: `Jadwal terlewat: ${job.name}`,
    body: `Backup ${fmtDate(due)} tidak berjalan karena Baseup atau komputer tidak aktif. ${catchUp ? "Dijalankan sekarang." : "Akan dijalankan pada jadwal berikutnya."}`,
  };
}

// Event untuk satu proses backup (plus pemberitahuan coba ulang bila dijadwalkan).
function runEvents(job, e) {
  const n = e.files.length;
  const failed = e.files.filter((f) => !f.ok);
  const what = e.kind === "files" ? "item" : "database";
  const base = { kind: "job", ref: job.id, runId: e.id };
  const out = [];
  if (e.status === "success") {
    const warn = e.warnCount ? ` · ${e.warnCount} file dilewati` : "";
    out.push({ ...base, level: e.warnCount ? "warning" : "success", title: `Backup berhasil: ${job.name}`, body: `${n} ${what} · ${fmtBytes(e.totalBytes)}${warn}` });
  } else if (e.status === "partial") {
    const f = failed[0];
    out.push({ ...base, level: "warning", title: `Backup sebagian gagal: ${job.name}`, body: `${failed.length} dari ${n} ${what} gagal — ${f.name || f.db}: ${f.error}` });
  } else if (e.status === "cancelled") {
    out.push({ ...base, level: "info", title: `Backup dibatalkan: ${job.name}`, body: "Proses dihentikan." });
  } else {
    out.push({ ...base, level: "error", title: `Backup gagal: ${job.name}`, body: e.error || "Lihat riwayat untuk detail." });
  }
  if (e.retryAt) {
    out.push({ ...base, level: "info", title: `Dicoba lagi pukul ${fmtTime(new Date(e.retryAt))}: ${job.name}`, body: `Percobaan ulang ${e.attempt + 1} dari ${e.retryOf}.` });
  }
  return out;
}

module.exports = { fmtBytes, healthTitle, healthEvent, missedEvent, runEvents };
