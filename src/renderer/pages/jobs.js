"use strict";
// Halaman jadwal backup (Database dan Folder & File).
/* global api, S, $, esc, I, render, refresh, toast, go, cfg, settings, ACTIONS, CHANGE_FN */

// ====================================================================
// Jadwal (database & folder)
// ====================================================================
function jobStatusDot(j) {
  if (runningOf(j.id)) return "run";
  if (!j.enabled) return "off";
  if (jobIssues(j).length) return "bad";
  const st = jobState(j.id);
  return st.lastStatus ? (STATUS[st.lastStatus] || {}).dot || "" : "";
}

function pageJobs(kind) {
  const files = kind === "files";
  const ui = S.ui[kind];
  const all = cfg().jobs.filter((j) => (files ? isFiles(j) : !isFiles(j)));
  const newAct = files ? "new-files" : "new-db";
  let html = head(
    files ? "Backup Folder & File" : "Backup Database",
    files ? "Folder aplikasi atau sistem (mis. <span class='mono'>C:\\xampp\\htdocs</span>) dibackup ke arsip ZIP atau salinan mirror." : "Database dibackup otomatis ke file .sql lengkap (struktur + data).",
    `<button class="btn pri" data-act="${newAct}">${I("plus", "s")}Jadwal baru</button>`,
  );
  if (!all.length) {
    return (
      html +
      `<div class="card">${emptyState(
        files ? "folder" : "db",
        files ? "Belum ada backup folder" : "Belum ada backup database",
        files ? "Pilih folder yang ingin diamankan, misalnya folder web di XAMPP, dokumen, atau konfigurasi server." : "Pilih koneksi dan database yang ingin dibackup, lalu tentukan jadwalnya.",
        `<button class="btn pri" data-act="${newAct}">${I("plus", "s")}Buat jadwal</button>`,
      )}</div>`
    );
  }
  const hasIssue = (j) => jobIssues(j).length || ["failed", "partial"].includes(jobState(j.id).lastStatus);
  const q = ui.q.trim().toLowerCase();
  const list = all.filter((j) => {
    if (q && !j.name.toLowerCase().includes(q)) return false;
    if (ui.filter === "active") return j.enabled;
    if (ui.filter === "paused") return !j.enabled;
    if (ui.filter === "issue") return hasIssue(j);
    return true;
  });
  const issues = all.filter(hasIssue).length;
  const active = all.filter((j) => j.enabled).length;
  html += `<div class="toolbar">
    <div class="iw search"><span class="pfx">${I("search", "s")}</span><input class="input" id="q-${kind}" placeholder="Cari jadwal…" value="${esc(ui.q)}" data-bind="ui.${kind}.q"/></div>
    <span class="sp"></span>
    <div class="seg">${[
      ["all", "Semua", all.length],
      ["active", "Aktif", active],
      ["paused", "Dijeda", all.length - active],
      ["issue", "Bermasalah", issues],
    ]
      .map(([v, l, n]) => `<button class="${ui.filter === v ? "on" : ""}" data-act="filter" data-kind="${kind}" data-v="${v}">${l}<span class="cnt">${n}</span></button>`)
      .join("")}</div>
  </div>`;
  html += `<div class="card"><div class="tbl">
    <div class="tr head jobs-grid"><div class="pl">Nama</div><div>Jadwal & tujuan</div><div>Berikutnya</div><div class="c-last">Terakhir</div><div class="r">Aksi</div></div>
    ${list.map(jobRow).join("") || `<div class="empty sm"><p>Tidak ada jadwal yang cocok.</p></div>`}
  </div></div>`;
  return html;
}

function jobSub(j) {
  if (isFiles(j)) return `${(j.sources || []).length} folder<span class="sep">·</span>${j.mode === "mirror" ? "Mirror" : "Arsip ZIP"}`;
  const c = connById(j.connectionId);
  const d = j.databases || {};
  const dbs = d.mode === "all" ? "semua database" : (d.list || []).length === 1 ? d.list[0] : `${(d.list || []).length} database`;
  return `${c ? esc(c.name) : '<span style="color:var(--red)">koneksi terhapus</span>'}<span class="sep">·</span>${esc(dbs)}`;
}

