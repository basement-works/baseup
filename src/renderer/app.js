"use strict";
/* global api, Tour, openRestoreModal, BaseUpSchedule, $, esc, I, morph, fmtBytes, fmtNum, fmtDate, fmtDayTime, rel, fmtDur, setPath, fromLocalInput,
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
  const keys = [...(isFiles(job) ? [`src:${job.id}`] : [`conn:${job.connectionId}`]), `dest:${job.id}`, `disk:${job.id}`, `stale:${job.id}`];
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
    // Polling yang kebetulan jatuh tepat saat aplikasi baru terkunci: bukan error,
    // tampilan akan dimuat ulang ke layar kunci lewat "lock-changed".
    if (!/terkunci/i.test(e && e.message)) console.error(e);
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
  const t = (S.snap && settings().theme) || S.lockTheme || "system";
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
  // Waktu tampil dijeda saat kursor di atas toast atau jendela tidak terlihat,
  // supaya pesan tidak hilang sebelum sempat dibaca.
  let left = kind === "err" ? 5000 : 2600;
  let timer = null;
  let since = 0;
  const run = () => {
    if (timer || el.matches(":hover") || document.hidden) return;
    since = Date.now();
    timer = setTimeout(() => {
      el.classList.add("out");
      el.removeEventListener("mouseenter", pause);
      document.removeEventListener("visibilitychange", onVis);
      setTimeout(() => el.remove(), 220);
    }, left);
  };
  const pause = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    left = Math.max(1200, left - (Date.now() - since));
  };
  const onVis = () => (document.hidden ? pause() : run());
  el.addEventListener("mouseenter", pause);
  el.addEventListener("mouseleave", run);
  document.addEventListener("visibilitychange", onVis);
  run();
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
  const up = p.anchor.bottom + h + 8 > window.innerHeight;
  el.style.top = (up ? p.anchor.top - h - 6 : p.anchor.bottom + 6) + "px";
  el.dataset.side = up ? "top" : "bottom"; // asal animasi mengikuti tombol pemicu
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
        : `<div class="empty sm"><div class="art">${I("bell")}</div><h3>Sepi. Itu kabar baik.</h3><p>Hasil backup dan masalah koneksi bakal muncul di sini.</p></div>`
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
    return `<button class="${S.page === n.id ? "on" : ""}" data-act="nav" data-id="${n.id}">${I(n.icon, S.page === n.id ? "nv on" : "nv")}<span>${n.label}</span>${alert ? `<span class="alert-dot" title="Ada masalah"></span>` : c ? `<span class="cnt">${c}</span>` : ""}</button>`;
  }).join("");
}

// Pil di atas status scheduler saat ada versi baru (dibuka -> dialog update).
function updatePill() {
  const u = S.update;
  if (!u || !["available", "downloading", "ready"].includes(u.phase)) return "";
  const pct = u.phase === "downloading" && u.progress && u.progress.total ? ` · ${Math.round((u.progress.got / u.progress.total) * 100)}%` : "";
  const label = u.phase === "ready" ? "Siap dipasang" : u.phase === "downloading" ? `Mengunduh${pct}` : "Update tersedia";
  return `<button class="upd-pill" data-act="update-open" title="Lihat update Baseup">${I(u.phase === "ready" ? "sparkle" : "download", "xs")}<span class="grow">${label}</span><b class="num">v${esc(u.info.version)}</b></button>`;
}

function footHtml() {
  const lock = engineLock();
  const running = Object.keys((S.snap.status && S.snap.status.running) || {}).length;
  let dot = "bad";
  let t = "Scheduler tidak aktif";
  let s = "Klik untuk mengatur";
  if (lock) {
    dot = running ? "run" : "ok";
    t = running ? `${running} backup berjalan` : "Scheduler aktif";
    s = lock.mode === "agent" ? "Service Windows" : S.snap.isOwner ? "Berjalan di tray" : "Proses lain";
  }
  return `
    ${updatePill()}
    <div class="engine" data-act="nav" data-id="settings" title="Status scheduler"><span class="dot ${dot}"></span><div class="grow"><div class="t">${t}</div><div class="s">${s}</div></div></div>
    <div class="nav" style="padding:0;overflow:visible"><button class="${S.page === "settings" ? "on" : ""}" data-act="nav" data-id="settings">${I("settings", S.page === "settings" ? "nv on" : "nv")}<span>Pengaturan</span></button></div>`;
}

function topbarHtml() {
  const unread = unreadCount();
  return `
    <div class="crumb"><span>Baseup</span><span class="sl">/</span><b>${PAGE_TITLE[S.page]}</b></div>
    <span class="sp"></span>
    ${S.snap.passwordEnabled ? `<button class="btn sm icon ghost nodrag" title="Kunci aplikasi" data-act="lock-now">${I("lock", "s")}</button>` : ""}
    <button class="btn sm icon ghost nodrag" title="Tur pengenalan: fungsi setiap menu" data-act="tour">${I("help", "s")}</button>
    <button class="btn sm icon ghost nodrag" title="Periksa koneksi & folder sekarang" data-act="check-health">${I("activity", "s")}</button>
    <button class="btn sm icon ghost nodrag bell" title="Notifikasi" data-act="notif" data-pop-anchor="1">${I("bell", "s")}${unread ? `<span class="cnt">${unread > 9 ? "9+" : unread}</span>` : ""}</button>`;
}

// Halaman didefinisikan di renderer/pages/*.js (dipanggil saat render, setelah semua skrip dimuat).
const PAGES = {
  overview: () => pageOverview(),
  db: () => pageJobs("db"),
  files: () => pageJobs("files"),
  connections: () => pageConnections(),
  targets: () => pageTargets(),
  history: () => pageHistory(),
  settings: () => pageSettings(),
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
const emptyState = (icon, t, s, cta = "") => `<div class="empty"><div class="art">${I(icon)}</div><h3>${t}</h3>${s ? `<p>${s}</p>` : ""}${cta}</div>`;

// ====================================================================
// Aksi global (setiap halaman menambahkan aksinya sendiri lewat Object.assign)
// ====================================================================
const ACTIONS = {
  noop() {},
  nav: (el) => go(el.dataset.id),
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
      toast("Semua sudah terbaru");
    } finally {
      S.reloading = false;
      render();
    }
  },
  "menu-item"(el) {
    const it = S.pop.items[Number(el.dataset.i)];
    closePop();
    Promise.resolve(it.run()).catch((e) => toast(e.message, "err"));
  },
  "show-file": (el) => api.showItem(el.dataset.path),
  "open-path": (el) => api.openPath(el.dataset.path),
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
  "modal-close"() {
    const m = closeModal();
    if (m && m.onClose) m.onClose();
  },
  tour: () => Tour.start(),
};

// Aksi pada kontrol form: dijalankan saat event "change", bukan "click".
const CHANGE_FN = {};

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
  if (S.locked) return;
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
