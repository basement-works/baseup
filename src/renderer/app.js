'use strict';
/* global BaseUpSchedule */
/* global api -- disediakan preload.js lewat contextBridge */
const Sched = window.BaseUpSchedule;

// ====================================================================
// Util
// ====================================================================
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const pad = (n) => String(n).padStart(2, '0');

const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
  calendar: '<path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"/><path d="M16 2v4M8 2v4M3 10h5"/><circle cx="16" cy="16" r="6"/><path d="M16 14v2.2l1.6 1"/>',
  db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<polygon points="7 4 19 12 7 20 7 4"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  server: '<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 6h.01M6 18h.01"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  drive: '<path d="M22 12H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><path d="M6 16h.01M10 16h.01"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  ok: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  fail: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M10.7 5.1A10.9 10.9 0 0 1 12 5c7 0 10 7 10 7a13.2 13.2 0 0 1-1.7 2.7M6.6 6.6A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6M2 2l20 20M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  plug: '<path d="M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
  more: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  palette: '<circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.55-2.5 5.55-5.55C21.97 6.01 17.46 2 12 2z"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
};
const I = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24">${ICONS[name] || ''}</svg>`;
const CHECK = `<span class="cbox">${I('check')}</span>`;

function fmtBytes(n) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
}
function fmtDate(iso, withYear = true) {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleString('id-ID', { day: '2-digit', month: 'short', ...(withYear ? { year: 'numeric' } : {}), hour: '2-digit', minute: '2-digit' });
}
function fmtDayTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  const now = new Date();
  const tom = new Date(now); tom.setDate(now.getDate() + 1);
  const yes = new Date(now); yes.setDate(now.getDate() - 1);
  const same = (a, b) => a.toDateString() === b.toDateString();
  const t = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (same(d, now)) return `Hari ini, ${t}`;
  if (same(d, tom)) return `Besok, ${t}`;
  if (same(d, yes)) return `Kemarin, ${t}`;
  return d.toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short' }) + `, ${t}`;
}
function rel(iso) {
  if (!iso) return '';
  const diff = new Date(iso).getTime() - Date.now();
  const a = Math.abs(diff);
  let s;
  if (a < 45e3) s = 'beberapa detik';
  else if (a < 3600e3) s = `${Math.round(a / 60e3)} menit`;
  else if (a < 86400e3) {
    const h = Math.floor(a / 3600e3);
    const m = Math.round((a % 3600e3) / 60e3);
    s = m && h < 6 ? `${h} jam ${m} menit` : `${h} jam`;
  } else if (a < 30 * 86400e3) s = `${Math.round(a / 86400e3)} hari`;
  else s = `${Math.round(a / (30 * 86400e3))} bulan`;
  return diff >= 0 ? `dalam ${s}` : `${s} lalu`;
}
function fmtDur(ms) {
  if (ms == null) return '-';
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} dtk`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} mnt ${s % 60} dtk`;
  return `${Math.floor(m / 60)} jam ${m % 60} mnt`;
}
function toLocalInput(iso) {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromLocalInput(v) {
  const d = new Date(v);
  return isNaN(d) ? new Date().toISOString() : d.toISOString();
}
function nowRounded(addMin = 0) {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + addMin);
  return d.toISOString();
}
function joinPath(...p) {
  const sep = S.snap && S.snap.platform === 'win32' ? '\\' : '/';
  return p.filter(Boolean).join(sep).replace(/[\\/]+/g, sep);
}
const safeName = (s) => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');

const STATUS = {
  success: { label: 'Berhasil', icon: 'ok' },
  failed: { label: 'Gagal', icon: 'fail' },
  partial: { label: 'Sebagian', icon: 'alert' },
  cancelled: { label: 'Dibatalkan', icon: 'x' },
  running: { label: 'Berjalan', icon: 'refresh' },
};
const badge = (st) => {
  const m = STATUS[st] || { label: st, icon: 'info' };
  return `<span class="badge ${esc(st)}">${I(m.icon, 'sm')}${m.label}</span>`;
};
const typeLabel = (t) => (t === 'postgres' ? 'PostgreSQL' : 'MySQL / MariaDB');

// ====================================================================
// State
// ====================================================================
const S = {
  page: 'dashboard',
  snap: null,
  history: [],
  sig: '',
  tools: null,
  service: null,
  hist: { q: '', job: '', status: '' },
  expanded: new Set(),
  modals: [],
};

const cfg = () => S.snap.config;
const settings = () => S.snap.config.settings;
const connById = (id) => cfg().connections.find((c) => c.id === id);
const jobState = (id) => (S.snap.state || {})[id] || {};
const runningOf = (id) => ((S.snap.status && S.snap.status.running) || {})[id];
const isPending = (id) => ((S.snap.status && S.snap.status.pending) || []).includes(id);

function engineAlive() {
  const lock = S.snap.lock;
  return lock && Date.now() - lock.at < 25000 ? lock : null;
}

async function refresh(force) {
  try {
    S.snap = await api.snapshot();
  } catch (e) {
    console.error(e);
    return;
  }
  const lock = engineAlive();
  const st = S.snap.status || {};
  const sig = JSON.stringify([
    S.snap.config, S.snap.state, Object.keys(st.running || {}), st.pending, lock && lock.mode, S.snap.isOwner, S.history[0] && S.history[0].id,
  ]);
  applyTheme();
  renderEngineCard();
  if (force || sig !== S.sig) {
    S.sig = sig;
    renderPage();
  }
  updateLive();
}

async function loadHistory() {
  try { S.history = await api.history({ limit: 1000 }); } catch {}
}

// ====================================================================
// Theme
// ====================================================================
const mq = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = (S.snap && settings().theme) || 'system';
  const dark = t === 'dark' || (t === 'system' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
mq.addEventListener('change', applyTheme);

// ====================================================================
// Toast / Confirm / Menu
// ====================================================================
function toast(msg, kind = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `${I(kind === 'err' ? 'alert' : kind === 'info' ? 'info' : 'ok')}<span>${esc(msg)}</span>`;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; }, kind === 'err' ? 5200 : 2800);
  setTimeout(() => el.remove(), kind === 'err' ? 5600 : 3200);
}

function confirmBox({ title, message, okText = 'Ya, lanjutkan', danger = false }) {
  return new Promise((resolve) => {
    openModal({
      type: 'confirm',
      render: () => `
        <div class="modal" style="width:440px">
          <div class="modal-head"><h2>${esc(title)}</h2></div>
          <div class="modal-body"><p style="margin:0;color:var(--text-2);line-height:1.55">${message}</p></div>
          <div class="modal-foot"><span class="grow"></span>
            <button class="btn" data-act="cf-no">Batal</button>
            <button class="btn ${danger ? 'danger-solid' : 'primary'}" data-act="cf-yes">${esc(okText)}</button>
          </div>
        </div>`,
      actions: {
        'cf-yes': () => { closeModal(); resolve(true); },
        'cf-no': () => { closeModal(); resolve(false); },
      },
      onClose: () => resolve(false),
    });
  });
}

function showMenu(anchor, items) {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'menu';
  m.id = 'ctx-menu';
  m.innerHTML = items.map((it, i) => (it === '-' ? '<hr/>' : `<button data-mi="${i}" class="${it.danger ? 'danger' : ''}">${I(it.icon, 'sm')}${esc(it.label)}</button>`)).join('');
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const w = m.offsetWidth;
  const h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
  m.style.top = (r.bottom + h + 8 > window.innerHeight ? r.top - h - 6 : r.bottom + 6) + 'px';
  m.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mi]');
    if (!b) return;
    closeMenu();
    items[Number(b.dataset.mi)].run();
  });
  setTimeout(() => document.addEventListener('mousedown', outsideMenu), 0);
}
function outsideMenu(e) { if (!e.target.closest('#ctx-menu')) closeMenu(); }
function closeMenu() {
  const m = $('#ctx-menu');
  if (m) m.remove();
  document.removeEventListener('mousedown', outsideMenu);
}

// ====================================================================
// Modal stack
// ====================================================================
function openModal(m) {
  S.modals.push(m);
  renderModal();
}
function closeModal() {
  const m = S.modals.pop();
  renderModal();
  return m;
}
function topModal() { return S.modals[S.modals.length - 1]; }
function renderModal() {
  const root = $('#modal-root');
  const m = topModal();
  if (!m) { root.innerHTML = ''; return; }
  const scroll = $('.modal-body', root);
  const top = scroll ? scroll.scrollTop : 0;
  const focusSel = keepFocus();
  root.innerHTML = `<div class="overlay" data-overlay="1">${m.render()}</div>`;
  const nb = $('.modal-body', root);
  if (nb && m._keepScroll) nb.scrollTop = top;
  m._keepScroll = true;
  restoreFocus(focusSel);
  if (m.afterRender) m.afterRender();
}

function keepFocus() {
  const a = document.activeElement;
  if (!a || !a.id) return null;
  return { id: a.id, s: a.selectionStart, e: a.selectionEnd };
}
function restoreFocus(f) {
  if (!f) return;
  const el = document.getElementById(f.id);
  if (!el) return;
  el.focus();
  try { if (f.s != null) el.setSelectionRange(f.s, f.e); } catch {}
}

// ====================================================================
// Sidebar
// ====================================================================
const NAV = [
  { id: 'dashboard', label: 'Ringkasan', icon: 'grid' },
  { id: 'jobs', label: 'Jadwal Backup', icon: 'calendar', count: () => cfg().jobs.length },
  { id: 'connections', label: 'Koneksi Database', icon: 'server', count: () => cfg().connections.length },
  { id: 'history', label: 'Riwayat', icon: 'history' },
  { id: 'settings', label: 'Pengaturan', icon: 'sliders' },
];

function renderNav() {
  $('#nav').innerHTML = NAV.map((n) => {
    const c = n.count && S.snap ? n.count() : null;
    return `<button class="${S.page === n.id ? 'active' : ''}" data-act="nav" data-id="${n.id}">${I(n.icon)}<span>${n.label}</span>${c ? `<span class="count">${c}</span>` : ''}</button>`;
  }).join('');
}

function engineInfo() {
  const lock = engineAlive();
  if (lock && lock.mode === 'agent') return { cls: 'ok', title: 'Service Windows aktif', sub: 'Backup tetap jalan walau aplikasi ditutup.' };
  if (lock) return { cls: 'ok', title: 'Scheduler aktif', sub: S.snap.isOwner ? 'Berjalan di aplikasi (system tray).' : 'Berjalan di proses lain.' };
  return { cls: 'bad', title: 'Scheduler tidak aktif', sub: 'Klik untuk melihat pengaturan layanan.' };
}

