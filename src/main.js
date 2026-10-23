'use strict';
const path = require('path');
const fs = require('fs');
const { app } = require('electron');

// ---------- Mode headless (service) ----------
if (process.argv.includes('--agent')) {
  app.disableHardwareAcceleration();
  app.on('window-all-closed', (e) => e.preventDefault());
  require('./agent').runAgent();
  return;
}

const { BrowserWindow, Tray, Menu, ipcMain, dialog, shell, Notification, nativeImage, nativeTheme } = require('electron');
const store = require('./core/store');
const { BackupEngine, drivers } = require('./core/engine');
const { findTool } = require('./core/tools');
const service = require('./service');

const ASSETS = path.join(__dirname, '..', 'assets');
const startHidden = process.argv.includes('--hidden');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

app.setAppUserModelId('com.baseup.app');
// Locale Indonesia: input jam/tanggal tampil dalam format 24 jam.
app.commandLine.appendSwitch('lang', 'id');

let win = null;
let tray = null;
let engine = null;
let quitting = false;
let trayHintShown = false;

// ---------- Window ----------
function themeColors() {
  const dark = nativeTheme.shouldUseDarkColors;
  return dark ? { color: '#0f1115', symbolColor: '#e6e8ee' } : { color: '#f6f7fb', symbolColor: '#1f2433' };
}

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 980,
    minHeight: 640,
    show: false,
    title: 'BaseUp',
    icon: path.join(ASSETS, 'icon.png'),
    backgroundColor: themeColors().color,
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...themeColors(), height: 44 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { if (!startHidden) win.show(); });
  win.on('close', (e) => {
    const cfg = store.loadConfig();
    if (!quitting && cfg.settings.closeToTray) {
      e.preventDefault();
      win.hide();
      if (!trayHintShown) {
        trayHintShown = true;
        notify('BaseUp tetap berjalan', 'Backup terjadwal tetap berjalan di latar belakang. Buka lagi lewat ikon di system tray.');
      }
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

function showWindow() {
  if (!win || win.isDestroyed()) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

nativeTheme.on('updated', () => {
  if (win && !win.isDestroyed()) {
    try { win.setTitleBarOverlay(themeColors()); } catch {}
  }
});

// ---------- Tray ----------
function createTray() {
  const img = nativeImage.createFromPath(path.join(ASSETS, 'tray.png'));
  tray = new Tray(img);
  tray.setToolTip('BaseUp - Backup Database Otomatis');
  tray.on('click', showWindow);
  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray) return;
  const cfg = store.loadConfig();
  const status = store.readJson(store.P.status, {});
  const running = Object.keys(status.running || {}).length;
  const lock = store.readJson(store.P.lock, null);
  const ownerLabel = lock && lock.mode === 'agent' ? 'Dijalankan oleh Service Windows' : engine && engine.isOwner() ? 'Dijalankan oleh aplikasi ini' : 'Scheduler tidak aktif';
  const jobItems = cfg.jobs.slice(0, 15).map((j) => ({ label: j.name, click: () => engine.requestRun(j.id) }));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Buka BaseUp', click: showWindow },
    { type: 'separator' },
    { label: running ? `${running} backup sedang berjalan` : 'Tidak ada backup berjalan', enabled: false },
    { label: ownerLabel, enabled: false },
    { type: 'separator' },
    { label: 'Backup sekarang', submenu: jobItems.length ? jobItems : [{ label: 'Belum ada jadwal', enabled: false }] },
    { label: 'Buka folder backup', click: () => shell.openPath(ensureDir(cfg.settings.defaultDestination)) },
    { type: 'separator' },
    { label: 'Keluar dari BaseUp', click: quitApp },
  ]));
}

function ensureDir(d) {
  try { fs.mkdirSync(d, { recursive: true }); } catch {}
  return d;
}

// ---------- Notifikasi ----------
function notify(title, body) {
  if (!Notification.isSupported()) return;
  new Notification({ title, body, icon: path.join(ASSETS, 'icon.png') }).show();
}

