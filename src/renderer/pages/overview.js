"use strict";
// Halaman Ringkasan: metrik, checklist Mulai cepat, jadwal berikutnya, aktivitas.
/* global api, S, $, esc, I, render, refresh, toast, go, cfg, settings, ACTIONS, CHANGE_FN */

// ====================================================================
// Ringkasan
// ====================================================================
function pageOverview() {
  const jobs = cfg().jobs;
  const weekAgo = Date.now() - 7 * 86400e3;
  const week = S.history.filter((h) => new Date(h.startedAt).getTime() >= weekAgo);
  const ok = week.filter((h) => h.status === "success").length;
  const bad = week.filter((h) => h.status === "failed" || h.status === "partial").length;
  const bytes = week.reduce((a, h) => a + (h.totalBytes || 0), 0);
  const active = jobs.filter((j) => j.enabled).length;

  let html = head(
    "Ringkasan",
    "Status semua backup database dan folder Anda.",
    `<button class="btn" data-act="new-files">${I("folder", "s")}Backup folder</button><button class="btn pri" data-act="new-db">${I("plus", "s")}Backup database</button>`,
  );

  if (!engineLock()) {
    html += `<div class="callout warn">${I("alert")}<div class="grow"><b>Scheduler tidak aktif.</b> Backup terjadwal tidak akan berjalan sampai Baseup atau Service Windows aktif.</div><button class="btn xs" data-act="nav" data-id="settings">Atur layanan</button></div>`;
  }
  const probs = healthProblems();
  if (probs.length) {
    html += `<div class="callout bad">${I("alert")}<div class="grow"><b>${probs.length} masalah terdeteksi</b>
      <ul>${probs.slice(0, 5).map((p) => `<li><span class="muted">${esc(p.label)}:</span> ${esc(p.error)}</li>`).join("")}</ul></div>
      <button class="btn xs" data-act="check-health">${I("refresh", "xs")}Periksa ulang</button></div>`;
  }

  html += quickStart();

  html += `<div class="card metrics">
    ${metric("Jadwal aktif", `${active}<small> / ${jobs.length}</small>`)}
    ${metric("Berhasil · 7 hari", ok)}
    ${metric("Gagal · 7 hari", bad, bad ? "var(--red)" : "")}
    ${metric("Data dibackup · 7 hari", fmtBytes(bytes))}
  </div>`;

  const upcoming = jobs
    .map((j) => ({ j, st: jobState(j.id), run: runningOf(j.id), pend: isPending(j.id) }))
    .filter((x) => x.run || x.pend || (x.j.enabled && x.st.nextRunAt))
    .sort((a, b) => (b.run ? 1 : 0) - (a.run ? 1 : 0) || (b.pend ? 1 : 0) - (a.pend ? 1 : 0) || new Date(a.st.nextRunAt) - new Date(b.st.nextRunAt))
    .slice(0, 6);
  const up = upcoming.length
    ? upcoming
        .map(
          ({ j, st, run, pend }) => `
        <div class="li click" data-act="open-job" data-id="${j.id}" data-key="${j.id}">
          <div class="ico-box">${I(isFiles(j) ? "folder" : "db", "s")}</div>
          <div class="grow"><div class="t trunc">${esc(j.name)}</div><div class="s trunc">${run ? esc(progressText(run, j)) : esc(Sched.describe(j.schedule))}</div></div>
          <div class="r">${run ? `<span class="badge running">${progressPct(run)}</span>` : pend ? `<span class="badge info">Antre</span>` : `<div class="num">${fmtDayTime(st.nextRunAt)}</div><div class="muted">${rel(st.nextRunAt)}</div>`}</div>
        </div>`,
        )
        .join("")
    : `<div class="empty sm"><p>Belum ada jadwal aktif.</p></div>`;

  const recent = S.history.slice(0, 6);
  const act = recent.length
    ? recent
        .map(
          (h) => `
        <div class="li click" data-act="open-run" data-id="${h.id}" data-key="${h.id}">
          <span class="dot ${(STATUS[h.status] || {}).dot || ""}"></span>
          <div class="grow"><div class="t trunc">${esc(h.jobName)}</div><div class="s trunc">${h.status === "failed" ? esc(h.error || "Gagal") : `${(h.files || []).length} ${h.kind === "files" ? "item" : "database"} · ${fmtBytes(h.totalBytes)} · ${fmtDur(h.durationMs)}`}</div></div>
          <div class="r muted">${rel(h.finishedAt)}</div>
        </div>`,
        )
        .join("")
    : `<div class="empty sm"><p>Riwayat backup akan muncul di sini.</p></div>`;

  html += `<div class="grid2" style="margin-bottom:16px">
    <div class="card"><div class="card-h"><h3>Berikutnya</h3><button class="btn xs ghost" data-act="nav" data-id="db">Semua jadwal ${I("right", "xs")}</button></div><div class="list">${up}</div></div>
    <div class="card"><div class="card-h"><h3>Terbaru</h3><button class="btn xs ghost" data-act="nav" data-id="history">Riwayat ${I("right", "xs")}</button></div><div class="list">${act}</div></div>
  </div>`;
  html += activityCard();
  return html;
}
// Checklist "Mulai cepat": tampil sampai backup pertama berhasil (atau ditutup).
function quickStart() {
  const c = cfg();
  const jobs = c.jobs;
  if (settings().checklistHidden) return "";
  const first = jobs.find((j) => j.enabled) || jobs[0];
  const items = [
    { t: "Tambah sumber data", s: "Koneksi database, atau langsung backup folder", done: c.connections.length > 0 || jobs.some(isFiles), cta: `<button class="btn xs pri" data-act="new-conn">${I("plus", "xs")}Tambah koneksi</button>` },
    { t: "Pilih lokasi simpan", s: "Bawaannya komputer ini; bisa server kantor atau cloud", done: (c.targets || []).length > 0 || jobs.length > 0, cta: `<button class="btn xs pri" data-act="nav" data-id="targets">Atur lokasi</button>` },
    { t: "Buat jadwal backup", s: "Harian, mingguan, bulanan, atau interval", done: jobs.length > 0, cta: `<button class="btn xs pri" data-act="new-db">${I("db", "xs")}Database</button><button class="btn xs" data-act="new-files">${I("folder", "xs")}Folder</button>` },
    { t: "Backup pertama berhasil", s: "Jalankan sekarang untuk memastikan semuanya beres", done: S.history.some((h) => h.status === "success"), cta: first ? `<button class="btn xs pri" data-act="run-job" data-id="${first.id}">${I("play", "xs")}Jalankan sekarang</button>` : "" },
  ];
  const n = items.filter((x) => x.done).length;
  if (n === items.length) return "";
  const cur = items.findIndex((x) => !x.done);
  return `<div class="card onboard" data-key="quickstart">
    <div class="l"><div class="qs-k">Mulai cepat</div><h2>${n ? "Tinggal sedikit lagi" : "Mulai lindungi data Anda"}</h2>
      <p>Baseup mem-backup database dan folder secara otomatis sesuai jadwal, lalu menyimpannya ke komputer ini, server, atau cloud.</p>
      <div class="qs-bar"><span style="width:${(n / items.length) * 100}%"></span></div><div class="qs-n">${n} dari ${items.length} langkah selesai</div>
      <div class="ig" style="margin-top:14px"><button class="btn sm" data-act="tour">${I("compass", "xs")}Lihat tur</button><button class="btn sm ghost" data-act="qs-hide">Sembunyikan</button></div></div>
    <div class="r">${items
      .map(
        (x, k) => `<div class="step ${x.done ? "done" : ""} ${k === cur ? "cur" : ""}"><div class="n">${x.done ? I("check", "xs") : k + 1}</div><div class="grow"><b>${x.t}</b><small>${x.s}</small>${k === cur && x.cta ? `<div class="ig qs-cta">${x.cta}</div>` : ""}</div></div>`,
      )
      .join("")}</div></div>`;
}
const metric = (l, v, color = "") => `<div class="metric"><div class="l">${l}</div><div class="v" ${color ? `style="color:${color}"` : ""}>${v}</div></div>`;