function renderEngineCard() {
  const e = engineInfo();
  const running = Object.keys((S.snap.status && S.snap.status.running) || {}).length;
  $('#engine-card').innerHTML = `
    <div class="row1"><span class="dot ${e.cls} ${running ? 'pulse' : ''}"></span>${esc(e.title)}</div>
    <div class="row2">${running ? `<b style="color:var(--info)">${running} backup sedang berjalan</b>` : esc(e.sub)}</div>`;
}

// ====================================================================
// Pages
// ====================================================================
function setHead(title, sub, actions = '') {
  $('#page-head').innerHTML = `<div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="actions">${actions}</div>`;
}

function renderPage() {
  if (!S.snap) return;
  renderNav();
  const content = $('#content');
  const scroll = content.scrollTop;
  const f = keepFocus();
  const fn = { dashboard: pageDashboard, jobs: pageJobs, connections: pageConnections, history: pageHistory, settings: pageSettings }[S.page];
  content.innerHTML = fn();
  content.scrollTop = scroll;
  restoreFocus(f);
  updateLive();
}

function go(page) {
  S.page = page;
  $('#content').scrollTop = 0;
  renderPage();
  if (page === 'settings') loadSettingsExtras();
}

// ---------------- Dashboard ----------------
function pageDashboard() {
  setHead('Ringkasan', 'Pantau seluruh backup database Anda dalam satu tempat.',
    `<button class="btn primary" data-act="new-job">${I('plus')}Jadwal Backup Baru</button>`);
  const jobs = cfg().jobs;
  const conns = cfg().connections;
  const weekAgo = Date.now() - 7 * 86400e3;
  const week = S.history.filter((h) => new Date(h.startedAt).getTime() >= weekAgo);
  const ok = week.filter((h) => h.status === 'success').length;
  const bad = week.filter((h) => h.status === 'failed' || h.status === 'partial').length;
  const bytes = week.reduce((a, h) => a + (h.totalBytes || 0), 0);
  const active = jobs.filter((j) => j.enabled).length;

  let html = '';
  if (!conns.length || !jobs.length) {
    const lock = engineAlive();
    html += `
      <div class="card onboard">
        <div>
          <h2>Selamat datang di BaseUp 👋</h2>
          <p>Atur sekali, lalu biarkan BaseUp mem-backup database Anda secara otomatis ke file <b>.sql</b> lengkap (struktur + data) sesuai jadwal yang Anda tentukan.</p>
          ${conns.length ? `<button class="btn primary" data-act="new-job">${I('calendar')}Buat jadwal backup</button>` : `<button class="btn primary" data-act="new-conn">${I('plug')}Tambah koneksi database</button>`}
        </div>
        <div class="steps-list">
          ${stepItem(1, 'Hubungkan database', 'MySQL, MariaDB, atau PostgreSQL', conns.length > 0)}
          ${stepItem(2, 'Buat jadwal backup', 'Pilih database, waktu & folder simpan', jobs.length > 0)}
          ${stepItem(3, 'Backup berjalan otomatis', 'Tetap jalan di latar belakang', jobs.length > 0 && !!lock)}
        </div>
      </div>`;
  }

  html += `
    <div class="stats">
      ${stat('indigo', 'calendar', `${active}<span class="muted" style="font-size:15px;font-weight:600"> / ${jobs.length}</span>`, 'Jadwal aktif')}
      ${stat('green', 'ok', ok, 'Backup berhasil (7 hari)')}
      ${stat('red', 'alert', bad, 'Backup gagal (7 hari)')}
      ${stat('blue', 'drive', fmtBytes(bytes), 'Data dibackup (7 hari)')}
    </div>`;

  const upcoming = jobs
    .map((j) => ({ j, st: jobState(j.id), run: runningOf(j.id), pend: isPending(j.id) }))
    .filter((x) => x.run || x.pend || (x.j.enabled && x.st.nextRunAt))
    .sort((a, b) => (b.run ? 1 : 0) - (a.run ? 1 : 0) || (b.pend ? 1 : 0) - (a.pend ? 1 : 0) || new Date(a.st.nextRunAt) - new Date(b.st.nextRunAt))
    .slice(0, 7);

  const up = upcoming.length
    ? upcoming.map(({ j, st, run, pend }) => `
      <div class="list-row">
        <div class="job-ic ${connById(j.connectionId)?.type === 'postgres' ? 'pg' : ''}" style="width:36px;height:36px;border-radius:10px">${I('db', 'sm')}</div>
        <div class="grow">
          <div class="t">${esc(j.name)}</div>
          ${run ? `<div class="s" data-live-mini="${j.id}"></div>` : `<div class="s">${esc(Sched.describe(j.schedule))}</div>`}
        </div>
        ${run ? `<span class="badge running"><span class="spin" style="width:11px;height:11px;border-width:1.5px"></span>Berjalan</span>`
          : pend ? `<span class="badge info">Antre</span>`
          : `<div class="time-chip"><div class="a">${fmtDayTime(st.nextRunAt)}</div><div class="b" data-rel="${st.nextRunAt}">${rel(st.nextRunAt)}</div></div>
             <button class="btn sm icon ghost" title="Backup sekarang" data-act="run-job" data-id="${j.id}">${I('play', 'sm')}</button>`}
      </div>`).join('')
    : emptySmall('calendar', 'Belum ada jadwal aktif', 'Buat jadwal backup agar database Anda terlindungi otomatis.');

  const recent = S.history.slice(0, 7);
  const act = recent.length
    ? recent.map((h) => `
      <div class="list-row">
        <div style="color:${h.status === 'success' ? 'var(--success)' : h.status === 'cancelled' ? 'var(--muted)' : h.status === 'partial' ? 'var(--warning)' : 'var(--danger)'}">${I(STATUS[h.status]?.icon || 'info', 'lg')}</div>
        <div class="grow">
          <div class="t">${esc(h.jobName)}</div>
          <div class="s">${h.status === 'failed' ? esc(h.error || 'Gagal') : `${(h.files || []).length} database · ${fmtBytes(h.totalBytes)} · ${fmtDur(h.durationMs)}`}</div>
        </div>
        <div class="time-chip"><div class="b" data-rel="${h.finishedAt}">${rel(h.finishedAt)}</div></div>
      </div>`).join('')
    : emptySmall('history', 'Belum ada aktivitas', 'Riwayat backup akan muncul di sini.');

  html += `
    <div class="grid-2">
      <div class="card"><div class="card-head"><h3>Backup berikutnya</h3><button class="btn sm ghost" data-act="nav" data-id="jobs">Lihat semua ${I('right', 'sm')}</button></div><div class="card-body">${up}</div></div>
      <div class="card"><div class="card-head"><h3>Aktivitas terakhir</h3><button class="btn sm ghost" data-act="nav" data-id="history">Riwayat ${I('right', 'sm')}</button></div><div class="card-body">${act}</div></div>
    </div>`;
  return html;
}
const stepItem = (n, t, s, done) => `<div class="step-item ${done ? 'done' : ''}"><div class="n">${done ? I('check', 'sm') : n}</div><div class="grow"><b>${t}</b><small>${s}</small></div></div>`;
const stat = (c, icon, v, l) => `<div class="card stat"><div class="ic ${c}">${I(icon, 'lg')}</div><div><div class="v">${v}</div><div class="l">${l}</div></div></div>`;
const emptySmall = (icon, t, s) => `<div class="empty small"><div class="art">${I(icon, 'lg')}</div><h3>${t}</h3><p>${s}</p></div>`;

// ---------------- Jobs ----------------
function pageJobs() {
  setHead('Jadwal Backup', 'Atur database mana yang dibackup, kapan, dan disimpan ke mana.',
    `<button class="btn primary" data-act="new-job">${I('plus')}Jadwal Baru</button>`);
  const jobs = cfg().jobs;
  if (!jobs.length) {
    return `<div class="card empty"><div class="art">${I('calendar', 'lg')}</div><h3>Belum ada jadwal backup</h3>
      <p>Buat jadwal pertama Anda. Anda bisa membackup satu database atau banyak database sekaligus, kapan saja sesuai kebutuhan.</p>
      <button class="btn primary" data-act="new-job">${I('plus')}Buat jadwal backup</button></div>`;
  }
  return `<div class="jobs">${jobs.map(jobCard).join('')}</div>`;
}

function jobCard(j) {
  const c = connById(j.connectionId);
  const st = jobState(j.id);
  const run = runningOf(j.id);
  const pend = isPending(j.id);
  const dbs = j.databases || {};
  const dbChips = dbs.mode === 'all'
    ? `<span class="chip">${I('layers', 'sm')}Semua database${(dbs.exclude || []).length ? ` (kecuali ${dbs.exclude.length})` : ''}</span>`
    : (dbs.list || []).slice(0, 12).map((d) => `<span class="chip">${I('db', 'sm')}${esc(d)}</span>`).join('') + ((dbs.list || []).length > 12 ? `<span class="chip">+${dbs.list.length - 12} lainnya</span>` : '');
  const last = st.lastRunAt
    ? `${badge(st.lastStatus)} <small>${rel(st.lastRunAt)}</small>`
    : '<small>Belum pernah</small>';
  const next = !j.enabled ? '<small>Dijeda</small>' : st.nextRunAt ? `${fmtDayTime(st.nextRunAt)} <small data-rel="${st.nextRunAt}">${rel(st.nextRunAt)}</small>` : '<small>Tidak ada (jadwal selesai)</small>';
  const ret = j.retention || {};
  const retText = ret.mode === 'count' ? `Simpan ${ret.value} terakhir` : ret.mode === 'days' ? `Simpan ${ret.value} hari` : 'Simpan semua';
  return `
    <div class="card job ${j.enabled ? '' : 'disabled'}">
      <div class="job-top">
        <div class="job-ic ${c && c.type === 'postgres' ? 'pg' : ''}">${I('db', 'lg')}</div>
        <div class="job-title">
          <h3>${esc(j.name)} ${!j.enabled ? '<span class="badge neutral">Dijeda</span>' : ''}</h3>
          <div class="sub">
            <span>${I('server', 'sm')}${c ? esc(c.name) : '<span style="color:var(--danger)">Koneksi terhapus</span>'}</span>
            <span>${I('clock', 'sm')}${esc(Sched.describe(j.schedule))}</span>
            <span class="path" title="${esc(j.destination)}">${I('folder', 'sm')}<em>${esc(j.destination)}</em></span>
          </div>
        </div>
        <div class="job-actions">
          ${run ? `<button class="btn sm danger" data-act="cancel-job" data-id="${j.id}">${I('stop', 'sm')}Hentikan</button>`
            : pend ? `<button class="btn sm" disabled><span class="spin" style="width:13px;height:13px"></span>Antre</button>`
            : `<button class="btn sm" data-act="run-job" data-id="${j.id}">${I('play', 'sm')}Backup sekarang</button>`}
          <label class="switch" title="${j.enabled ? 'Aktif — klik untuk menjeda' : 'Dijeda — klik untuk mengaktifkan'}"><input type="checkbox" data-change="toggle-job" data-id="${j.id}" ${j.enabled ? 'checked' : ''}/><span></span></label>
          <button class="btn sm icon ghost" title="Ubah" data-act="edit-job" data-id="${j.id}">${I('edit', 'sm')}</button>
          <button class="btn sm icon ghost" title="Lainnya" data-act="job-menu" data-id="${j.id}">${I('more', 'sm')}</button>
        </div>
      </div>
      <div class="dbs">${dbChips}</div>
      ${run ? `<div class="progress-box" data-live-progress="${j.id}"></div>` : ''}
      <div class="job-meta">
        <div class="meta"><div class="k">Backup berikutnya</div><div class="val">${next}</div></div>
        <div class="meta"><div class="k">Terakhir</div><div class="val">${last}</div></div>
        <div class="meta"><div class="k">Format & retensi</div><div class="val">${j.options?.gzip ? '.sql.gz' : '.sql'} <small>· ${retText}</small></div></div>
      </div>
    </div>`;
}

