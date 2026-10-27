"use strict";
/* global api, BaseUpSchedule, $, esc, I, morph, fmtBytes, fmtNum, fmtDate, fmtDayTime, rel, fmtDur, setPath, fromLocalInput,
   openConnModal, openDbWizard, openFilesWizard, confirmBox, renderModal, topModal, closeModal */
const Sched = window.BaseUpSchedule;

// ====================================================================
// State
// ====================================================================
const S = {
  page: "overview",
  snap: null,
  history: [],
  events: [],
  tools: null,
  service: null,
  modals: [],
  pop: null,
  ui: {
    db: { q: "", filter: "all" },
    files: { q: "", filter: "all" },
    hist: { q: "", job: "", status: "" },
    expanded: {},
  },
  seenAt: Number(localStorage.getItem("baseup.seenAt") || 0),
};

const TYPE_LABEL = { mysql: "MySQL / MariaDB", postgres: "PostgreSQL", sqlite: "SQLite" };
const STATUS = {
  success: { label: "Berhasil", dot: "ok" },
  failed: { label: "Gagal", dot: "bad" },
  partial: { label: "Sebagian", dot: "warn" },
  cancelled: { label: "Dibatalkan", dot: "" },
  running: { label: "Berjalan", dot: "run" },
};

const cfg = () => S.snap.config;
const settings = () => S.snap.config.settings;
const connById = (id) => cfg().connections.find((c) => c.id === id);
const jobById = (id) => cfg().jobs.find((j) => j.id === id);
const jobState = (id) => (S.snap.state || {})[id] || {};
const runningOf = (id) => ((S.snap.status && S.snap.status.running) || {})[id];
const isPending = (id) => ((S.snap.status && S.snap.status.pending) || []).includes(id);
const healthItems = () => (S.snap.health && S.snap.health.items) || {};
const isFiles = (j) => j.kind === "files";

function engineLock() {
  const lock = S.snap.lock;
  return lock && Date.now() - lock.at < 25000 ? lock : null;
}

function jobIssues(job) {
  const h = healthItems();
  const keys = isFiles(job) ? [`src:${job.id}`, `dest:${job.id}`] : [`conn:${job.connectionId}`, `dest:${job.id}`];
  return keys.map((k) => h[k]).filter((x) => x && !x.ok);
}
const healthProblems = () => Object.values(healthItems()).filter((x) => !x.ok);

const badge = (st) => `<span class="badge ${esc(st)}">${(STATUS[st] || { label: st }).label}</span>`;

// ====================================================================
// Data
// ====================================================================
async function refresh() {
  try {
    S.snap = await api.snapshot();
  } catch (e) {
    console.error(e);
    return;
  }
  render();
}
async function loadHistory() {
  try {
    S.history = await api.history({ limit: 1000 });
  } catch {}
}
async function loadEvents() {
  try {
    S.events = await api.events({ limit: 60 });
  } catch {}
}

// ====================================================================
// Theme
// ====================================================================
const mq = window.matchMedia("(prefers-color-scheme: dark)");
let lastDark = null;
function applyTheme() {
  const t = (S.snap && settings().theme) || "system";
  const dark = t === "dark" || (t === "system" && mq.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  if (dark !== lastDark) {
    lastDark = dark;
    api.setTitleBar({ dark }).catch(() => {});
  }
}
mq.addEventListener("change", () => render());

// ====================================================================
// Toast / popover / menu
// ====================================================================
function toast(msg, kind = "ok") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.innerHTML = `${I(kind === "err" ? "alert" : kind === "info" ? "info" : "ok")}<span>${esc(msg)}</span>`;
  $("#toasts").appendChild(el);
  const life = kind === "err" ? 5000 : 2600;
  setTimeout(() => el.classList.add("out"), life);
  setTimeout(() => el.remove(), life + 300);
}

function openPop(anchor, pop) {
  const r = anchor.getBoundingClientRect();
  S.pop = { ...pop, anchor: { left: r.left, right: r.right, top: r.top, bottom: r.bottom } };
  renderPop();
}
function closePop() {
  if (!S.pop) return;
  S.pop = null;
  renderPop();
}
function renderPop() {
  const root = $("#pop-root");
  if (!S.pop) {
    root.innerHTML = "";
    return;
  }
  const p = S.pop;
  const html =
    p.type === "notif"
      ? notifHtml()
      : `<div class="menu">${p.items.map((it, i) => (it === "-" ? "<hr/>" : `<button data-act="menu-item" data-i="${i}" class="${it.danger ? "danger" : ""}">${I(it.icon, "s")}${esc(it.label)}</button>`)).join("")}</div>`;
  morph(root, `<div class="pop" id="pop" data-key="${p.type}">${html}</div>`);
  const el = $("#pop");
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, p.anchor.right - w)) + "px";
  el.style.top = (p.anchor.bottom + h + 8 > window.innerHeight ? p.anchor.top - h - 6 : p.anchor.bottom + 6) + "px";
}
document.addEventListener("mousedown", (e) => {
  if (S.pop && !e.target.closest("#pop") && !e.target.closest("[data-pop-anchor]")) closePop();
});

