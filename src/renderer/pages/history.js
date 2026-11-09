"use strict";
// Halaman Riwayat: detail per item, verifikasi ulang, dan restore.
/* global api, S, $, esc, I, render, refresh, toast, go, cfg, settings, ACTIONS, CHANGE_FN */

// ====================================================================
// Riwayat
// ====================================================================
function pageHistory() {
  const f = S.ui.hist;
  let html = head("Riwayat", "Setiap proses backup tercatat di sini. Klik baris untuk detail per item.", S.history.length ? `<button class="btn" data-act="clear-history">${I("trash", "s")}Bersihkan</button>` : "");
  if (!S.history.length) return html + `<div class="card">${emptyState("history", "Belum ada riwayat", "Setelah backup pertama berjalan, hasil, lokasi file, dan ukurannya tercatat di sini.")}</div>`;
  const q = f.q.trim().toLowerCase();
  const rows = S.history.filter(
    (h) => (!f.job || h.jobId === f.job) && (!f.status || h.status === f.status) && (!q || h.jobName.toLowerCase().includes(q) || (h.files || []).some((x) => String(x.name || x.db || "").toLowerCase().includes(q))),
  );
  const jobs = [...new Map(S.history.map((h) => [h.jobId, h.jobName])).entries()];
  const total = rows.reduce((a, h) => a + (h.totalBytes || 0), 0);
  html += `<div class="toolbar">
    <div class="iw search"><span class="pfx">${I("search", "s")}</span><input class="input" id="q-hist" placeholder="Cari jadwal, database, atau file…" value="${esc(f.q)}" data-bind="ui.hist.q"/></div>
    <select class="input" style="width:180px" data-bind="ui.hist.job"><option value="">Semua jadwal</option>${jobs.map(([id, n]) => `<option value="${esc(id)}" ${f.job === id ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>
    <select class="input" style="width:150px" data-bind="ui.hist.status"><option value="">Semua status</option>${["success", "partial", "failed", "cancelled"].map((k) => `<option value="${k}" ${f.status === k ? "selected" : ""}>${STATUS[k].label}</option>`).join("")}</select>
    <span class="sp"></span><span class="muted num">${rows.length} entri<span class="sep">·</span>${fmtBytes(total)}</span>
  </div>`;
  html += `<div class="card"><div class="tbl">
    <div class="tr head hist-grid"><div></div><div>Waktu</div><div>Jadwal</div><div class="c-res">Hasil</div><div>Status</div><div class="r">Ukuran</div><div class="r">Durasi</div></div>
    ${rows.slice(0, 300).map(histRow).join("") || `<div class="empty sm"><p>Tidak ada yang cocok dengan filter.</p></div>`}
  </div></div>`;
  return html;
}

function histRow(h) {
  const open = !!S.ui.expanded[h.id];
  const files = h.files || [];
  const okN = files.filter((x) => x.ok).length;
  const job = jobById(h.jobId);
  const isF = h.kind === "files";
  const mirror = isF && files.some((x) => x.copied != null);
  const mode = isF ? (mirror ? "Mirror" : "Arsip ZIP") : null;
  const kindSub = isF ? `Folder<span class="sep">·</span>${mode}` : `Database${h.connectionName ? `<span class="sep">·</span>${esc(h.connectionName)}` : job && connById(job.connectionId) ? `<span class="sep">·</span>${esc(connById(job.connectionId).name)}` : ""}`;

  let result;
  let resultSub;
  if (!files.length) {
    result = `<span class="muted">—</span>`;
    resultSub = "tidak ada item";
  } else if (isF) {
    const fileCount = files.reduce((a, x) => a + (x.fileCount || 0), 0);
    const skipped = files.reduce((a, x) => a + (x.skipped || 0), 0);
    result = `<span class="num">${fmtNum(fileCount)}</span> file`;
    const first = mirror ? `${fmtNum(files.reduce((a, x) => a + (x.copied || 0), 0))} disalin` : files.length > 1 ? `${okN}/${files.length} sumber OK` : "1 arsip .zip";
    resultSub = `${first}${skipped ? `<span class="sep">·</span>${fmtNum(skipped)} dilewati` : ""}`;
  } else {
    result = files.length === 1 ? esc(files[0].name || files[0].db) : `${files.length} database`;
    resultSub = files.length === 1 ? (okN ? (/\.zip$/i.test(files[0].path || "") ? "1 file .sql.zip" : "1 file .sql") : "gagal") : esc(files.map((x) => x.name || x.db).join(", "));
  }
  const statusSub =
    h.status === "success"
      ? h.warnCount
        ? `<span style="color:var(--amber)">${fmtNum(h.warnCount)} peringatan</span>`
        : `${okN}/${files.length} berhasil`
      : h.status === "partial"
        ? `${files.length - okN} dari ${files.length} gagal`
        : h.status === "failed"
          ? `<span style="color:var(--red)">${esc(h.error || "gagal")}</span>`
          : "dihentikan";
  const sizeSub = files.some((x) => x.encrypted) ? "terenkripsi AES-256" : h.sourceBytes && !mirror && h.totalBytes ? `dari ${fmtBytes(h.sourceBytes)}` : mirror ? "total sumber" : files.some((x) => /\.gz$/i.test(x.path || "")) ? "terkompres .gz" : "teks .sql";
  const fin = h.finishedAt ? new Date(h.finishedAt) : null;
  return `<div class="tr body hist-grid ${open ? "open" : ""}" data-act="hist-row" data-id="${h.id}" data-key="${h.id}">
    <div class="chev">${I("right", "s")}</div>
    ${cell(`<span class="num">${fmtDate(h.startedAt)}</span>`, h.trigger === "manual" ? "Manual" : h.trigger === "retry" ? `Coba ulang ke-${h.attempt}` : "Terjadwal")}
    <div class="name"><div class="ico-box">${I(isF ? "folder" : "db", "s")}</div><div class="trunc"><div class="t trunc">${esc(h.jobName)}</div><div class="s trunc">${kindSub}</div></div></div>
    ${cell(result, resultSub, "c-res", files.map((x) => x.name || x.db).join("\n"))}
    ${cell(badge(h.status), statusSub, "", h.error || "")}
    ${h.totalBytes ? cell(`<span class="num">${fmtBytes(h.totalBytes)}</span>`, sizeSub, "r") : cell(`<span class="muted">—</span>`, "tidak ada file", "r")}
    ${cell(`<span class="num">${fmtDur(h.durationMs)}</span>`, fin ? `selesai ${hhmm(fin)}` : "", "r")}
    ${open ? histDetail(h) : ""}
  </div>`;
}

function histDetail(h) {
  const files = h.files || [];
  const job = jobById(h.jobId);
  const lines = files.map((x, idx) => {
    const meta = [x.ok ? fmtBytes(x.size) : "gagal"];
    if (x.durationMs != null) meta.push(fmtDur(x.durationMs));
    if (x.fileCount != null) meta.push(`${fmtNum(x.fileCount)} file`);
    if (x.copied != null) meta.push(`${fmtNum(x.copied)} disalin`, `${fmtNum(x.unchanged)} tidak berubah`);
    if (x.deleted) meta.push(`${fmtNum(x.deleted)} dihapus`);
    if (x.skipped) meta.push(`${fmtNum(x.skipped)} dilewati`);
    if (x.removed && x.removed.length) meta.push(`${x.removed.length} backup lama dihapus (retensi)`);
    if (x.encrypted) meta.push(`${I("lock", "xs")} AES-256`);
    if (x.verified) meta.push(`<span style="color:var(--green)">terverifikasi${x.verified.entries != null ? ` (${fmtNum(x.verified.entries)} entri)` : ""}</span>`);
    const reverify = x.ok && x.copied == null && job && !isRemote(job.targetId);
    return `<div class="fl">
      <span class="fl-ic" style="color:${x.ok ? "var(--green)" : "var(--red)"}">${I(x.ok ? "ok" : "fail", "s")}</span>
      <div class="grow">
        <div class="trunc"><b>${esc(x.name || x.db)}</b><span class="muted">${meta.map((m) => `<span class="sep">·</span>${m}`).join("")}</span></div>
        ${x.ok ? `<div class="p mono trunc sel" title="${esc(x.path)}">${esc(x.path)}</div>` : `<div class="errtxt">${esc(x.error)}</div>`}
      </div>
      ${x.ok && x.copied == null ? `<button class="btn xs" data-act="restore" data-run="${esc(h.id)}" data-i="${idx}" title="Kembalikan backup ini ke database / folder">${I("refresh", "xs")}Restore</button>` : ""}
      ${reverify ? `<button class="btn xs" data-act="verify-file" data-job="${esc(h.jobId)}" data-path="${esc(x.path)}" title="Baca ulang file dan periksa isinya">${I("shield", "xs")}Verifikasi</button>` : ""}
      ${x.ok ? `<button class="btn xs" data-act="show-file" data-path="${esc(x.path)}">${I("folder", "xs")}Buka lokasi</button>` : ""}
    </div>`;
  });
  return `<div class="detail" data-key="d-${h.id}" data-act="noop">
    ${h.error && !files.length ? `<div class="errtxt">${esc(h.error)}</div>` : ""}
    ${h.retryAt ? `<div class="muted" style="margin-bottom:6px">${I("refresh", "xs")} Dicoba lagi otomatis ${fmtDayTime(h.retryAt)} (percobaan ${h.attempt + 1} dari ${h.retryOf}).</div>` : ""}
    ${lines.join("")}
    ${h.warnCount ? `<div class="warnbox"><b>${fmtNum(h.warnCount)} file dilewati</b> (biasanya sedang dipakai program lain):<ul class="mono">${(h.warnings || []).slice(0, 50).map((w) => `<li>${esc(w)}</li>`).join("")}</ul>${h.warnCount > 50 ? `<div class="muted">…dan ${fmtNum(h.warnCount - 50)} lainnya</div>` : ""}</div>` : ""}
  </div>`;
}

Object.assign(ACTIONS, {
  "hist-row"(el) {
    const id = el.dataset.id;
    S.ui.expanded[id] = !S.ui.expanded[id];
    render();
  },
  async "clear-history"() {
    if (!(await confirmBox({ title: "Bersihkan riwayat?", message: "Semua catatan riwayat dihapus. File backup tidak terpengaruh.", okText: "Bersihkan", danger: true }))) return;
    await api.clearHistory();
    await loadHistory();
    render();
  },
  restore: (el) => openRestoreModal(el.dataset.run, Number(el.dataset.i)),
  async "verify-file"(el) {
    el.disabled = true;
    toast("Memverifikasi file…", "info");
    try {
      const r = await api.verifyBackup({ jobId: el.dataset.job, path: el.dataset.path });
      if (r.ok) toast(`File utuh${r.entries != null ? ` · ${fmtNum(r.entries)} entri ZIP dicek` : ""}`);
      else toast(`File bermasalah: ${r.error}`, "err");
    } finally {
      el.disabled = false;
    }
  },
});