function activityCard() {
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    days.push({ d, ok: 0, bad: 0 });
  }
  for (const h of S.history) {
    const t = new Date(h.startedAt);
    t.setHours(0, 0, 0, 0);
    const day = days.find((x) => x.d.getTime() === t.getTime());
    if (!day) continue;
    if (h.status === "success") day.ok++;
    else if (h.status === "failed" || h.status === "partial") day.bad++;
  }
  const max = Math.max(1, ...days.map((d) => d.ok + d.bad));
  const total = days.reduce((a, d) => a + d.ok + d.bad, 0);
  return `<div class="card"><div class="card-h"><h3>Aktivitas 14 hari</h3><span class="muted num">${total} proses backup</span></div>
    <div class="card-b"><div class="spark">${days
      .map(
        (d) => `
      <div class="b" title="${d.d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" })}: ${d.ok} berhasil, ${d.bad} gagal">
        ${d.ok + d.bad ? `<i class="ok" style="height:${(d.ok / max) * 100}%"></i><i class="bad" style="height:${(d.bad / max) * 100}%"></i>` : `<i class="none"></i>`}
      </div>`,
      )
      .join("")}</div>
      <div class="spark-x"><span>${days[0].d.toLocaleDateString("id-ID", { day: "numeric", month: "short" })}</span><span>Hari ini</span></div></div></div>`;
}

Object.assign(ACTIONS, {
  async "qs-hide"() {
    await api.saveSettings({ checklistHidden: true });
    toast("Checklist disembunyikan. Tur tetap bisa dibuka lewat tombol ? di atas.", "info");
    refresh();
  },
  "open-job"(el) {
    const j = jobById(el.dataset.id);
    if (j) go(isFiles(j) ? "files" : "db");
  },
  "open-run"(el) {
    S.ui.expanded[el.dataset.id] = true;
    go("history");
  },
});