function unreadCount() {
  return S.events.filter((e) => new Date(e.at).getTime() > S.seenAt).length;
}
function notifHtml() {
  const evs = S.events.slice(0, 40);
  const icon = { success: "ok", error: "fail", warning: "alert", info: "info" };
  const prevSeen = S.pop.prevSeen || 0;
  return `<div class="notif">
    <div class="nh"><b>Notifikasi</b>${evs.length ? `<button class="btn xs ghost" data-act="notif-clear">Bersihkan</button>` : ""}</div>
    <div class="nl">${
      evs.length
        ? evs
            .map(
              (e) => `
          <div class="ni ${new Date(e.at).getTime() > prevSeen ? "unread" : ""}" data-key="${e.id}">
            <div class="ic ${e.level}">${I(icon[e.level] || "info", "s")}</div>
            <div class="grow" style="min-width:0">
              <div class="t">${esc(e.title)}</div>
              ${e.body ? `<div class="b">${esc(e.body)}</div>` : ""}
              <div class="a">${fmtDate(e.at)} · ${rel(e.at)}</div>
            </div>
          </div>`,
            )
            .join("")
        : `<div class="empty sm"><div class="art">${I("bell")}</div><h3>Belum ada notifikasi</h3><p>Hasil backup dan masalah koneksi akan muncul di sini.</p></div>`
    }</div></div>`;
}

// ====================================================================
// Shell
// ====================================================================
const NAV = [
  { id: "overview", label: "Ringkasan", icon: "home" },
  { sec: "Backup" },
  { id: "db", label: "Database", icon: "db", count: () => cfg().jobs.filter((j) => !isFiles(j)).length },
  { id: "files", label: "Folder & File", icon: "folder", count: () => cfg().jobs.filter(isFiles).length },
  { sec: "Koneksi" },
  { id: "connections", label: "Sumber database", icon: "plug", count: () => cfg().connections.length, alert: () => healthProblems().some((h) => h.kind === "connection") },
  { id: "targets", label: "Lokasi simpan", icon: "hdd", count: () => (cfg().targets || []).length + 1, alert: () => healthProblems().some((h) => h.kind === "destination") },
  { sec: "Aktivitas" },
  { id: "history", label: "Riwayat", icon: "history" },
];
const PAGE_TITLE = { overview: "Ringkasan", db: "Backup Database", files: "Backup Folder & File", connections: "Sumber database", targets: "Lokasi simpan", history: "Riwayat", settings: "Pengaturan" };

function navHtml() {
  return NAV.map((n) => {
    if (n.sec) return `<div class="sec">${n.sec}</div>`;
    const alert = n.alert && n.alert();
    const c = n.count ? n.count() : 0;
    return `<button class="${S.page === n.id ? "on" : ""}" data-act="nav" data-id="${n.id}">${I(n.icon)}<span>${n.label}</span>${alert ? `<span class="alert-dot" title="Ada masalah"></span>` : c ? `<span class="cnt">${c}</span>` : ""}</button>`;
  }).join("");
}

function footHtml() {
  const lock = engineLock();
  const running = Object.keys((S.snap.status && S.snap.status.running) || {}).length;
  let dot = "bad";
  let t = "Scheduler tidak aktif";
  let s = "Buka pengaturan layanan";
  if (lock) {
    dot = running ? "run" : "ok";
    t = running ? `${running} backup berjalan` : "Scheduler aktif";
    s = lock.mode === "agent" ? "Service Windows" : S.snap.isOwner ? "Aplikasi · system tray" : "Proses lain";
  }
  return `
    <div class="engine" data-act="nav" data-id="settings" title="Status scheduler"><span class="dot ${dot}"></span><div class="grow"><div class="t">${t}</div><div class="s">${s}</div></div></div>
    <div class="nav" style="padding:0;overflow:visible"><button class="${S.page === "settings" ? "on" : ""}" data-act="nav" data-id="settings">${I("settings")}<span>Pengaturan</span></button></div>`;
}

function topbarHtml() {
  const unread = unreadCount();
  return `
    <div class="crumb"><span>BaseUp</span><span class="sl">/</span><b>${PAGE_TITLE[S.page]}</b></div>
    <span class="sp"></span>
    <button class="btn sm icon ghost nodrag" title="Periksa koneksi & folder sekarang" data-act="check-health">${I("activity", "s")}</button>
    <button class="btn sm icon ghost nodrag bell" title="Notifikasi" data-act="notif" data-pop-anchor="1">${I("bell", "s")}${unread ? `<span class="cnt">${unread > 9 ? "9+" : unread}</span>` : ""}</button>`;
}