function progressInfo(p) {
  let frac = null;
  if (p.dbCount) {
    let inner = 0;
    if (p.tableCount) {
      const t = p.estRows ? Math.min(1, (p.rows || 0) / p.estRows) : 0;
      inner = (Math.max(0, (p.tableIndex || 1) - 1) + t) / p.tableCount;
      frac = (Math.max(0, p.dbIndex - 1) + inner) / p.dbCount;
    } else if (p.dbCount > 1) {
      frac = Math.max(0, p.dbIndex - 1) / p.dbCount;
    }
  }
  return frac;
}

function updateLive() {
  if (!S.snap) return;
  document.querySelectorAll('[data-live-progress]').forEach((el) => {
    const p = runningOf(el.dataset.liveProgress);
    if (!p) return;
    const frac = progressInfo(p);
    const tableTxt = p.tableCount ? `tabel ${p.tableIndex}/${p.tableCount}: <b>${esc(p.table)}</b>` : p.table ? esc(p.table) : 'menyiapkan…';
    el.innerHTML = `
      <div class="ptxt"><span>Database <b>${esc(p.db || '…')}</b> (${p.dbIndex || 0}/${p.dbCount || '?'}) · ${tableTxt}${p.rows ? ` · ${Number(p.rows).toLocaleString('id-ID')} baris` : ''}</span>
      <span><b>${fmtBytes(p.bytes)}</b> · ${fmtDur(Date.now() - new Date(p.startedAt).getTime())}</span></div>
      <div class="bar ${frac == null ? 'indet' : ''}"><i style="width:${frac == null ? 30 : Math.max(2, Math.round(frac * 100))}%"></i></div>`;
  });
  document.querySelectorAll('[data-live-mini]').forEach((el) => {
    const p = runningOf(el.dataset.liveMini);
    if (!p) return;
    const frac = progressInfo(p);
    el.innerHTML = `${esc(p.db || 'menyiapkan')} ${p.dbCount ? `(${p.dbIndex}/${p.dbCount})` : ''} · ${fmtBytes(p.bytes)}${frac != null ? ` · ${Math.round(frac * 100)}%` : ''}`;
  });
  document.querySelectorAll('[data-rel]').forEach((el) => { el.textContent = rel(el.dataset.rel); });
}

// ---------------- Connections ----------------
function pageConnections() {
  setHead('Koneksi Database', 'Server database yang akan dibackup. Password disimpan terenkripsi.',
    `<button class="btn primary" data-act="new-conn">${I('plus')}Koneksi Baru</button>`);
  const list = cfg().connections;
  if (!list.length) {
    return `<div class="card empty"><div class="art">${I('plug', 'lg')}</div><h3>Belum ada koneksi</h3>
      <p>Tambahkan server MySQL, MariaDB, atau PostgreSQL yang ingin Anda backup.</p>
      <button class="btn primary" data-act="new-conn">${I('plus')}Tambah koneksi</button></div>`;
  }
  return `<div class="jobs">${list.map((c) => {
    const used = cfg().jobs.filter((j) => j.connectionId === c.id);
    return `
      <div class="card job">
        <div class="job-top" style="align-items:center">
          <div class="job-ic ${c.type === 'postgres' ? 'pg' : ''}">${I('server', 'lg')}</div>
          <div class="job-title">
            <h3>${esc(c.name)} <span class="badge ${c.type === 'postgres' ? 'info' : 'primary'}">${typeLabel(c.type)}</span></h3>
            <div class="sub">
              <span class="mono">${esc(c.user)}@${esc(c.host)}:${esc(c.port)}</span>
              <span>${I('calendar', 'sm')}${used.length ? `Dipakai ${used.length} jadwal` : 'Belum dipakai'}</span>
              ${c.ssl ? `<span>${I('shield', 'sm')}SSL</span>` : ''}
            </div>
          </div>
          <div class="job-actions">
            <button class="btn sm" data-act="test-conn-card" data-id="${c.id}">${I('zap', 'sm')}Tes koneksi</button>
            <button class="btn sm icon ghost" title="Ubah" data-act="edit-conn" data-id="${c.id}">${I('edit', 'sm')}</button>
            <button class="btn sm icon ghost" title="Hapus" data-act="del-conn" data-id="${c.id}">${I('trash', 'sm')}</button>
          </div>
        </div>
      </div>`;
  }).join('')}</div>`;
}