let lastHistoryId = null;
function watchHistory() {
  const latest = store.readHistory(1)[0];
  lastHistoryId = latest ? latest.id : null;
  setInterval(() => {
    const items = store.readHistory(20);
    if (!items.length || items[0].id === lastHistoryId) return;
    const fresh = [];
    for (const it of items) { if (it.id === lastHistoryId) break; fresh.push(it); }
    lastHistoryId = items[0].id;
    const mode = store.loadConfig().settings.notify;
    for (const e of fresh.reverse()) {
      const ok = e.status === 'success';
      if (mode === 'none' || (mode === 'failure' && ok)) continue;
      const files = (e.files || []).length;
      if (ok) notify(`Backup berhasil: ${e.jobName}`, `${files} database tersimpan (${fmtBytes(e.totalBytes)}).`);
      else if (e.status === 'partial') notify(`Backup sebagian gagal: ${e.jobName}`, `${e.files.filter((f) => !f.ok).length} dari ${files} database gagal.`);
      else if (e.status === 'cancelled') notify(`Backup dibatalkan: ${e.jobName}`, 'Proses dihentikan.');
      else notify(`Backup gagal: ${e.jobName}`, e.error || 'Lihat riwayat untuk detail.');
    }
    if (win && !win.isDestroyed()) win.webContents.send('history-updated');
  }, 2500);
  setInterval(updateTrayMenu, 5000);
}

function fmtBytes(n) {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
}

// ---------- Auto start ----------
function applyLoginItem(enabled) {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;
  const args = app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'];
  app.setLoginItemSettings({ openAtLogin: !!enabled, path: process.execPath, args });
}

// ---------- IPC ----------
function publicConfig(cfg) {
  return {
    ...cfg,
    connections: cfg.connections.map((c) => ({ ...c, password: '', hasPassword: !!c.password })),
  };
}

function connFromPayload(payload) {
  const cfg = store.loadConfig();
  const existing = payload.id ? cfg.connections.find((c) => c.id === payload.id) : null;
  let password = payload.password;
  if ((password === undefined || password === '') && existing && !payload.clearPassword) password = store.decrypt(existing.password);
  return { ...(existing || {}), ...payload, password: password || '' };
}