const PAGES = {
  overview: pageOverview,
  db: () => pageJobs("db"),
  files: () => pageJobs("files"),
  connections: pageConnections,
  targets: pageTargets,
  history: pageHistory,
  settings: pageSettings,
};

function render() {
  if (!S.snap) return;
  applyTheme();
  morph($("#nav"), navHtml());
  morph($("#side-foot"), footHtml());
  morph($("#topbar"), topbarHtml());
  morph($("#content"), `<div class="page" data-key="${S.page}">${PAGES[S.page]()}</div>`);
  renderModal();
  if (S.pop) renderPop();
}

function go(page) {
  if (S.page !== page) {
    S.page = page;
    $("#content").scrollTop = 0;
  }
  closePop();
  render();
  if (page === "settings") loadSettingsExtras();
}

// Header halaman; setiap halaman punya tombol "Muat ulang" untuk sinkronisasi perubahan.
const head = (title, desc, acts = "") =>
  `<div class="page-h"><div><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ""}</div><div class="acts"><button class="btn icon ${S.reloading ? "spinning" : ""}" data-act="reload-all" title="Muat ulang data & periksa status (F5)">${I("refresh", "s")}</button>${acts}</div></div>`;
const emptyState = (icon, t, s, cta = "") => `<div class="empty"><div class="art">${I(icon)}</div><h3>${t}</h3><p>${s}</p>${cta}</div>`;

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
    html += `<div class="callout warn">${I("alert")}<div class="grow"><b>Scheduler tidak aktif.</b> Backup terjadwal tidak akan berjalan sampai BaseUp atau Service Windows aktif.</div><button class="btn xs" data-act="nav" data-id="settings">Atur layanan</button></div>`;
  }
  const probs = healthProblems();
  if (probs.length) {
    html += `<div class="callout bad">${I("alert")}<div class="grow"><b>${probs.length} masalah terdeteksi</b>
      <ul>${probs.slice(0, 5).map((p) => `<li><span class="muted">${esc(p.label)}:</span> ${esc(p.error)}</li>`).join("")}</ul></div>
      <button class="btn xs" data-act="check-health">${I("refresh", "xs")}Periksa ulang</button></div>`;
  }

  if (!jobs.length) {
    const conns = cfg().connections.length;
    html += `<div class="card onboard">
      <div class="l"><h2>Mulai lindungi data Anda</h2>
        <p>BaseUp mem-backup database (MySQL, MariaDB, PostgreSQL, SQLite) dan folder aplikasi secara otomatis sesuai jadwal, dan tetap berjalan di latar belakang.</p>
        <div class="ig"><button class="btn pri" data-act="new-db">${I("db", "s")}Backup database</button><button class="btn" data-act="new-files">${I("folder", "s")}Backup folder</button></div></div>
      <div class="r">
        ${step(1, "Tambah sumber", "Koneksi database atau folder", conns > 0)}
        ${step(2, "Atur jadwal", "Harian, mingguan, bulanan, atau interval", false)}
        ${step(3, "Selesai", "Backup berjalan otomatis + notifikasi", false)}
      </div></div>`;
  }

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
const step = (n, t, s, done) => `<div class="step ${done ? "done" : ""}"><div class="n">${done ? I("check", "xs") : n}</div><div><b>${t}</b><small>${s}</small></div></div>`;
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