function jobRow(j) {
  const st = jobState(j.id);
  const run = runningOf(j.id);
  const pend = isPending(j.id);
  const issues = jobIssues(j);
  const last = lastRunOf(j.id);
  const desc = Sched.describe(j.schedule);

  const next = !j.enabled
    ? cell(`<span class="muted">Dijeda</span>`, "tidak terjadwal")
    : st.retryAt && !run && !pend
      ? cell(`<span class="num" style="color:var(--amber)">${fmtDayTime(st.retryAt)}</span>`, `coba ulang ke-${st.retryAttempt || 1}`)
      : st.nextRunAt
      ? cell(`<span class="num">${fmtDayTime(st.nextRunAt)}</span>`, rel(st.nextRunAt))
      : cell(`<span class="muted">Selesai</span>`, "jadwal sekali sudah jalan");
  const lastCell = st.lastRunAt
    ? cell(badge(st.lastStatus), `${rel(st.lastRunAt)}${last && last.totalBytes ? `<span class="sep">·</span>${fmtBytes(last.totalBytes)}` : ""}`, "c-last")
    : cell(`<span class="muted">Belum pernah</span>`, "jalankan untuk menguji", "c-last");
  return `
    <div class="tr body jobs-grid ${j.enabled ? "" : "off"}" data-act="edit-job" data-id="${j.id}" data-key="${j.id}">
      <div class="name"><span class="dot ${jobStatusDot(j)}"></span>
        <div class="trunc"><div class="t trunc">${esc(j.name)}${issues.length ? ` <span class="warn-ic" title="${esc(issues.map((x) => x.error).join("\n"))}">${I("alert", "xs")}</span>` : ""}</div><div class="s trunc">${jobSub(j)}</div></div></div>
      ${cell(esc(desc), `→ ${j.targetId ? `${esc(targetName(j.targetId))}<span class="sep">·</span>` : ""}<span class="mono">${esc(shortPath(j.destination))}</span>`, "", `${desc}\nTujuan: ${destLabel(j)}`)}
      ${next}
      ${lastCell}
      <div class="acts">
        ${run ? `<button class="btn xs danger" data-act="cancel-job" data-id="${j.id}">${I("stop", "xs")}Stop</button>` : pend ? `<span class="badge info">Antre</span>` : `<button class="btn xs" data-act="run-job" data-id="${j.id}" title="Jalankan backup sekarang">${I("play", "xs")}Jalankan</button>`}
        <label class="sw" title="${j.enabled ? "Aktif — klik untuk menjeda" : "Dijeda — klik untuk mengaktifkan"}" data-act="noop"><input type="checkbox" data-act="toggle-job" data-id="${j.id}" ${j.enabled ? "checked" : ""}/><span></span></label>
        <button class="btn xs icon ghost" data-act="job-menu" data-id="${j.id}" data-pop-anchor="1" title="Lainnya">${I("more", "s")}</button>
      </div>
      ${run ? progressRow(j, run) : ""}
    </div>`;
}

Object.assign(ACTIONS, {
  "new-db"() {
    if (!cfg().connections.length) {
      toast("Tambahkan koneksi database terlebih dahulu.", "info");
      openConnModal(null, () => openDbWizard(null));
      return;
    }
    openDbWizard(null);
  },
  "new-files": () => openFilesWizard(null),
  "edit-job"(el) {
    const j = jobById(el.dataset.id);
    if (j) (isFiles(j) ? openFilesWizard : openDbWizard)(j);
  },
  filter(el) {
    S.ui[el.dataset.kind].filter = el.dataset.v;
    render();
  },
  async "run-job"(el) {
    await api.runJob(el.dataset.id);
    toast("Backup dimulai", "info");
    setTimeout(refresh, 400);
  },
  async "cancel-job"(el) {
    if (await confirmBox({ title: "Hentikan backup?", message: "Proses yang sedang berjalan dihentikan dan file yang belum selesai dihapus.", okText: "Hentikan", danger: true })) {
      await api.cancelJob(el.dataset.id);
      toast("Menghentikan backup…", "info");
    }
  },
  "job-menu"(el) {
    const j = jobById(el.dataset.id);
    const wiz = isFiles(j) ? openFilesWizard : openDbWizard;
    openPop(el, {
      type: "menu",
      items: [
        { icon: "play", label: "Jalankan sekarang", run: () => ACTIONS["run-job"]({ dataset: { id: j.id } }) },
        { icon: "edit", label: "Ubah jadwal", run: () => wiz(j) },
        { icon: "copy", label: "Duplikat", run: () => wiz(j, { duplicate: true }) },
        { icon: "folder", label: "Buka folder backup", run: () => api.openPath(j.destination) },
        {
          icon: "history",
          label: "Lihat riwayat",
          run: () => {
            S.ui.hist = { q: "", job: j.id, status: "" };
            go("history");
          },
        },
        "-",
        { icon: "trash", label: "Hapus jadwal", danger: true, run: () => ACTIONS["del-job"]({ dataset: { id: j.id } }) },
      ],
    });
  },
  async "del-job"(el) {
    const j = jobById(el.dataset.id);
    if (!(await confirmBox({ title: "Hapus jadwal?", message: `Jadwal <b>${esc(j.name)}</b> dihapus. File backup yang sudah ada <b>tidak</b> ikut terhapus.`, okText: "Hapus", danger: true }))) return;
    await api.deleteJob(j.id);
    toast("Jadwal dihapus");
    refresh();
  },
});

Object.assign(CHANGE_FN, {
  async "toggle-job"(el) {
    await api.setJobEnabled({ id: el.dataset.id, enabled: el.checked });
    toast(el.checked ? "Jadwal diaktifkan" : "Jadwal dijeda", "info");
    refresh();
  },
});