// ---------------- History ----------------
function pageHistory() {
  setHead('Riwayat Backup', 'Setiap proses backup tercatat di sini — klik baris untuk melihat detail per database.',
    S.history.length ? `<button class="btn ghost" data-act="clear-history">${I('trash', 'sm')}Bersihkan riwayat</button>` : '');
  const f = S.hist;
  const q = f.q.trim().toLowerCase();
  const rows = S.history.filter((h) =>
    (!f.job || h.jobId === f.job) &&
    (!f.status || h.status === f.status) &&
    (!q || h.jobName.toLowerCase().includes(q) || (h.files || []).some((x) => x.db.toLowerCase().includes(q))));
  const jobsOpt = [...new Map(S.history.map((h) => [h.jobId, h.jobName])).entries()];
  const filters = `
    <div class="filters">
      <div class="search">${I('search', 'sm')}<input id="hist-q" class="input" placeholder="Cari job atau database…" value="${esc(f.q)}" data-input="hist-q"/></div>
      <select class="input" data-change="hist-job"><option value="">Semua jadwal</option>${jobsOpt.map(([id, n]) => `<option value="${esc(id)}" ${f.job === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <select class="input" data-change="hist-status"><option value="">Semua status</option>${Object.entries(STATUS).filter(([k]) => k !== 'running').map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
      <span class="muted" style="margin-left:auto;font-size:13px">${rows.length} entri</span>
    </div>`;
  if (!S.history.length) {
    return `<div class="card empty"><div class="art">${I('history', 'lg')}</div><h3>Belum ada riwayat</h3><p>Setelah backup pertama berjalan, hasilnya akan tercatat di sini lengkap dengan lokasi file dan ukurannya.</p></div>`;
  }
  const body = rows.slice(0, 300).map((h) => {
    const open = S.expanded.has(h.id);
    const files = h.files || [];
    const dbTxt = files.length ? (files.length === 1 ? esc(files[0].db) : `${esc(files[0].db)} <span class="muted">+${files.length - 1}</span>`) : '<span class="muted">-</span>';
    return `
      <tr class="clickable" data-act="hist-row" data-id="${h.id}">
        <td style="width:28px;color:var(--muted)">${I(open ? 'right' : 'right', 'sm').replace('<svg', `<svg style="transform:rotate(${open ? 90 : 0}deg);transition:transform .15s"`)}</td>
        <td><div style="font-weight:600">${fmtDate(h.startedAt)}</div><div class="muted" style="font-size:12px">${h.trigger === 'manual' ? 'Manual' : 'Terjadwal'}</div></td>
        <td style="font-weight:600">${esc(h.jobName)}</td>
        <td>${dbTxt}</td>
        <td>${badge(h.status)}</td>
        <td>${fmtBytes(h.totalBytes)}</td>
        <td>${fmtDur(h.durationMs)}</td>
      </tr>
      ${open ? `<tr class="detail"><td colspan="7">
        ${h.error && !files.length ? `<div class="err-text" style="padding:8px 0">${esc(h.error)}</div>` : ''}
        ${files.map((x) => `
          <div class="file-line">
            <span style="color:${x.ok ? 'var(--success)' : 'var(--danger)'}">${I(x.ok ? 'ok' : 'fail', 'sm')}</span>
            <div class="grow">
              <div style="font-weight:600">${esc(x.db)} <span class="muted" style="font-weight:500;font-size:12px">· ${x.ok ? fmtBytes(x.size) : 'gagal'} · ${fmtDur(x.durationMs)}${x.removed && x.removed.length ? ` · ${x.removed.length} backup lama dihapus (retensi)` : ''}</span></div>
              ${x.ok ? `<div class="p mono selectable" title="${esc(x.path)}">${esc(x.path)}</div>` : `<div class="err-text">${esc(x.error)}</div>`}
            </div>
            ${x.ok ? `<button class="btn sm" data-act="show-file" data-path="${esc(x.path)}">${I('folder', 'sm')}Buka lokasi</button>` : ''}
          </div>`).join('')}
      </td></tr>` : ''}`;
  }).join('');
  return `${filters}<div class="card" style="overflow:hidden"><table class="table">
    <colgroup><col style="width:44px"/><col style="width:19%"/><col/><col style="width:18%"/><col style="width:120px"/><col style="width:100px"/><col style="width:110px"/></colgroup>
    <thead><tr><th></th><th>Waktu</th><th>Jadwal</th><th>Database</th><th>Status</th><th>Ukuran</th><th>Durasi</th></tr></thead>
    <tbody>${body || `<tr><td colspan="7"><div class="empty small"><h3>Tidak ada yang cocok</h3><p>Ubah filter pencarian.</p></div></td></tr>`}</tbody></table></div>`;
}

// ---------------- Settings ----------------
async function loadSettingsExtras() {
  try { S.tools = await api.detectTools(); } catch {}
  try { S.service = await api.serviceStatus(); } catch {}
  if (S.page === 'settings') renderPage();
}

function pageSettings() {
  setHead('Pengaturan', 'Atur cara BaseUp berjalan di latar belakang, notifikasi, dan lainnya.');
  const s = settings();
  const lock = engineAlive();
  const svc = S.service;
  const agentOn = lock && lock.mode === 'agent';
  const trayOn = lock && lock.mode === 'desktop';
  const svcInstalled = svc && svc.installed;
  const tools = S.tools || {};

  const svcBtns = !svc ? '<span class="muted"><span class="spin" style="width:13px;height:13px;vertical-align:-2px"></span> memeriksa…</span>'
    : !svc.supported ? '<span class="muted">Hanya tersedia di Windows</span>'
    : svcInstalled ? `<button class="btn sm" data-act="svc-restart">${I('refresh', 'sm')}Restart</button> <button class="btn sm danger" data-act="svc-uninstall">${I('trash', 'sm')}Copot service</button>`
    : `<button class="btn sm primary" data-act="svc-install">${I('shield', 'sm')}Pasang service (Admin)</button>`;

  return `<div class="settings">
    <div class="card">
      <div class="card-head"><h3>${I('power', 'sm')} Layanan latar belakang</h3></div>
      <p class="desc">Backup dijalankan oleh <b>scheduler</b> yang terpisah dari jendela aplikasi. Menutup jendela <u>tidak</u> menghentikan backup. Pilih salah satu mode di bawah.</p>
      <div class="card-body">
        <div class="mode-cards">
          <div class="mode-card ${trayOn ? 'active' : ''}">
            ${trayOn ? '<span class="badge success tag">Aktif</span>' : ''}
            <h4>${I('layers', 'sm')}Mode Tray</h4>
            <p>Aplikasi berjalan diam-diam di system tray dan otomatis menyala saat Anda login ke Windows. Cocok untuk PC/laptop pribadi.</p>
          </div>
          <div class="mode-card ${agentOn ? 'active' : ''}">
            ${agentOn ? '<span class="badge success tag">Aktif</span>' : svcInstalled ? '<span class="badge warning tag">Terpasang, tidak berjalan</span>' : ''}
            <h4>${I('shield', 'sm')}Service Windows</h4>
            <p>Berjalan sebagai layanan sistem sejak komputer menyala — <b>tanpa perlu login</b> dan tetap jalan walau aplikasi ditutup total. Cocok untuk server.</p>
            <div>${svcBtns}</div>
          </div>
        </div>
        ${toggleRow('startWithWindows', 'Jalankan otomatis saat Windows login', 'BaseUp akan aktif di system tray setiap kali Anda masuk ke Windows.', s.startWithWindows)}
        ${toggleRow('closeToTray', 'Tutup jendela = sembunyikan ke tray', 'Saat tombol × ditekan, aplikasi tetap berjalan di tray. Matikan jika ingin × benar-benar keluar (backup terjadwal berhenti, kecuali service terpasang).', s.closeToTray)}
        ${toggleRow('catchUpMissed', 'Jalankan backup yang terlewat', 'Jika komputer mati saat jadwal tiba, backup dijalankan segera setelah BaseUp aktif kembali.', s.catchUpMissed)}
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${I('folder', 'sm')} Penyimpanan default</h3></div>
      <div class="card-body">
        <div class="field" style="margin:0"><label>Folder backup default untuk jadwal baru</label>
          <div class="input-group"><input class="input mono" id="set-dest" value="${esc(s.defaultDestination)}" data-change="set-dest"/>
          <button class="btn" data-act="pick-default-dest">${I('folder', 'sm')}Pilih…</button>
          <button class="btn ghost icon" title="Buka folder" data-act="open-path" data-path="${esc(s.defaultDestination)}">${I('right', 'sm')}</button></div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${I('bell', 'sm')} Notifikasi</h3></div>
      <div class="card-body">
        <div class="seg">${[['all', 'Semua backup'], ['failure', 'Hanya jika gagal'], ['none', 'Matikan']].map(([v, l]) => `<button class="${s.notify === v ? 'on' : ''}" data-act="set-notify" data-v="${v}">${l}</button>`).join('')}</div>
        <p class="hint" style="margin:8px 0 0">Notifikasi Windows muncul ketika aplikasi (tray) berjalan.</p>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${I('wrench', 'sm')} Tool eksternal (opsional)</h3><button class="btn sm ghost" data-act="tool-detect">${I('refresh', 'sm')}Deteksi ulang</button></div>
      <p class="desc">MySQL/MariaDB bisa dibackup <b>tanpa tool tambahan</b> (engine bawaan). <span class="mono">mysqldump</span> hanya diperlukan jika Anda memilihnya di jadwal. PostgreSQL membutuhkan <span class="mono">pg_dump</span>.</p>
      <div class="card-body">
        ${toolField('mysqldumpPath', 'mysqldump', s.mysqldumpPath, tools.mysqldump)}
        ${toolField('pgDumpPath', 'pg_dump', s.pgDumpPath, tools.pg_dump)}
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${I('palette', 'sm')} Tampilan</h3></div>
      <div class="card-body">
        <div class="seg">${[['system', 'Ikuti sistem'], ['light', 'Terang'], ['dark', 'Gelap']].map(([v, l]) => `<button class="${(s.theme || 'system') === v ? 'on' : ''}" data-act="set-theme" data-v="${v}">${l}</button>`).join('')}</div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>${I('info', 'sm')} Tentang</h3></div>
      <div class="card-body">
        <div class="check-row"><div class="grow"><div class="t">BaseUp v${esc(S.snap.version)}</div><div class="s">Folder data (konfigurasi, riwayat, log): <span class="mono selectable">${esc(S.snap.dataDir)}</span></div></div>
          <button class="btn sm" data-act="open-path" data-path="${esc(S.snap.dataDir)}">${I('folder', 'sm')}Buka</button></div>
        <div class="check-row"><div class="grow"><div class="t">Keluar sepenuhnya</div><div class="s">Menghentikan aplikasi & scheduler di aplikasi ini. Service Windows (jika terpasang) tetap berjalan.</div></div>
          <button class="btn sm danger" data-act="quit-app">${I('power', 'sm')}Keluar</button></div>
      </div>
    </div>
  </div>`;
}

const toggleRow = (key, t, s, on) => `
  <div class="check-row"><div class="grow"><div class="t">${t}</div><div class="s">${s}</div></div>
  <label class="switch"><input type="checkbox" data-change="set-toggle" data-key="${key}" ${on ? 'checked' : ''}/><span></span></label></div>`;

function toolField(key, name, val, detected) {
  return `<div class="field"><label class="mono">${name}</label>
    <div class="input-group"><input class="input mono" id="tool-${key}" placeholder="${detected ? esc(detected) : 'Tidak ditemukan — kosongkan untuk deteksi otomatis'}" value="${esc(val)}" data-change="set-tool" data-key="${key}"/>
    <button class="btn" data-act="tool-browse" data-key="${key}" data-name="${name}">${I('folder', 'sm')}Pilih…</button></div>
    <div class="hint">${detected ? `<span style="color:var(--success)">✓ Terdeteksi:</span> <span class="mono">${esc(detected)}</span>` : S.tools ? '<span style="color:var(--warning)">Belum ditemukan di komputer ini.</span>' : 'Memeriksa…'}</div></div>`;
}

// ====================================================================
// Connection modal
// ====================================================================
function openConnModal(existing, onSaved) {
  const m = {
    type: 'conn',
    d: existing ? { ...existing, password: '' } : { type: 'mysql', name: '', host: '127.0.0.1', port: 3306, user: 'root', password: '', ssl: false },
    isNew: !existing,
    showPw: false,
    testing: false,
    result: null,
    saving: false,
    render() {
      const d = this.d;
      const r = this.result;
      return `<div class="modal">
        <div class="modal-head"><div style="flex:1"><h2>${this.isNew ? 'Koneksi baru' : 'Ubah koneksi'}</h2><p>Isi detail server database yang ingin dibackup.</p></div>
          <button class="btn icon ghost" data-act="modal-close">${I('x')}</button></div>
        <div class="modal-body">
          <div class="type-cards">
            ${[['mysql', 'MySQL / MariaDB', 'Termasuk XAMPP, Laragon'], ['postgres', 'PostgreSQL', 'Butuh pg_dump']].map(([v, t, s]) => `
              <button class="type-card ${d.type === v ? 'on' : ''}" data-act="cn-type" data-v="${v}"><div class="ti">${I('db')}</div><div><b>${t}</b><small>${s}</small></div></button>`).join('')}
          </div>
          <div class="field"><label>Nama koneksi</label><input class="input" id="cn-name" data-cn="name" value="${esc(d.name)}" placeholder="mis. Server Produksi, XAMPP Lokal"/></div>
          <div class="row" style="--cols:3;grid-template-columns:2fr 1fr"><div class="field"><label>Host</label><input class="input mono" id="cn-host" data-cn="host" value="${esc(d.host)}" placeholder="127.0.0.1"/></div>
            <div class="field"><label>Port</label><input class="input mono" id="cn-port" data-cn="port" type="number" value="${esc(d.port)}"/></div></div>
          <div class="row"><div class="field"><label>Username</label><input class="input mono" id="cn-user" data-cn="user" value="${esc(d.user)}"/></div>
            <div class="field"><label>Password</label><div class="input-wrap"><input class="input mono" id="cn-pw" data-cn="password" type="${this.showPw ? 'text' : 'password'}" value="${esc(d.password)}" placeholder="${!this.isNew && existing.hasPassword ? '•••••• (tidak diubah)' : 'kosongkan jika tanpa password'}"/>
              <button class="btn sm icon ghost suffix" data-act="cn-pw" title="Tampilkan">${I(this.showPw ? 'eyeoff' : 'eye', 'sm')}</button></div></div></div>
          <div class="check-row" style="padding-top:4px"><div class="grow"><div class="t">Gunakan SSL/TLS</div><div class="s">Aktifkan untuk server cloud yang mewajibkan koneksi terenkripsi.</div></div>
            <label class="switch"><input type="checkbox" data-cn-check="ssl" ${d.ssl ? 'checked' : ''}/><span></span></label></div>
          ${this.testing ? `<div class="test-result" style="background:var(--sunken)"><span class="spin"></span><div>Menghubungkan ke server…</div></div>` : ''}
          ${r ? `<div class="test-result ${r.ok ? 'ok' : 'bad'}">${I(r.ok ? 'ok' : 'alert')}<div>${r.ok ? `<b>Koneksi berhasil</b><div class="muted">${esc(r.version)} · ${r.ms} ms</div>` : `<b>Koneksi gagal</b><div class="err-text">${esc(r.error)}</div>`}</div></div>` : ''}
        </div>
        <div class="modal-foot">
          <button class="btn" data-act="cn-test" ${this.testing ? 'disabled' : ''}>${I('zap', 'sm')}Tes koneksi</button>
          <span class="grow"></span>
          <button class="btn ghost" data-act="modal-close">Batal</button>
          <button class="btn primary" data-act="cn-save" ${this.saving ? 'disabled' : ''}>${I('check', 'sm')}Simpan koneksi</button>
        </div></div>`;
    },
    payload() {
      return { ...this.d, port: Number(this.d.port) || (this.d.type === 'postgres' ? 5432 : 3306) };
    },
    actions: {
      'cn-type'(el) {
        const v = el.dataset.v;
        if (m.d.type === v) return;
        const def = { mysql: [3306, 'root'], postgres: [5432, 'postgres'] };
        if (!m.d.port || Number(m.d.port) === def[m.d.type][0]) m.d.port = def[v][0];
        if (!m.d.user || m.d.user === def[m.d.type][1]) m.d.user = def[v][1];
        m.d.type = v;
        m.result = null;
        renderModal();
      },
      'cn-pw'() { m.showPw = !m.showPw; renderModal(); },
      async 'cn-test'() {
        m.testing = true; m.result = null; renderModal();
        try { m.result = { ok: true, ...(await api.testConnection(m.payload())) }; } catch (e) { m.result = { ok: false, error: e.message }; }
        m.testing = false; renderModal();
      },
      async 'cn-save'() {
        const d = m.d;
        if (!String(d.host).trim() || !String(d.user).trim()) { toast('Host dan username wajib diisi.', 'err'); return; }
        m.saving = true; renderModal();
        try {
          const saved = await api.saveConnection(m.payload());
          closeModal();
          toast('Koneksi tersimpan');
          await refresh(true);
          if (onSaved) onSaved(saved);
        } catch (e) {
          m.saving = false; renderModal();
          toast(e.message, 'err');
        }
      },
    },
  };
  openModal(m);
}

// ====================================================================
// Job wizard
// ====================================================================
const STEPS = [
  { t: 'Sumber', s: 'Koneksi & database' },
  { t: 'Jadwal', s: 'Kapan & seberapa sering' },
  { t: 'Penyimpanan', s: 'Folder & opsi file' },
  { t: 'Ringkasan', s: 'Periksa & simpan' },
];
const SCHED_TYPES = [['once', 'Sekali'], ['interval', 'Interval'], ['daily', 'Harian'], ['weekly', 'Mingguan'], ['monthly', 'Bulanan']];
const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function defaultJob() {
  const conns = cfg().connections;
  return {
    name: '',
    enabled: true,
    connectionId: conns.length ? conns[conns.length - 1].id : '',
    databases: { mode: 'selected', list: [], exclude: [] },
    schedule: { type: 'daily', times: ['02:00'], startAt: nowRounded(), days: [1], dayOfMonth: 1, every: 6, unit: 'hours' },
    destination: settings().defaultDestination,
    options: { gzip: false, subfolderPerDb: true, createDatabase: true, dropTable: true, stripDefiner: true, engine: 'builtin' },
    retention: { mode: 'count', value: 14 },
  };
}

function openWizard(existing, { duplicate = false } = {}) {
  const job = existing ? clone(existing) : defaultJob();
  if (duplicate) { delete job.id; job.name = `${job.name} (salinan)`; }
  job.schedule = { times: ['02:00'], days: [1], dayOfMonth: 1, every: 6, unit: 'hours', startAt: nowRounded(), ...job.schedule };
  job.options = { ...defaultJob().options, ...job.options };
  job.retention = { mode: 'count', value: 14, ...job.retention };
  job.databases = { mode: 'selected', list: [], exclude: [], ...job.databases };

  const W = {
    type: 'wizard',
    step: 0,
    maxStep: existing && !duplicate ? 3 : 0,
    job,
    isNew: !existing || duplicate,
    nameTouched: !!existing,
    dbs: null,
    dbLoading: false,
    dbError: null,
    dbSearch: '',
    runNow: !existing,
    saving: false,

    render() {
      return `<div class="modal wide">
        <div class="modal-head"><div style="flex:1"><h2>${this.isNew ? 'Jadwal backup baru' : 'Ubah jadwal backup'}</h2></div>
          <button class="btn icon ghost" data-act="modal-close">${I('x')}</button></div>
        <div class="stepper">${STEPS.map((s, i) => `
          <button class="st ${i === this.step ? 'on' : i < this.step || i <= this.maxStep ? 'done' : ''}" data-act="wz-step" data-i="${i}">
            <span class="n">${i < this.step || (i <= this.maxStep && i !== this.step) ? I('check', 'sm') : i + 1}</span><span><b>${s.t}</b><small>${s.s}</small></span></button>`).join('')}
        </div>
        <div class="modal-body" style="min-height:420px">${[this.step0, this.step1, this.step2, this.step3][this.step].call(this)}</div>
        <div class="modal-foot">
          ${this.step > 0 ? `<button class="btn ghost" data-act="wz-back">${I('left', 'sm')}Kembali</button>` : ''}
          <span class="grow"></span>
          <button class="btn ghost" data-act="modal-close">Batal</button>
          ${this.step < 3 ? `<button class="btn primary" data-act="wz-next">Lanjut ${I('right', 'sm')}</button>`
            : `<button class="btn primary" data-act="wz-save" ${this.saving ? 'disabled' : ''}>${I('check', 'sm')}${this.isNew ? 'Simpan jadwal' : 'Simpan perubahan'}</button>`}
        </div></div>`;
    },

    // ----- Step 1: sumber -----
    step0() {
      const conns = cfg().connections;
      const j = this.job;
      const d = j.databases;
      if (!conns.length) {
        return `<div class="empty"><div class="art">${I('plug', 'lg')}</div><h3>Tambahkan koneksi dulu</h3><p>Jadwal backup membutuhkan koneksi ke server database.</p>
          <button class="btn primary" data-act="wz-new-conn">${I('plus')}Tambah koneksi</button></div>`;
      }
      let dbArea;
      if (this.dbLoading) dbArea = `<div class="db-list" style="padding:30px;text-align:center" ><span class="spin"></span> <span class="muted">Memuat daftar database…</span></div>`;
      else if (this.dbError) dbArea = `<div class="test-result bad">${I('alert')}<div><b>Tidak bisa memuat database</b><div class="err-text">${esc(this.dbError)}</div><button class="btn sm" style="margin-top:8px" data-act="wz-db-refresh">${I('refresh', 'sm')}Coba lagi</button></div></div>`;
      else if (this.dbs) {
        const q = this.dbSearch.toLowerCase();
        const list = this.dbs.filter((x) => !q || x.name.toLowerCase().includes(q));
        const sel = new Set(d.mode === 'all' ? this.dbs.map((x) => x.name).filter((n) => !d.exclude.includes(n)) : d.list);
        const missing = d.mode === 'selected' ? d.list.filter((n) => !this.dbs.some((x) => x.name === n)) : [];
        dbArea = `
          <div class="db-toolbar">
            <div class="search" style="flex:1">${I('search', 'sm')}<input id="wz-dbq" class="input" style="width:100%" placeholder="Cari database…" value="${esc(this.dbSearch)}" data-wz-input="dbSearch"/></div>
            <button class="btn sm ghost" data-act="wz-db-all">Pilih semua</button>
            <button class="btn sm ghost" data-act="wz-db-none">Kosongkan</button>
            <button class="btn sm icon ghost" title="Muat ulang" data-act="wz-db-refresh">${I('refresh', 'sm')}</button>
          </div>
          <div class="db-list">${list.map((x) => `
            <div class="db-item ${sel.has(x.name) ? 'on' : ''}" data-act="wz-db-toggle" data-name="${esc(x.name)}">${CHECK}
              <span class="n">${esc(x.name)}</span><span class="m">${x.tables != null ? `${x.tables} tabel · ` : ''}${fmtBytes(x.size)}</span></div>`).join('') || '<div class="empty small"><p>Tidak ada database yang cocok.</p></div>'}
          </div>
          ${missing.length ? `<div class="hint" style="color:var(--warning);margin-top:8px">${I('alert', 'sm')} Tidak ditemukan di server: ${missing.map(esc).join(', ')}</div>` : ''}
          <div class="hint" style="margin-top:8px">${sel.size} database dipilih${d.mode === 'all' ? ' · database baru yang dibuat nanti juga otomatis ikut dibackup' : ''}.</div>`;
      } else dbArea = '';

      return `
        <div class="row">
          <div class="field"><label>Koneksi database</label>
            <div class="input-group"><select class="input" data-change="wz-conn">${conns.map((c) => `<option value="${c.id}" ${c.id === j.connectionId ? 'selected' : ''}>${esc(c.name)} — ${typeLabel(c.type)}</option>`).join('')}</select>
            <button class="btn icon" title="Koneksi baru" data-act="wz-new-conn">${I('plus', 'sm')}</button></div></div>
          <div class="field"><label>Nama jadwal</label><input class="input" id="wz-name" data-wz="name" value="${esc(j.name)}" placeholder="mis. Backup Harian Produksi"/></div>
        </div>
        <div class="field"><label>Database yang dibackup</label>
          <div class="seg full" style="margin-bottom:12px">
            <button class="${d.mode === 'selected' ? 'on' : ''}" data-act="wz-dbmode" data-v="selected">${I('db', 'sm')}Pilih database tertentu</button>
            <button class="${d.mode === 'all' ? 'on' : ''}" data-act="wz-dbmode" data-v="all">${I('layers', 'sm')}Semua database (otomatis)</button>
          </div>
          ${dbArea}
        </div>`;
    },

    // ----- Step 2: jadwal -----
    step1() {
      const s = this.job.schedule;
      const t = s.type;
      const timesEditor = `
        <div class="field"><label>Jam backup</label>
          <div class="times">
            ${(s.times || []).map((tm, i) => `
              <div class="time-slot">${I('clock', 'sm')}<input type="time" id="wz-time-${i}" data-wz-time="${i}" value="${esc(tm)}" title="Klik untuk mengubah jam"/>
                ${s.times.length > 1 ? `<button data-act="wz-time-del" data-i="${i}" title="Hapus jam ini">${I('x', 'sm')}</button>` : ''}</div>`).join('')}
            <button class="btn sm" data-act="wz-time-add">${I('plus', 'sm')}Tambah jam</button>
          </div>
          <div class="hint">Klik jam untuk mengubahnya sesuai kebutuhan. Bisa lebih dari satu jam per hari, mis. 02:00 dan 14:00.</div></div>`;
      let detail = '';
      if (t === 'once') {
        detail = `<div class="field"><label>Waktu backup</label><input type="datetime-local" class="input" style="max-width:280px" data-wz-dt="startAt" value="${toLocalInput(s.startAt)}"/><div class="hint">Backup dijalankan satu kali pada waktu ini.</div></div>`;
      } else if (t === 'interval') {
        detail = `
          <div class="field"><label>Ulangi setiap</label>
            <div class="input-group" style="max-width:320px"><input type="number" min="1" class="input" id="wz-every" data-wz-num="every" value="${esc(s.every)}"/>
            <select class="input" data-change="wz-unit">${[['minutes', 'Menit'], ['hours', 'Jam'], ['days', 'Hari']].map(([v, l]) => `<option value="${v}" ${s.unit === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
          <div class="field"><label>Mulai pada</label><input type="datetime-local" class="input" style="max-width:280px" data-wz-dt="startAt" value="${toLocalInput(s.startAt)}"/><div class="hint">Backup pertama berjalan pada waktu ini, lalu berulang sesuai interval.</div></div>`;
      } else {
        if (t === 'weekly') {
          detail += `<div class="field"><label>Hari</label><div class="day-picker">${DAY_ORDER.map((d) => `<button class="${(s.days || []).map(Number).includes(d) ? 'on' : ''}" data-act="wz-day" data-d="${d}">${DAY_SHORT[d]}</button>`).join('')}</div></div>`;
        }
        if (t === 'monthly') {
          detail += `<div class="field"><label>Tanggal</label><select class="input" style="max-width:220px" data-change="wz-dom">
            ${Array.from({ length: 31 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${String(s.dayOfMonth) === String(n) ? 'selected' : ''}>Tanggal ${n}</option>`).join('')}
            <option value="last" ${s.dayOfMonth === 'last' ? 'selected' : ''}>Hari terakhir bulan</option></select>
            <div class="hint">Jika bulan tidak memiliki tanggal tersebut (mis. 31), backup dijalankan di hari terakhir bulan itu.</div></div>`;
        }
        detail += timesEditor;
        detail += `<div class="field"><label>Mulai berlaku sejak</label><input type="datetime-local" class="input" style="max-width:280px" data-wz-dt="startAt" value="${toLocalInput(s.startAt)}"/><div class="hint">Jadwal tidak akan berjalan sebelum waktu ini.</div></div>`;
      }
      return `
        <div class="label" style="margin-bottom:8px">Pilihan cepat</div>
        <div class="presets">
          <button class="preset" data-act="wz-preset" data-p="daily2">${I('zap', 'sm')}Setiap hari 02:00</button>
          <button class="preset" data-act="wz-preset" data-p="twice">${I('zap', 'sm')}2× sehari (00:00 & 12:00)</button>
          <button class="preset" data-act="wz-preset" data-p="h6">${I('zap', 'sm')}Setiap 6 jam</button>
          <button class="preset" data-act="wz-preset" data-p="weekly">${I('zap', 'sm')}Mingguan, Minggu 01:00</button>
          <button class="preset" data-act="wz-preset" data-p="monthly">${I('zap', 'sm')}Bulanan, tgl 1 01:00</button>
        </div>
        <div style="display:grid;grid-template-columns:minmax(0,1fr) 270px;gap:22px;align-items:start">
          <div>
            <div class="field"><label>Frekuensi</label><div class="seg">${SCHED_TYPES.map(([v, l]) => `<button class="${t === v ? 'on' : ''}" data-act="wz-stype" data-v="${v}">${l}</button>`).join('')}</div></div>
            ${detail}
          </div>
          <div class="preview" id="wz-preview">${this.previewHtml()}</div>
        </div>`;
    },
    previewHtml() {
      const s = this.job.schedule;
      const runs = Sched.upcoming(s, 5);
      return `<h4>Pratinjau jadwal</h4><div class="desc">${esc(Sched.describe(s))}</div>
        ${runs.length ? `<ol>${runs.map((d) => `<li><span>${fmtDayTime(d.toISOString())}</span><span>${rel(d.toISOString())}</span></li>`).join('')}</ol>`
          : `<div class="err-text">${I('alert', 'sm')} Tidak ada jadwal mendatang. ${s.type === 'once' ? 'Pilih waktu di masa depan.' : ''}</div>`}`;
    },

    // ----- Step 3: penyimpanan -----
    step2() {
      const j = this.job;
      const o = j.options;
      const r = j.retention;
      const c = connById(j.connectionId);
      const sample = (j.databases.mode === 'selected' && j.databases.list[0]) || (this.dbs && this.dbs[0] && this.dbs[0].name) || 'nama_db';
      const now = new Date();
      const stampStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-00`;
      const ex = joinPath(j.destination, o.subfolderPerDb ? safeName(sample) : '', `${safeName(sample)}_${stampStr}.sql${o.gzip ? '.gz' : ''}`);
      return `
        <div class="field"><label>Folder penyimpanan</label>
          <div class="input-group"><input class="input mono" id="wz-dest" data-wz="destination" value="${esc(j.destination)}" placeholder="D:\\Backup\\Database"/>
          <button class="btn" data-act="wz-browse">${I('folder', 'sm')}Pilih folder…</button></div>
          <div class="hint">Contoh file: <span class="mono selectable" id="wz-example">${esc(ex)}</span></div>
          <div class="hint">Bisa folder lokal, drive eksternal, atau folder jaringan (mis. <span class="mono">\\\\NAS\\backup</span>). Folder sinkron seperti Google Drive/OneDrive juga bisa.</div></div>

        <div class="row">
          <div class="field"><label>Retensi (pembersihan otomatis)</label>
            <div class="seg full">${[['none', 'Simpan semua'], ['count', 'Jumlah terakhir'], ['days', 'Berdasarkan hari']].map(([v, l]) => `<button class="${r.mode === v ? 'on' : ''}" data-act="wz-ret" data-v="${v}">${l}</button>`).join('')}</div>
            ${r.mode !== 'none' ? `<div class="input-group" style="margin-top:8px;align-items:center"><span class="muted">${r.mode === 'count' ? 'Simpan' : 'Hapus backup lebih lama dari'}</span>
              <input type="number" min="1" class="input" id="wz-retv" style="width:90px" data-wz-ret="value" value="${esc(r.value)}"/>
              <span class="muted">${r.mode === 'count' ? 'backup terbaru per database' : 'hari'}</span></div>` : '<div class="hint" style="margin-top:8px">File backup lama tidak akan pernah dihapus.</div>'}
          </div>
          <div class="field"><label>Format file</label>
            <div class="seg full"><button class="${!o.gzip ? 'on' : ''}" data-act="wz-gzip" data-v="0">${I('file', 'sm')}.sql (teks)</button><button class="${o.gzip ? 'on' : ''}" data-act="wz-gzip" data-v="1">${I('layers', 'sm')}.sql.gz (terkompres)</button></div>
            <div class="hint" style="margin-top:8px">${o.gzip ? 'Ukuran 5–10× lebih kecil. Ekstrak dengan 7-Zip/WinRAR sebelum diimport.' : 'File .sql biasa, bisa langsung diimport via phpMyAdmin, HeidiSQL, dll.'}</div>
          </div>
        </div>

        <div class="label" style="margin:4px 0 2px">Opsi lanjutan</div>
        <div>
          ${wzToggle('subfolderPerDb', 'Buat subfolder per database', 'Setiap database disimpan di foldernya sendiri agar rapi.', o.subfolderPerDb)}
          ${wzToggle('createDatabase', 'Sertakan CREATE DATABASE', 'File backup akan membuat database otomatis saat di-restore.', o.createDatabase)}
          ${wzToggle('dropTable', 'Sertakan DROP TABLE IF EXISTS', 'Tabel lama ditimpa saat restore, sehingga hasil restore selalu identik dengan backup.', o.dropTable)}
          ${wzToggle('stripDefiner', c && c.type === 'postgres' ? 'Tanpa owner (--no-owner)' : 'Hapus DEFINER dari view/trigger/routine', 'Memudahkan restore ke server lain dengan user yang berbeda.', o.stripDefiner)}
          ${c && c.type !== 'postgres' ? `
          <div class="check-row"><div class="grow"><div class="t">Engine backup</div><div class="s">Engine bawaan tidak membutuhkan instalasi apapun. Pilih mysqldump jika ingin memakai tool resmi.</div></div>
            <div class="seg"><button class="${o.engine !== 'tool' ? 'on' : ''}" data-act="wz-engine" data-v="builtin">Bawaan</button><button class="${o.engine === 'tool' ? 'on' : ''}" data-act="wz-engine" data-v="tool">mysqldump</button></div></div>` : ''}
        </div>`;
    },

    // ----- Step 4: ringkasan -----
    step3() {
      const j = this.job;
      const c = connById(j.connectionId);
      const d = j.databases;
      const next = Sched.nextRun(j.schedule, new Date());
      const r = j.retention;
      const row = (k, v, step) => `<div class="sr"><div class="k">${k}</div><div class="v">${v}</div><button class="btn sm ghost" data-act="wz-step" data-i="${step}">Ubah</button></div>`;
      return `
        <div class="summary">
          ${row('Nama', esc(j.name), 0)}
          ${row('Koneksi', c ? `${esc(c.name)} <span class="muted" style="font-weight:500">(${typeLabel(c.type)})</span>` : '-', 0)}
          ${row('Database', d.mode === 'all' ? `Semua database${d.exclude.length ? ` <span class="muted" style="font-weight:500">kecuali ${d.exclude.map(esc).join(', ')}</span>` : ''}` : d.list.map((n) => `<span class="chip" style="margin:2px">${esc(n)}</span>`).join(''), 0)}
          ${row('Jadwal', `${esc(Sched.describe(j.schedule))}<div class="muted" style="font-weight:500;font-size:12.5px;margin-top:2px">Berikutnya: ${next ? `${fmtDayTime(next.toISOString())} (${rel(next.toISOString())})` : '-'}</div>`, 1)}
          ${row('Disimpan ke', `<span class="mono">${esc(j.destination)}</span>`, 2)}
          ${row('Format', `${j.options.gzip ? '.sql.gz (terkompres)' : '.sql'} · ${r.mode === 'count' ? `simpan ${r.value} terakhir` : r.mode === 'days' ? `simpan ${r.value} hari` : 'simpan semua'}`, 2)}
        </div>
        <div style="margin-top:14px">
          ${`<div class="check-row"><div class="grow"><div class="t">Aktifkan jadwal</div><div class="s">Jadwal yang dijeda tidak akan berjalan otomatis.</div></div>
            <label class="switch"><input type="checkbox" data-change="wz-enabled" ${j.enabled ? 'checked' : ''}/><span></span></label></div>`}
          <div class="check-row"><div class="grow"><div class="t">Jalankan backup pertama sekarang</div><div class="s">Langsung uji jadwal ini setelah disimpan untuk memastikan semuanya berfungsi.</div></div>
            <label class="switch"><input type="checkbox" data-change="wz-runnow" ${this.runNow ? 'checked' : ''}/><span></span></label></div>
        </div>`;
    },

    validate(step) {
      const j = this.job;
      if (step === 0) {
        if (!j.connectionId || !connById(j.connectionId)) return 'Pilih koneksi database.';
        if (j.databases.mode === 'selected' && !j.databases.list.length) return 'Pilih minimal satu database.';
        if (!j.name.trim()) this.autoName(true);
        if (!j.name.trim()) return 'Isi nama jadwal.';
      }
      if (step === 1) {
        const s = j.schedule;
        s.times = [...new Set((s.times || []).filter(Boolean))].sort();
        if ((s.type === 'daily' || s.type === 'weekly' || s.type === 'monthly') && !(s.times || []).length) return 'Tambahkan minimal satu jam backup.';
        if (s.type === 'weekly' && !(s.days || []).length) return 'Pilih minimal satu hari.';
        if (!Sched.nextRun(s, new Date())) return s.type === 'once' ? 'Waktu backup harus di masa depan.' : 'Jadwal tidak valid.';
      }
      if (step === 2) {
        if (!j.destination.trim()) return 'Tentukan folder penyimpanan.';
        if (j.retention.mode !== 'none' && !(Number(j.retention.value) >= 1)) return 'Nilai retensi minimal 1.';
      }
      return null;
    },

    autoName(force) {
      if (this.nameTouched && !force) return;
      const d = this.job.databases;
      const s = this.job.schedule;
      const freq = { once: 'Sekali', interval: 'Berkala', daily: 'Harian', weekly: 'Mingguan', monthly: 'Bulanan' }[s.type] || '';
      let target = '';
      if (d.mode === 'all') target = 'Semua DB';
      else if (d.list.length === 1) target = d.list[0];
      else if (d.list.length > 1) target = `${d.list[0]} +${d.list.length - 1}`;
      if (!target) return;
      this.job.name = `Backup ${freq} ${target}`.replace(/\s+/g, ' ').trim();
      const el = $('#wz-name');
      if (el && document.activeElement !== el) el.value = this.job.name;
    },

    async loadDbs() {
      const c = connById(this.job.connectionId);
      if (!c) return;
      this.dbLoading = true; this.dbError = null; renderModal();
      try { this.dbs = await api.listDatabases({ id: c.id }); }
      catch (e) { this.dbError = e.message; this.dbs = null; }
      this.dbLoading = false;
      if (topModal() === W) renderModal();
    },

    updatePreview() {
      const el = $('#wz-preview');
      if (el) el.innerHTML = this.previewHtml();
    },

    actions: {
      'wz-step'(el) {
        const i = Number(el.dataset.i);
        if (i > W.step) {
          for (let s = W.step; s < i; s++) {
            const err = W.validate(s);
            if (err) { toast(err, 'err'); W.step = s; renderModal(); return; }
          }
        }
        W.step = i; W.maxStep = Math.max(W.maxStep, i); W._keepScroll = false; renderModal();
      },
      'wz-next'() {
        const err = W.validate(W.step);
        if (err) { toast(err, 'err'); return; }
        W.step++; W.maxStep = Math.max(W.maxStep, W.step); W._keepScroll = false; renderModal();
      },
      'wz-back'() { W.step--; W._keepScroll = false; renderModal(); },
      'wz-new-conn'() {
        openConnModal(null, (saved) => {
          W.job.connectionId = saved.id;
          W.dbs = null;
          W.job.databases.list = [];
          W.loadDbs();
        });
      },
      'wz-dbmode'(el) { W.job.databases.mode = el.dataset.v; W.autoName(); renderModal(); },
      'wz-db-toggle'(el) {
        const n = el.dataset.name;
        const d = W.job.databases;
        if (d.mode === 'all') {
          d.exclude = d.exclude.includes(n) ? d.exclude.filter((x) => x !== n) : [...d.exclude, n];
        } else {
          d.list = d.list.includes(n) ? d.list.filter((x) => x !== n) : [...d.list, n];
        }
        W.autoName();
        renderModal();
      },
      'wz-db-all'() {
        const d = W.job.databases;
        if (d.mode === 'all') d.exclude = [];
        else d.list = [...new Set([...d.list, ...W.dbs.map((x) => x.name)])];
        W.autoName(); renderModal();
      },
      'wz-db-none'() {
        const d = W.job.databases;
        if (d.mode === 'all') d.exclude = W.dbs.map((x) => x.name);
        else d.list = [];
        W.autoName(); renderModal();
      },
      'wz-db-refresh'() { W.loadDbs(); },
      'wz-stype'(el) {
        const s = W.job.schedule;
        s.type = el.dataset.v;
        if (s.type === 'once' && new Date(s.startAt) <= new Date()) s.startAt = nowRounded(30);
        if (!(s.times || []).length) s.times = ['02:00'];
        W.autoName(); renderModal();
      },
      'wz-preset'(el) {
        const s = W.job.schedule;
        const p = el.dataset.p;
        s.startAt = nowRounded();
        if (p === 'daily2') Object.assign(s, { type: 'daily', times: ['02:00'] });
        if (p === 'twice') Object.assign(s, { type: 'daily', times: ['00:00', '12:00'] });
        if (p === 'h6') Object.assign(s, { type: 'interval', every: 6, unit: 'hours', startAt: nowRounded(5) });
        if (p === 'weekly') Object.assign(s, { type: 'weekly', days: [0], times: ['01:00'] });
        if (p === 'monthly') Object.assign(s, { type: 'monthly', dayOfMonth: 1, times: ['01:00'] });
        W.autoName(); renderModal();
      },
      'wz-day'(el) {
        const s = W.job.schedule;
        const d = Number(el.dataset.d);
        const days = (s.days || []).map(Number);
        s.days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
        renderModal();
      },
      'wz-time-add'() {
        // Slot baru = 1 jam setelah jam terakhir yang belum dipakai; user bisa langsung mengubahnya.
        const s = W.job.schedule;
        const last = s.times.length ? s.times[s.times.length - 1] : '01:00';
        let h = parseInt(last, 10) || 0;
        let v;
        for (let k = 0; k < 24; k++) {
          h = (h + 1) % 24;
          v = `${pad(h)}:${last.split(':')[1] || '00'}`;
          if (!s.times.includes(v)) break;
        }
        s.times = [...s.times, v];
        renderModal();
        const el = $(`#wz-time-${s.times.length - 1}`);
        if (el) el.focus();
      },
      'wz-time-del'(el) {
        const s = W.job.schedule;
        s.times = s.times.filter((_, i) => i !== Number(el.dataset.i));
        renderModal();
      },
      async 'wz-browse'() {
        const p = await api.pickFolder(W.job.destination);
        if (p) { W.job.destination = p; renderModal(); }
      },
      'wz-ret'(el) {
        const r = W.job.retention;
        r.mode = el.dataset.v;
        if (r.mode === 'count' && !(r.value > 0)) r.value = 14;
        if (r.mode === 'days' && !(r.value > 0)) r.value = 30;
        renderModal();
      },
      'wz-gzip'(el) { W.job.options.gzip = el.dataset.v === '1'; renderModal(); },
      'wz-engine'(el) { W.job.options.engine = el.dataset.v; renderModal(); },
      async 'wz-save'() {
        for (let s = 0; s < 3; s++) {
          const err = W.validate(s);
          if (err) { toast(err, 'err'); W.step = s; renderModal(); return; }
        }
        W.saving = true; renderModal();
        try {
          const saved = await api.saveJob(W.job);
          closeModal();
          toast(W.isNew ? 'Jadwal backup dibuat' : 'Perubahan disimpan');
          if (W.runNow) { await api.runJob(saved.id); toast('Backup pertama dimulai…', 'info'); }
          if (S.page !== 'jobs' && S.page !== 'dashboard') go('jobs');
          await refresh(true);
        } catch (e) {
          W.saving = false; renderModal();
          toast(e.message, 'err');
        }
      },
    },
    // perubahan input tanpa re-render (supaya fokus tetap)
    onInput(el) {
      const j = W.job;
      if (el.dataset.wz) {
        j[el.dataset.wz] = el.value;
        if (el.dataset.wz === 'name') W.nameTouched = true;
        if (el.dataset.wz === 'destination') {
          const ex = $('#wz-example');
          if (ex) { W._keepScroll = true; }
        }
      }
      if (el.dataset.wzInput) {
        W[el.dataset.wzInput] = el.value;
        if (el.dataset.wzInput === 'dbSearch') renderModal();
      }
      if (el.dataset.wzNum) { j.schedule[el.dataset.wzNum] = Math.max(1, parseInt(el.value, 10) || 1); W.updatePreview(); }
      if (el.dataset.wzTime && el.value) { j.schedule.times[Number(el.dataset.wzTime)] = el.value; W.updatePreview(); }
      if (el.dataset.wzDt) { j.schedule[el.dataset.wzDt] = fromLocalInput(el.value); W.updatePreview(); }
      if (el.dataset.wzRet) j.retention.value = Math.max(1, parseInt(el.value, 10) || 1);
    },
    onChange(el) {
      const act = el.dataset.change;
      const j = W.job;
      if (act === 'wz-conn') { j.connectionId = el.value; j.databases.list = []; j.databases.exclude = []; W.dbs = null; W.loadDbs(); }
      if (act === 'wz-unit') { j.schedule.unit = el.value; W.updatePreview(); }
      if (act === 'wz-dom') { j.schedule.dayOfMonth = el.value === 'last' ? 'last' : Number(el.value); W.updatePreview(); }
      if (act === 'wz-enabled') j.enabled = el.checked;
      if (act === 'wz-runnow') W.runNow = el.checked;
      if (act === 'wz-tog') { j.options[el.dataset.key] = el.checked; if (W.step === 2) renderModal(); }
      if (el.dataset.wz === 'destination') renderModal();
    },
  };
  openModal(W);
  if (W.job.connectionId && connById(W.job.connectionId)) W.loadDbs();
}

const wzToggle = (key, t, s, on) => `
  <div class="check-row"><div class="grow"><div class="t">${t}</div><div class="s">${s}</div></div>
  <label class="switch"><input type="checkbox" data-change="wz-tog" data-key="${key}" ${on ? 'checked' : ''}/><span></span></label></div>`;

// ====================================================================
// Global actions
// ====================================================================
const ACTIONS = {
  nav: (el) => go(el.dataset.id),
  'new-job'() {
    if (!cfg().connections.length) {
      openConnModal(null, () => openWizard(null));
      toast('Tambahkan koneksi database terlebih dahulu.', 'info');
      return;
    }
    openWizard(null);
  },
  'edit-job': (el) => openWizard(cfg().jobs.find((j) => j.id === el.dataset.id)),
  async 'run-job'(el) {
    await api.runJob(el.dataset.id);
    toast('Backup dimulai…', 'info');
    setTimeout(() => refresh(), 400);
  },
  async 'cancel-job'(el) {
    const ok = await confirmBox({ title: 'Hentikan backup?', message: 'Proses backup yang sedang berjalan akan dihentikan dan file yang belum selesai dihapus.', okText: 'Hentikan', danger: true });
    if (ok) { await api.cancelJob(el.dataset.id); toast('Menghentikan backup…', 'info'); }
  },
  'job-menu'(el) {
    const j = cfg().jobs.find((x) => x.id === el.dataset.id);
    showMenu(el, [
      { icon: 'edit', label: 'Ubah jadwal', run: () => openWizard(j) },
      { icon: 'copy', label: 'Duplikat', run: () => openWizard(j, { duplicate: true }) },
      { icon: 'folder', label: 'Buka folder backup', run: () => api.openPath(j.destination) },
      { icon: 'history', label: 'Lihat riwayat', run: () => { S.hist = { q: '', job: j.id, status: '' }; go('history'); } },
      '-',
      { icon: 'trash', label: 'Hapus jadwal', danger: true, run: () => ACTIONS['del-job']({ dataset: { id: j.id } }) },
    ]);
  },
  async 'del-job'(el) {
    const j = cfg().jobs.find((x) => x.id === el.dataset.id);
    const ok = await confirmBox({ title: 'Hapus jadwal backup?', message: `Jadwal <b>${esc(j.name)}</b> akan dihapus. File backup yang sudah ada <b>tidak</b> ikut terhapus.`, okText: 'Hapus jadwal', danger: true });
    if (!ok) return;
    await api.deleteJob(j.id);
    toast('Jadwal dihapus');
    refresh(true);
  },
  'new-conn': () => openConnModal(null),
  'edit-conn': (el) => openConnModal(connById(el.dataset.id)),
  async 'del-conn'(el) {
    const c = connById(el.dataset.id);
    const ok = await confirmBox({ title: 'Hapus koneksi?', message: `Koneksi <b>${esc(c.name)}</b> akan dihapus.`, okText: 'Hapus', danger: true });
    if (!ok) return;
    try { await api.deleteConnection(c.id); toast('Koneksi dihapus'); refresh(true); } catch (e) { toast(e.message, 'err'); }
  },
  async 'test-conn-card'(el) {
    const btn = el;
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spin" style="width:13px;height:13px"></span>Menguji…';
    try {
      const r = await api.testConnection({ id: el.dataset.id });
      toast(`Terhubung · ${r.version} · ${r.ms} ms`);
    } catch (e) { toast(e.message, 'err'); }
    btn.disabled = false;
    btn.innerHTML = old;
  },
  'hist-row'(el) {
    const id = el.dataset.id;
    if (S.expanded.has(id)) S.expanded.delete(id); else S.expanded.add(id);
    renderPage();
  },
  'show-file': (el) => api.showItem(el.dataset.path),
  'open-path': (el) => api.openPath(el.dataset.path),
  async 'clear-history'() {
    const ok = await confirmBox({ title: 'Bersihkan riwayat?', message: 'Semua catatan riwayat akan dihapus. File backup tidak terpengaruh.', okText: 'Bersihkan', danger: true });
    if (!ok) return;
    await api.clearHistory();
    await loadHistory();
    refresh(true);
  },
  async 'set-notify'(el) { await api.saveSettings({ notify: el.dataset.v }); refresh(true); },
  async 'set-theme'(el) { await api.saveSettings({ theme: el.dataset.v }); refresh(true); },
  async 'pick-default-dest'() {
    const p = await api.pickFolder(settings().defaultDestination);
    if (p) { await api.saveSettings({ defaultDestination: p }); toast('Folder default disimpan'); refresh(true); }
  },
  async 'tool-detect'() { S.tools = null; renderPage(); await loadSettingsExtras(); toast('Deteksi selesai', 'info'); },
  async 'tool-browse'(el) {
    const p = await api.pickFile({ title: `Pilih ${el.dataset.name}` });
    if (p) { await api.saveSettings({ [el.dataset.key]: p }); await loadSettingsExtras(); refresh(true); }
  },
  async 'svc-install'() {
    const ok = await confirmBox({
      title: 'Pasang Service Windows?',
      message: 'BaseUp akan didaftarkan sebagai layanan sistem (Task Scheduler, akun SYSTEM) yang berjalan sejak komputer menyala, tanpa perlu login. Windows akan meminta izin Administrator.<br><br><span class="muted">Catatan: akun SYSTEM tidak bisa mengakses drive jaringan yang di-map (mis. Z:). Gunakan path UNC seperti \\\\server\\folder.</span>',
      okText: 'Pasang service',
    });
    if (!ok) return;
    toast('Menunggu persetujuan Administrator…', 'info');
    const r = await api.installService();
    if (r.ok) toast('Service terpasang & berjalan'); else toast(r.error, 'err');
    await loadSettingsExtras();
  },
  async 'svc-uninstall'() {
    const ok = await confirmBox({ title: 'Copot Service Windows?', message: 'Backup terjadwal akan kembali dijalankan oleh aplikasi di tray (selama aplikasi berjalan).', okText: 'Copot service', danger: true });
    if (!ok) return;
    const r = await api.uninstallService();
    if (r.ok) toast('Service dicopot'); else toast(r.error, 'err');
    await loadSettingsExtras();
  },
  async 'svc-restart'() {
    const r = await api.restartService();
    if (r.ok) toast('Service di-restart'); else toast(r.error, 'err');
    await loadSettingsExtras();
  },
  async 'quit-app'() {
    const ok = await confirmBox({ title: 'Keluar dari BaseUp?', message: 'Scheduler di aplikasi ini akan berhenti. Jika Service Windows tidak terpasang, backup terjadwal tidak akan berjalan sampai BaseUp dibuka lagi.', okText: 'Keluar', danger: true });
    if (ok) api.quit();
  },
  'modal-close'() {
    const m = closeModal();
    if (m && m.onClose) m.onClose();
  },
};

// ====================================================================
// Event delegation
// ====================================================================
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) {
    const act = el.dataset.act;
    const m = topModal();
    const inModal = el.closest('#modal-root');
    const fn = (inModal && m && m.actions && m.actions[act]) || ACTIONS[act];
    if (fn) {
      e.preventDefault();
      Promise.resolve(fn(el, e)).catch((err) => toast(err.message || String(err), 'err'));
    }
    return;
  }
  if (e.target.matches('[data-overlay]')) {
    const m = topModal();
    if (m && m.type === 'confirm') ACTIONS['modal-close']();
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  const m = topModal();
  if (el.closest('#modal-root') && m) {
    if (m.type === 'wizard') m.onInput(el);
    if (m.type === 'conn' && el.dataset.cn) { m.d[el.dataset.cn] = el.value; m.result = null; }
    return;
  }
  if (el.dataset.input === 'hist-q') { S.hist.q = el.value; renderPage(); }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  const m = topModal();
  if (el.closest('#modal-root') && m) {
    if (m.type === 'wizard') m.onChange(el);
    if (m.type === 'conn' && el.dataset.cnCheck) m.d[el.dataset.cnCheck] = el.checked;
    return;
  }
  const act = el.dataset.change;
  try {
    if (act === 'toggle-job') {
      await api.setJobEnabled({ id: el.dataset.id, enabled: el.checked });
      toast(el.checked ? 'Jadwal diaktifkan' : 'Jadwal dijeda', 'info');
      refresh(true);
    }
    if (act === 'hist-job') { S.hist.job = el.value; renderPage(); }
    if (act === 'hist-status') { S.hist.status = el.value; renderPage(); }
    if (act === 'set-toggle') { await api.saveSettings({ [el.dataset.key]: el.checked }); toast('Pengaturan disimpan'); refresh(true); }
    if (act === 'set-dest') { await api.saveSettings({ defaultDestination: el.value.trim() }); toast('Folder default disimpan'); refresh(true); }
    if (act === 'set-tool') { await api.saveSettings({ [el.dataset.key]: el.value.trim() }); await loadSettingsExtras(); }
  } catch (err) { toast(err.message, 'err'); }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && topModal()) ACTIONS['modal-close']();
});

// ====================================================================
// Boot
// ====================================================================
(async function boot() {
  await loadHistory();
  await refresh(true);
  setInterval(() => refresh(), 1000);
  setInterval(() => { if (S.page === 'settings' && !topModal()) api.serviceStatus().then((s) => { const changed = JSON.stringify(s) !== JSON.stringify(S.service); S.service = s; if (changed) renderPage(); }).catch(() => {}); }, 8000);
  api.onHistoryUpdated(async () => { await loadHistory(); refresh(true); });
})();