// ====================================================================
// Progress
// ====================================================================
function progressFrac(p) {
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
  if (p.phase === "upload") {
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
    ? cell(`<span class="muted">Dijeda</span>`, "aktifkan untuk menjadwalkan")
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

// ====================================================================
// Koneksi
// ====================================================================
function pageConnections() {
  let html = head("Koneksi", "Server dan file database yang bisa dibackup. Password disimpan terenkripsi.", `<button class="btn pri" data-act="new-conn">${I("plus", "s")}Koneksi baru</button>`);
  const list = cfg().connections;
  if (!list.length) return html + `<div class="card">${emptyState("plug", "Belum ada koneksi", "Tambahkan server MySQL/MariaDB, PostgreSQL, atau file/folder SQLite.", `<button class="btn pri" data-act="new-conn">${I("plus", "s")}Tambah koneksi</button>`)}</div>`;
  const h = healthItems();
  html += `<div class="card"><div class="tbl">
    <div class="tr head conn-grid"><div class="pl">Nama</div><div>Tipe</div><div>Status</div><div class="c-use">Dipakai oleh</div><div class="r">Aksi</div></div>
    ${list
      .map((c) => {
        const used = cfg().jobs.filter((j) => j.connectionId === c.id);
        const watched = used.some((j) => j.enabled);
        const hs = h[`conn:${c.id}`];
        const status = !hs
          ? cell(`<span class="state"><span class="dot"></span>${watched ? "Belum diperiksa" : "Tidak dipantau"}</span>`, watched ? "menunggu pemeriksaan" : "tidak ada jadwal aktif")
          : hs.ok
            ? cell(`<span class="state"><span class="dot ok"></span>Terhubung</span>`, `diperiksa ${rel(hs.checkedAt)}`)
            : cell(`<span class="state" style="color:var(--red)"><span class="dot bad"></span>Error</span>`, esc(hs.error), "", hs.error);
        const where = c.type === "sqlite" ? shortPath(c.path) : `${c.user}@${c.host}:${c.port}`;
        const typeSub = c.type === "sqlite" ? "berbasis file" : c.ssl ? "SSL aktif" : "tanpa SSL";
        const names = used.map((j) => j.name);
        return `<div class="tr body conn-grid" data-act="edit-conn" data-id="${c.id}" data-key="${c.id}">
        <div class="name"><div class="ico-box">${I(c.type === "sqlite" ? "file" : "server", "s")}</div><div class="trunc"><div class="t trunc">${esc(c.name)}</div><div class="s trunc mono" title="${esc(where)}">${esc(where)}</div></div></div>
        ${cell(TYPE_LABEL[c.type], typeSub)}
        ${status}
        ${used.length ? cell(`${used.length} jadwal`, esc(names.join(", ")), "c-use", names.join("\n")) : cell(`<span class="muted">—</span>`, "belum dipakai", "c-use")}
        <div class="acts">
          <button class="btn xs" data-act="test-conn" data-id="${c.id}">${I("zap", "xs")}Tes</button>
          <button class="btn xs icon ghost" data-act="del-conn" data-id="${c.id}" title="Hapus">${I("trash", "s")}</button>
        </div></div>`;
      })
      .join("")}
  </div></div>`;
  return html;
}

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
    resultSub = files.length === 1 ? (okN ? "1 file .sql" : "gagal") : esc(files.map((x) => x.name || x.db).join(", "));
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
  const sizeSub = h.sourceBytes && !mirror && h.totalBytes ? `dari ${fmtBytes(h.sourceBytes)}` : mirror ? "total sumber" : files.some((x) => /\.gz$/i.test(x.path || "")) ? "terkompres .gz" : "teks .sql";
  const fin = h.finishedAt ? new Date(h.finishedAt) : null;
  return `<div class="tr body hist-grid ${open ? "open" : ""}" data-act="hist-row" data-id="${h.id}" data-key="${h.id}">
    <div class="chev">${I("right", "s")}</div>
    ${cell(`<span class="num">${fmtDate(h.startedAt)}</span>`, h.trigger === "manual" ? "Manual" : "Terjadwal")}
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
  const lines = files.map((x) => {
    const meta = [x.ok ? fmtBytes(x.size) : "gagal"];
    if (x.durationMs != null) meta.push(fmtDur(x.durationMs));
    if (x.fileCount != null) meta.push(`${fmtNum(x.fileCount)} file`);
    if (x.copied != null) meta.push(`${fmtNum(x.copied)} disalin`, `${fmtNum(x.unchanged)} tidak berubah`);
    if (x.deleted) meta.push(`${fmtNum(x.deleted)} dihapus`);
    if (x.skipped) meta.push(`${fmtNum(x.skipped)} dilewati`);
    if (x.removed && x.removed.length) meta.push(`${x.removed.length} backup lama dihapus (retensi)`);
    return `<div class="fl">
      <span class="fl-ic" style="color:${x.ok ? "var(--green)" : "var(--red)"}">${I(x.ok ? "ok" : "fail", "s")}</span>
      <div class="grow">
        <div class="trunc"><b>${esc(x.name || x.db)}</b><span class="muted">${meta.map((m) => `<span class="sep">·</span>${m}`).join("")}</span></div>
        ${x.ok ? `<div class="p mono trunc sel" title="${esc(x.path)}">${esc(x.path)}</div>` : `<div class="errtxt">${esc(x.error)}</div>`}
      </div>
      ${x.ok ? `<button class="btn xs" data-act="show-file" data-path="${esc(x.path)}">${I("folder", "xs")}Buka lokasi</button>` : ""}
    </div>`;
  });
  return `<div class="detail" data-key="d-${h.id}" data-act="noop">
    ${h.error && !files.length ? `<div class="errtxt">${esc(h.error)}</div>` : ""}
    ${lines.join("")}
    ${h.warnCount ? `<div class="warnbox"><b>${fmtNum(h.warnCount)} file dilewati</b> (biasanya sedang dipakai program lain):<ul class="mono">${(h.warnings || []).slice(0, 50).map((w) => `<li>${esc(w)}</li>`).join("")}</ul>${h.warnCount > 50 ? `<div class="muted">…dan ${fmtNum(h.warnCount - 50)} lainnya</div>` : ""}</div>` : ""}
  </div>`;
}

// ====================================================================
// Pengaturan
// ====================================================================
async function loadSettingsExtras() {
  try {
    S.tools = await api.detectTools();
  } catch {}
  try {
    S.service = await api.serviceStatus();
  } catch {}
  render();
}

const opt = (key, t, s, on) => `<div class="opt"><div class="grow"><div class="t">${t}</div><div class="s">${s}</div></div><label class="sw"><input type="checkbox" data-act="set-toggle" data-key="${key}" ${on ? "checked" : ""}/><span></span></label></div>`;

function pageSettings() {
  const s = settings();
  const lock = engineLock();
  const svc = S.service;
  const agentOn = lock && lock.mode === "agent";
  const trayOn = lock && lock.mode === "desktop";
  const tools = S.tools || {};
  // Service dianggap terpasang bila task terdeteksi ATAU agent-nya sedang berjalan.
  const svcInstalled = !!(svc && svc.installed) || !!agentOn;
  const spin = `<span class="muted"><span class="spin" style="width:12px;height:12px;vertical-align:-2px"></span> Memeriksa…</span>`;
  const svcBtns =
    !svc && !agentOn
      ? spin
      : svc && !svc.supported
        ? `<span class="muted">Hanya tersedia di Windows</span>`
        : svcInstalled
          ? `<div class="ig"><button class="btn sm" data-act="svc-restart">${I("refresh", "xs")}Restart</button><button class="btn sm danger" data-act="svc-uninstall">Copot service</button></div>`
          : `<button class="btn sm pri" data-act="svc-install">${I("shield", "xs")}Pasang service</button>`;
  const trayBtn = svcInstalled ? `<button class="btn sm" data-act="svc-uninstall">${I("layers", "xs")}Beralih ke mode tray</button>` : "";

  return (
    head("Pengaturan", "Atur cara BaseUp berjalan, notifikasi, dan tampilan.") +
    `<div class="card set"><div class="card-b">
      <h3>Layanan latar belakang</h3>
      <p class="d">Scheduler berjalan terpisah dari jendela, jadi menutup jendela tidak menghentikan backup. Hanya satu mode yang aktif pada satu waktu.</p>
      <div class="modes">
        <div class="mode ${trayOn ? "on" : ""}"><div class="h">${I("layers", "s")}Mode tray${trayOn ? `<span class="badge success">Aktif</span>` : ""}</div>
          <p>Berjalan di system tray dan otomatis aktif saat login Windows. Cocok untuk PC/laptop.</p>${trayBtn}</div>
        <div class="mode ${agentOn ? "on" : ""}"><div class="h">${I("shield", "s")}Service Windows${agentOn ? `<span class="badge success">Aktif</span>` : svcInstalled ? `<span class="badge warning">Tidak berjalan</span>` : ""}</div>
          <p>Berjalan sejak komputer menyala, tanpa login, walau aplikasi ditutup. Cocok untuk server.</p>${svcBtns}</div>
      </div>
      ${agentOn ? `<div class="callout info" style="margin-bottom:12px">${I("info", "s")}<div class="grow">Service berjalan sebagai akun <b>SYSTEM</b>. Untuk menyimpan ke folder di server lain, gunakan <b>Lokasi simpan</b> tipe Network share dengan username & password server.</div></div>` : ""}
      ${opt("startWithWindows", "Jalankan saat Windows login", "BaseUp aktif di system tray setiap kali Anda masuk.", s.startWithWindows)}
      ${opt("closeToTray", "Tombol × menyembunyikan ke tray", "Matikan jika ingin × benar-benar keluar (jadwal berhenti, kecuali service terpasang).", s.closeToTray)}
      ${opt("catchUpMissed", "Jalankan backup yang terlewat", "Jika komputer mati saat jadwal tiba, backup dijalankan begitu BaseUp aktif kembali.", s.catchUpMissed)}
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Notifikasi</h3>
      <p class="d">Notifikasi Windows saat backup selesai, gagal, atau saat koneksi/folder bermasalah.</p>
      <div class="opt"><div class="grow"><div class="t">Tampilkan notifikasi</div><div class="s">Semua event tetap tercatat di ikon lonceng.</div></div>
        <div class="seg">${[
          ["all", "Semua"],
          ["failure", "Hanya masalah"],
          ["none", "Mati"],
        ]
          .map(([v, l]) => `<button class="${s.notify === v ? "on" : ""}" data-act="set-val" data-key="notify" data-v="${v}">${l}</button>`)
          .join("")}</div></div>
      <div class="opt"><div class="grow"><div class="t">Pemeriksaan koneksi & folder</div><div class="s">Cek berkala apakah database bisa dihubungi dan folder bisa diakses, lalu beri tahu bila bermasalah.</div></div>
        <select class="input" style="width:150px" data-act="set-health">${[
          [0, "Mati"],
          [5, "Tiap 5 menit"],
          [10, "Tiap 10 menit"],
          [30, "Tiap 30 menit"],
          [60, "Tiap 1 jam"],
        ]
          .map(([v, l]) => `<option value="${v}" ${Number(s.healthIntervalMin) === v ? "selected" : ""}>${l}</option>`)
          .join("")}</select></div>
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Penyimpanan default</h3>
      <p class="d">Folder tujuan awal untuk jadwal baru.</p>
      <div class="ig"><input class="input mono" value="${esc(s.defaultDestination)}" data-act="set-dest"/><button class="btn" data-act="pick-default-dest">Pilih…</button><button class="btn icon" title="Buka folder" data-act="open-path" data-path="${esc(s.defaultDestination)}">${I("ext", "s")}</button></div>
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Tool eksternal <span class="muted" style="font-weight:400;font-size:12px">opsional</span></h3>
      <p class="d">MySQL/MariaDB dan SQLite tidak butuh tool tambahan. <span class="mono">mysqldump</span> hanya dipakai bila dipilih di jadwal; PostgreSQL butuh <span class="mono">pg_dump</span>.</p>
      ${toolField("mysqldumpPath", "mysqldump", s.mysqldumpPath, tools.mysqldump)}
      ${toolField("pgDumpPath", "pg_dump", s.pgDumpPath, tools.pg_dump)}
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Tampilan</h3>
      <div class="opt"><div class="grow"><div class="t">Tema</div></div>
        <div class="seg">${[
          ["system", "Sistem"],
          ["light", "Terang"],
          ["dark", "Gelap"],
        ]
          .map(([v, l]) => `<button class="${(s.theme || "system") === v ? "on" : ""}" data-act="set-val" data-key="theme" data-v="${v}">${l}</button>`)
          .join("")}</div></div>
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Tentang</h3>
      <div class="opt"><div class="grow"><div class="t">BaseUp <span class="muted num">v${esc(S.snap.version)}</span></div><div class="s">Dibuat oleh <b>basement.</b> · Data aplikasi: <span class="mono sel">${esc(S.snap.dataDir)}</span></div></div>
        <button class="btn sm" data-act="open-path" data-path="${esc(S.snap.dataDir)}">Buka folder data</button></div>
      <div class="opt"><div class="grow"><div class="t">Keluar sepenuhnya</div><div class="s">Menghentikan aplikasi & scheduler di aplikasi ini. Service Windows (bila terpasang) tetap berjalan.</div></div>
        <button class="btn sm danger" data-act="quit-app">${I("power", "xs")}Keluar</button></div>
    </div></div>`
  );
}

function toolField(key, name, val, detected) {
  return `<div class="field"><label class="mono">${name}</label>
    <div class="ig"><input class="input mono" placeholder="${detected ? esc(detected) : "Deteksi otomatis"}" value="${esc(val)}" data-act="set-tool" data-key="${key}"/><button class="btn" data-act="tool-browse" data-key="${key}" data-name="${name}">Pilih…</button></div>
    <div class="hint">${detected ? `<span style="color:var(--green)">●</span> Terdeteksi: <span class="mono">${esc(detected)}</span>` : S.tools ? `<span style="color:var(--amber)">●</span> Belum ditemukan di komputer ini.` : "Memeriksa…"}</div></div>`;
}

// ====================================================================
// Aksi global
// ====================================================================
const ACTIONS = {
  // Muat ulang semua data dari disk, segarkan cache drive, dan periksa ulang koneksi/lokasi.
  async "reload-all"() {
    if (S.reloading) return;
    S.reloading = true;
    render();
    try {
      await api.clearCaches().catch(() => {});
      await api.checkHealth().catch(() => {});
      await Promise.all([loadHistory(), loadEvents(), refresh()]);
      if (S.page === "settings") await loadSettingsExtras();
      // tunggu hasil pemeriksaan kesehatan dari scheduler
      const before = (S.snap.health || {}).checkedAt;
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 500));
        await refresh();
        if ((S.snap.health || {}).checkedAt !== before) break;
      }
      toast("Data & status diperbarui");
    } finally {
      S.reloading = false;
      render();
    }
  },
  noop() {},
  nav: (el) => go(el.dataset.id),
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
  "open-job"(el) {
    const j = jobById(el.dataset.id);
    if (j) go(isFiles(j) ? "files" : "db");
  },
  "open-run"(el) {
    S.ui.expanded[el.dataset.id] = true;
    go("history");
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
  "menu-item"(el) {
    const it = S.pop.items[Number(el.dataset.i)];
    closePop();
    Promise.resolve(it.run()).catch((e) => toast(e.message, "err"));
  },
  async "del-job"(el) {
    const j = jobById(el.dataset.id);
    if (!(await confirmBox({ title: "Hapus jadwal?", message: `Jadwal <b>${esc(j.name)}</b> dihapus. File backup yang sudah ada <b>tidak</b> ikut terhapus.`, okText: "Hapus", danger: true }))) return;
    await api.deleteJob(j.id);
    toast("Jadwal dihapus");
    refresh();
  },
  "new-conn": () => openConnModal(null),
  "edit-conn": (el) => openConnModal(connById(el.dataset.id)),
  async "del-conn"(el) {
    const c = connById(el.dataset.id);
    if (!(await confirmBox({ title: "Hapus koneksi?", message: `Koneksi <b>${esc(c.name)}</b> akan dihapus.`, okText: "Hapus", danger: true }))) return;
    try {
      await api.deleteConnection(c.id);
      toast("Koneksi dihapus");
      refresh();
    } catch (e) {
      toast(e.message, "err");
    }
  },
  async "test-conn"(el) {
    const old = el.innerHTML;
    el.disabled = true;
    el.innerHTML = `<span class="spin" style="width:11px;height:11px"></span>Tes`;
    try {
      const r = await api.testConnection({ id: el.dataset.id });
      toast(`Terhubung · ${r.version} · ${r.ms} ms`);
    } catch (e) {
      toast(e.message, "err");
    }
    el.disabled = false;
    el.innerHTML = old;
  },
  "hist-row"(el) {
    const id = el.dataset.id;
    S.ui.expanded[id] = !S.ui.expanded[id];
    render();
  },
  "show-file": (el) => api.showItem(el.dataset.path),
  "open-path": (el) => api.openPath(el.dataset.path),
  async "clear-history"() {
    if (!(await confirmBox({ title: "Bersihkan riwayat?", message: "Semua catatan riwayat dihapus. File backup tidak terpengaruh.", okText: "Bersihkan", danger: true }))) return;
    await api.clearHistory();
    await loadHistory();
    render();
  },
  async "check-health"() {
    await api.checkHealth();
    toast("Memeriksa koneksi & folder…", "info");
  },
  notif(el) {
    if (S.pop && S.pop.type === "notif") return closePop();
    const prevSeen = S.seenAt;
    S.seenAt = Date.now();
    localStorage.setItem("baseup.seenAt", String(S.seenAt));
    openPop(el, { type: "notif", prevSeen });
    render();
  },
  async "notif-clear"() {
    await api.clearEvents();
    await loadEvents();
    render();
  },
  async "set-val"(el) {
    await api.saveSettings({ [el.dataset.key]: el.dataset.v });
    refresh();
  },
  async "pick-default-dest"() {
    const p = await api.pickFolder(settings().defaultDestination);
    if (p) {
      await api.saveSettings({ defaultDestination: p });
      toast("Folder default disimpan");
      refresh();
    }
  },
  async "tool-browse"(el) {
    const p = await api.pickFile({ title: `Pilih ${el.dataset.name}`, filters: [{ name: "Program", extensions: ["exe"] }] });
    if (p) {
      await api.saveSettings({ [el.dataset.key]: p });
      loadSettingsExtras();
    }
  },
  async "svc-install"() {
    const ok = await confirmBox({
      title: "Pasang Service Windows?",
      message:
        "BaseUp didaftarkan sebagai layanan sistem (akun SYSTEM) yang berjalan sejak komputer menyala. Windows akan meminta izin Administrator.<br><br><span class='muted'>Akun SYSTEM tidak bisa membaca drive jaringan yang di-map (mis. Z:). Gunakan path UNC seperti \\\\server\\folder.</span>",
      okText: "Pasang",
    });
    if (!ok) return;
    toast("Menunggu izin Administrator…", "info");
    const r = await api.installService();
    toast(r.ok ? "Service terpasang & berjalan" : r.error, r.ok ? "ok" : "err");
    loadSettingsExtras();
  },
  async "svc-uninstall"() {
    if (
      !(await confirmBox({
        title: "Kembali ke mode tray?",
        message: "Service Windows dicopot dan proses agent dihentikan. Jadwal langsung diambil alih oleh aplikasi ini di system tray. Windows akan meminta izin Administrator.",
        okText: "Beralih ke tray",
      }))
    )
      return;
    toast("Menunggu izin Administrator…", "info");
    const r = await api.uninstallService();
    toast(r.ok ? "Sekarang berjalan dalam mode tray" : r.error, r.ok ? "ok" : "err");
    await refresh();
    loadSettingsExtras();
  },
  async "svc-restart"() {
    const r = await api.restartService();
    toast(r.ok ? "Service di-restart" : r.error, r.ok ? "ok" : "err");
    loadSettingsExtras();
  },
  async "quit-app"() {
    if (await confirmBox({ title: "Keluar dari BaseUp?", message: "Scheduler di aplikasi ini berhenti. Tanpa Service Windows, backup terjadwal tidak berjalan sampai BaseUp dibuka lagi.", okText: "Keluar", danger: true })) api.quit();
  },
  "modal-close"() {
    const m = closeModal();
    if (m && m.onClose) m.onClose();
  },
};

Object.assign(ACTIONS, TARGET_ACTIONS);

// Aksi pada kontrol form: dijalankan saat event "change", bukan "click".
const CHANGE_FN = {
  async "toggle-job"(el) {
    await api.setJobEnabled({ id: el.dataset.id, enabled: el.checked });
    toast(el.checked ? "Jadwal diaktifkan" : "Jadwal dijeda", "info");
    refresh();
  },
  async "set-toggle"(el) {
    await api.saveSettings({ [el.dataset.key]: el.checked });
    toast("Pengaturan disimpan");
    refresh();
  },
  async "set-health"(el) {
    await api.saveSettings({ healthIntervalMin: Number(el.value) });
    toast("Pengaturan disimpan");
    refresh();
  },
  async "set-dest"(el) {
    await api.saveSettings({ defaultDestination: el.value.trim() });
    toast("Folder default disimpan");
    refresh();
  },
  async "set-tool"(el) {
    await api.saveSettings({ [el.dataset.key]: el.value.trim() });
    loadSettingsExtras();
  },
};

// ====================================================================
// Event delegation
// ====================================================================
function modalFor(el) {
  const m = topModal();
  return el.closest("#modal-root") && m ? m : null;
}

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) {
    return; // klik di luar dialog sengaja tidak menutup dialog
  }
  const act = el.dataset.act;
  if (CHANGE_FN[act] && !modalFor(el)) return; // ditangani event "change"
  const m = modalFor(el);
  const fn = (m && m.actions && m.actions[act]) || ACTIONS[act];
  if (!fn) return;
  if (el.tagName !== "INPUT" && el.tagName !== "LABEL") e.preventDefault();
  Promise.resolve(fn(el, e)).catch((err) => toast(err.message || String(err), "err"));
});

// Binding dua arah: <input data-bind="path"> -> state (modal aktif atau S)
function handleBind(el, isChange) {
  const p = el.dataset.bind;
  if (!p) return false;
  const onChange = el.type === "checkbox" || el.tagName === "SELECT" || el.type === "datetime-local";
  if (onChange !== isChange) return true;
  let v = el.type === "checkbox" ? el.checked : el.value;
  if (el.dataset.t === "num") v = Math.max(Number(el.min || 0), parseInt(v, 10) || 0);
  if (el.dataset.t === "dt") v = fromLocalInput(v);
  if (el.dataset.t === "time" && !v) return true;
  const m = modalFor(el);
  setPath(m ? m.state : S, p, v);
  if (m && m.onBind) m.onBind(p, v);
  render();
  return true;
}

document.addEventListener("input", (e) => handleBind(e.target, false));
document.addEventListener("change", (e) => {
  const el = e.target;
  if (handleBind(el, true)) return;
  const act = el.dataset.act;
  const m = modalFor(el);
  const fn = m ? m.changes && m.changes[act] : CHANGE_FN[act];
  if (fn) Promise.resolve(fn(el, e)).catch((err) => toast(err.message || String(err), "err"));
});

document.addEventListener("keydown", (e) => {
  // Esc hanya menutup menu/popover; dialog ditutup lewat tombol × atau Batal.
  if (e.key === "Escape" && S.pop) return closePop();
  if (e.key === "F5") {
    e.preventDefault();
    ACTIONS["reload-all"]();
  }
  if (e.key === "Enter" && e.target.dataset.enter) {
    const m = modalFor(e.target);
    const fn = m && m.actions[e.target.dataset.enter];
    if (fn) {
      e.preventDefault();
      fn(e.target, e);
    }
  }
});

// ====================================================================
// Boot
// ====================================================================
(async function boot() {
  await Promise.all([loadHistory(), loadEvents()]);
  await refresh();
  setInterval(refresh, 1000);
  setInterval(() => {
    if (S.page === "settings" && !topModal())
      api
        .serviceStatus()
        .then((s) => {
          S.service = s;
        })
        .catch(() => {});
  }, 8000);
  api.on("history-updated", async () => {
    await loadHistory();
    render();
  });
  api.on("events-updated", async () => {
    await loadEvents();
    render();
  });
  api.on("open-event", (ev) => {
    if (ev.runId) S.ui.expanded[ev.runId] = true;
    go(ev.kind === "connection" ? "connections" : ev.runId ? "history" : "overview");
  });
})();