const handlers = {
  snapshot() {
    const cfg = store.loadConfig();
    return {
      config: publicConfig(cfg),
      state: store.readJson(store.P.state, {}),
      status: store.readJson(store.P.status, {}),
      lock: store.readJson(store.P.lock, null),
      isOwner: engine.isOwner(),
      dataDir: store.DATA_DIR,
      version: app.getVersion(),
      platform: process.platform,
    };
  },
  history({ limit = 500 } = {}) {
    return store.readHistory(limit);
  },
  clearHistory() {
    store.clearHistory();
    return true;
  },

  saveConnection(payload) {
    const cfg = store.loadConfig();
    const idx = cfg.connections.findIndex((c) => c.id === payload.id);
    const prev = idx >= 0 ? cfg.connections[idx] : null;
    const conn = {
      id: prev ? prev.id : store.uid('con_'),
      name: String(payload.name || '').trim() || `${payload.host}:${payload.port}`,
      type: payload.type === 'postgres' ? 'postgres' : 'mysql',
      host: String(payload.host || '127.0.0.1').trim(),
      port: Number(payload.port) || (payload.type === 'postgres' ? 5432 : 3306),
      user: String(payload.user || '').trim(),
      password: payload.password ? store.encrypt(payload.password) : payload.clearPassword ? '' : prev ? prev.password : '',
      ssl: !!payload.ssl,
      createdAt: prev ? prev.createdAt : new Date().toISOString(),
    };
    if (idx >= 0) cfg.connections[idx] = conn;
    else cfg.connections.push(conn);
    store.saveConfig(cfg);
    return { ...conn, password: '', hasPassword: !!conn.password };
  },
  deleteConnection(id) {
    const cfg = store.loadConfig();
    const used = cfg.jobs.filter((j) => j.connectionId === id);
    if (used.length) throw new Error(`Koneksi masih dipakai oleh: ${used.map((j) => j.name).join(', ')}`);
    cfg.connections = cfg.connections.filter((c) => c.id !== id);
    store.saveConfig(cfg);
    return true;
  },
  async testConnection(payload) {
    const c = connFromPayload(payload);
    const d = drivers[c.type];
    const t = Date.now();
    const r = await d.testConnection(c);
    return { ...r, ms: Date.now() - t };
  },
  async listDatabases(payload) {
    const c = connFromPayload(payload);
    return drivers[c.type].listDatabases(c, { includeSystem: !!payload.includeSystem });
  },

  saveJob(job) {
    const cfg = store.loadConfig();
    const idx = cfg.jobs.findIndex((j) => j.id === job.id);
    const prev = idx >= 0 ? cfg.jobs[idx] : null;
    const clean = {
      id: prev ? prev.id : store.uid('job_'),
      name: String(job.name || 'Backup').trim(),
      enabled: job.enabled !== false,
      connectionId: job.connectionId,
      databases: job.databases,
      schedule: job.schedule,
      destination: job.destination,
      options: job.options,
      retention: job.retention,
      createdAt: prev ? prev.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) cfg.jobs[idx] = clean;
    else cfg.jobs.push(clean);
    store.saveConfig(cfg);
    updateTrayMenu();
    return clean;
  },
  deleteJob(id) {
    const cfg = store.loadConfig();
    cfg.jobs = cfg.jobs.filter((j) => j.id !== id);
    store.saveConfig(cfg);
    updateTrayMenu();
    return true;
  },
  setJobEnabled({ id, enabled }) {
    const cfg = store.loadConfig();
    const j = cfg.jobs.find((x) => x.id === id);
    if (j) { j.enabled = !!enabled; j.updatedAt = new Date().toISOString(); }
    store.saveConfig(cfg);
    return true;
  },
  runJob(id) { engine.requestRun(id); return true; },
  cancelJob(id) { engine.requestCancel(id); return true; },

  saveSettings(partial) {
    const cfg = store.loadConfig();
    cfg.settings = { ...cfg.settings, ...partial };
    store.saveConfig(cfg);
    if ('startWithWindows' in partial) applyLoginItem(partial.startWithWindows);
    if ('theme' in partial) nativeTheme.themeSource = partial.theme;
    return cfg.settings;
  },
  detectTools() {
    const s = store.loadConfig().settings;
    return { mysqldump: findTool('mysqldump', s.mysqldumpPath), pg_dump: findTool('pg_dump', s.pgDumpPath) };
  },
  async pickFolder(defaultPath) {
    const r = await dialog.showOpenDialog(win, { title: 'Pilih folder penyimpanan backup', defaultPath: defaultPath || undefined, properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  },
  async pickFile({ title, defaultPath } = {}) {
    const r = await dialog.showOpenDialog(win, { title, defaultPath: defaultPath || undefined, properties: ['openFile'], filters: [{ name: 'Program', extensions: ['exe', '*'] }] });
    return r.canceled ? null : r.filePaths[0];
  },
  openPath(p) {
    if (!fs.existsSync(p)) ensureDir(p);
    return shell.openPath(p);
  },
  showItem(p) {
    if (fs.existsSync(p)) shell.showItemInFolder(p);
    else shell.openPath(path.dirname(p));
    return true;
  },
  fileExists(p) { return fs.existsSync(p); },

  serviceStatus() { return service.status(); },
  async installService() {
    const r = await service.install(app);
    if (r.ok) {
      const cfg = store.loadConfig();
      cfg.settings.serviceInstalled = true;
      store.saveConfig(cfg);
    }
    return r;
  },
  async uninstallService() {
    const r = await service.uninstall();
    if (r.ok) {
      const cfg = store.loadConfig();
      cfg.settings.serviceInstalled = false;
      store.saveConfig(cfg);
    }
    return r;
  },
  restartService() { return service.restart(); },
  quit() { quitApp(); },
};

for (const [name, fn] of Object.entries(handlers)) {
  ipcMain.handle(name, async (_e, arg) => {
    try {
      return { ok: true, data: await fn(arg) };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : String(e) };
    }
  });
}

// ---------- Lifecycle ----------
async function quitApp() {
  quitting = true;
  if (engine) await engine.stop();
  app.quit();
}

app.on('second-instance', showWindow);
app.on('window-all-closed', (e) => { if (!quitting) e.preventDefault?.(); });
app.on('before-quit', () => { quitting = true; });

app.whenReady().then(() => {
  store.ensureDirs();
  const cfg = store.loadConfig();
  if (!fs.existsSync(store.P.config)) {
    store.saveConfig(cfg);
    applyLoginItem(cfg.settings.startWithWindows);
  }
  nativeTheme.themeSource = cfg.settings.theme || 'system';
  engine = new BackupEngine({ mode: 'desktop' });
  engine.start();
  createTray();
  createWindow();
  watchHistory();
});

app.on('will-quit', () => {
  if (engine) engine.release();
});
