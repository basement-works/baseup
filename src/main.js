"use strict";
// BaseUp by basement — proses utama Electron.
const path = require("path");
const fs = require("fs");
const { app } = require("electron");

// ---------- Mode headless (service) ----------
if (process.argv.includes("--agent")) {
  app.disableHardwareAcceleration();
  app.on("window-all-closed", (e) => e.preventDefault());
  require("./agent").runAgent();
  return;
}

const { BrowserWindow, Tray, Menu, ipcMain, dialog, shell, Notification, nativeImage, nativeTheme, clipboard } = require("electron");
const store = require("./core/store");
const { BackupEngine, drivers } = require("./core/engine");
const { findTool } = require("./core/tools");
const { scan } = require("./core/fswalk");
const { friendlyError, withTimeout } = require("./core/util");
const { createTarget, decryptTarget, SECRET_FIELDS } = require("./core/targets");
const { disconnect: smbDisconnect } = require("./core/targets/smb");
const { resetDriveCache } = require("./core/targets/local");
const service = require("./service");

const ASSETS = path.join(__dirname, "..", "assets");
const startHidden = process.argv.includes("--hidden");

if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

app.setAppUserModelId("com.basement.baseup");
// Locale Indonesia: input jam/tanggal tampil dalam format 24 jam.
app.commandLine.appendSwitch("lang", "id");

let win = null;
let tray = null;
let engine = null;
let quitting = false;
let trayHintShown = false;

// ---------- Window ----------
const TITLEBAR = { light: { color: "#f7f7f8", symbolColor: "#18181b" }, dark: { color: "#1c1c21", symbolColor: "#ececf1" } };
let uiDark = nativeTheme.shouldUseDarkColors;

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 940,
    minHeight: 600,
    show: false,
    title: "BaseUp",
    icon: path.join(ASSETS, "icon.png"),
    backgroundColor: TITLEBAR[uiDark ? "dark" : "light"].color,
    titleBarStyle: "hidden",
    titleBarOverlay: { ...TITLEBAR[uiDark ? "dark" : "light"], height: 40 },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  win.once("ready-to-show", () => {
    if (!startHidden) win.show();
  });
  win.on("close", (e) => {
    const cfg = store.loadConfig();
    if (!quitting && cfg.settings.closeToTray) {
      e.preventDefault();
      win.hide();
      if (!trayHintShown) {
        trayHintShown = true;
        notify("BaseUp tetap berjalan", "Backup terjadwal tetap berjalan di latar belakang. Buka lagi lewat ikon di system tray.");
      }
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
}

function showWindow() {
  if (!win || win.isDestroyed()) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// ---------- Tray ----------
function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(ASSETS, "tray.png")));
  tray.setToolTip("BaseUp — backup otomatis by basement.");
  tray.on("click", showWindow);
  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray) return;
  const cfg = store.loadConfig();
  const status = store.readJson(store.P.status, {});
  const running = Object.keys(status.running || {}).length;
  const lock = store.readJson(store.P.lock, null);
  const ownerLabel = lock && lock.mode === "agent" ? "Dijalankan oleh Service Windows" : engine && engine.isOwner() ? "Scheduler aktif di aplikasi ini" : "Scheduler tidak aktif";
  const jobItems = cfg.jobs.slice(0, 20).map((j) => ({ label: `${j.kind === "files" ? "Folder" : "Database"} · ${j.name}`, click: () => engine.requestRun(j.id) }));
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Buka BaseUp", click: showWindow },
      { type: "separator" },
      { label: running ? `${running} backup sedang berjalan` : "Tidak ada backup berjalan", enabled: false },
      { label: ownerLabel, enabled: false },
      { type: "separator" },
      { label: "Backup sekarang", submenu: jobItems.length ? jobItems : [{ label: "Belum ada jadwal", enabled: false }] },
      { label: "Buka folder backup", click: () => shell.openPath(ensureDir(cfg.settings.defaultDestination)) },
      { type: "separator" },
      { label: "Keluar dari BaseUp", click: quitApp },
    ]),
  );
}

function ensureDir(d) {
  try {
    fs.mkdirSync(d, { recursive: true });
  } catch {}
  return d;
}

// ---------- Notifikasi ----------
function notify(title, body, onClick) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(ASSETS, "icon.png"), silent: false });
  n.on("click", () => {
    showWindow();
    if (onClick) onClick();
  });
  n.show();
}

// Pantau events.jsonl (ditulis engine — di aplikasi ini maupun di service)
// lalu tampilkan notifikasi Windows sesuai pengaturan.
function watchEvents() {
  let lastId = (store.readEvents(1)[0] || {}).id || null;
  let lastHistMtime = store.mtime(store.P.history);
  setInterval(() => {
    const items = store.readEvents(30);
    if (items.length && items[0].id !== lastId) {
      const fresh = [];
      for (const it of items) {
        if (it.id === lastId) break;
        fresh.push(it);
      }
      lastId = items[0].id;
      const mode = store.loadConfig().settings.notify;
      for (const ev of fresh.reverse()) {
        const important = ev.level === "error" || ev.level === "warning";
        if (mode === "none" || (mode === "failure" && !important)) continue;
        notify(ev.title, ev.body || "", () => send("open-event", ev));
      }
      send("events-updated");
    }
    const hm = store.mtime(store.P.history);
    if (hm !== lastHistMtime) {
      lastHistMtime = hm;
      send("history-updated");
    }
  }, 2000);
  setInterval(updateTrayMenu, 5000);
}

// ---------- Auto start ----------
// Autostart hanya untuk aplikasi yang terpasang (bukan saat development / pengujian
// dengan BASEUP_DATA_DIR), dan selalu menunjuk ke exe yang sedang dipakai sehingga
// versi lama tidak ikut menyala saat login.
const LEGACY_LOGIN_NAMES = ["com.baseup.app"];
function applyLoginItem(enabled) {
  if (process.platform !== "win32" && process.platform !== "darwin") return;
  if (!app.isPackaged || process.env.BASEUP_DATA_DIR) return;
  for (const name of LEGACY_LOGIN_NAMES) app.setLoginItemSettings({ openAtLogin: false, name });
  app.setLoginItemSettings({ openAtLogin: !!enabled, path: process.execPath, args: ["--hidden"] });
}

// ---------- IPC ----------
function publicConfig(cfg) {
  const mask = (t) => {
    const o = { ...t };
    for (const f of SECRET_FIELDS) {
      o["has_" + f] = !!o[f];
      o[f] = "";
    }
    return o;
  };
  return {
    ...cfg,
    connections: cfg.connections.map((c) => ({ ...c, password: "", hasPassword: !!c.password })),
    targets: (cfg.targets || []).map(mask),
  };
}

// Target dari payload UI: { targetId } (tersimpan) atau { target } (draf di form).
// Kolom rahasia yang kosong di draf diambil dari versi tersimpan.
function targetFromPayload(payload = {}) {
  const cfg = store.loadConfig();
  const saved = (id) => (cfg.targets || []).find((t) => t.id === id);
  if (payload.target) {
    const draft = { ...payload.target };
    const prev = draft.id ? saved(draft.id) : null;
    for (const f of SECRET_FIELDS) if (!draft[f] && prev && prev[f]) draft[f] = store.decrypt(prev[f]);
    return createTarget(draft);
  }
  if (!payload.targetId) return createTarget(null);
  const t = saved(payload.targetId);
  if (!t) throw new Error("Lokasi simpan tidak ditemukan.");
  return createTarget(decryptTarget(t));
}

async function withTarget(payload, fn) {
  const t = targetFromPayload(payload);
  try {
    return await withTimeout(Promise.resolve().then(() => fn(t)), 45000, "Lokasi simpan tidak merespons (45 dtk)");
  } finally {
    await t.close();
  }
}

function connFromPayload(payload) {
  const cfg = store.loadConfig();
  const existing = payload.id ? cfg.connections.find((c) => c.id === payload.id) : null;
  let password = payload.password;
  if ((password === undefined || password === "") && existing && !payload.clearPassword) password = store.decrypt(existing.password);
  return { ...(existing || {}), ...payload, password: password || "" };
}

const DEFAULT_PORT = { mysql: 3306, postgres: 5432 };

const handlers = {
  snapshot() {
    return {
      config: publicConfig(store.loadConfig()),
      state: store.readJson(store.P.state, {}),
      status: store.readJson(store.P.status, {}),
      health: store.readJson(store.P.health, { items: {} }),
      lock: store.readJson(store.P.lock, null),
      isOwner: engine.isOwner(),
      dataDir: store.DATA_DIR,
      version: app.getVersion(),
      platform: process.platform,
      hostname: require("os").hostname(),
    };
  },
  history({ limit = 500 } = {}) {
    return store.readHistory(limit);
  },
  clearHistory() {
    store.clearHistory();
    return true;
  },
  events({ limit = 50 } = {}) {
    return store.readEvents(limit);
  },
  clearEvents() {
    store.clearEvents();
    return true;
  },
  checkHealth() {
    engine.requestHealth();
    return true;
  },

  saveConnection(payload) {
    const cfg = store.loadConfig();
    const idx = cfg.connections.findIndex((c) => c.id === payload.id);
    const prev = idx >= 0 ? cfg.connections[idx] : null;
    const type = ["postgres", "sqlite"].includes(payload.type) ? payload.type : "mysql";
    const conn = { id: prev ? prev.id : store.uid("con_"), type, createdAt: prev ? prev.createdAt : new Date().toISOString() };
    if (type === "sqlite") {
      conn.path = String(payload.path || "").trim();
      conn.name = String(payload.name || "").trim() || path.basename(conn.path) || "SQLite";
    } else {
      Object.assign(conn, {
        host: String(payload.host || "127.0.0.1").trim(),
        port: Number(payload.port) || DEFAULT_PORT[type],
        user: String(payload.user || "").trim(),
        password: payload.password ? store.encrypt(payload.password) : payload.clearPassword ? "" : prev ? prev.password || "" : "",
        ssl: !!payload.ssl,
      });
      conn.name = String(payload.name || "").trim() || `${conn.host}:${conn.port}`;
    }
    if (idx >= 0) cfg.connections[idx] = conn;
    else cfg.connections.push(conn);
    store.saveConfig(cfg);
    return { ...conn, password: "", hasPassword: !!conn.password };
  },
  deleteConnection(id) {
    const cfg = store.loadConfig();
    const used = cfg.jobs.filter((j) => j.connectionId === id);
    if (used.length) throw new Error(`Koneksi masih dipakai oleh: ${used.map((j) => j.name).join(", ")}`);
    cfg.connections = cfg.connections.filter((c) => c.id !== id);
    store.saveConfig(cfg);
    return true;
  },
  async testConnection(payload) {
    const c = connFromPayload(payload);
    const t = Date.now();
    try {
      const r = await withTimeout(drivers[c.type].testConnection(c), 20000, "Server tidak merespons (20 dtk)");
      return { ...r, ms: Date.now() - t };
    } catch (e) {
      throw new Error(friendlyError(e, c));
    }
  },
  async listDatabases(payload) {
    const c = connFromPayload(payload);
    try {
      return await drivers[c.type].listDatabases(c, { includeSystem: !!payload.includeSystem });
    } catch (e) {
      throw new Error(friendlyError(e, c));
    }
  },

  saveTarget(payload) {
    const cfg = store.loadConfig();
    cfg.targets = cfg.targets || [];
    const idx = cfg.targets.findIndex((t) => t.id === payload.id);
    const prev = idx >= 0 ? cfg.targets[idx] : null;
    const type = ["smb", "sftp", "s3"].includes(payload.type) ? payload.type : "smb";
    const keep = { smb: ["host", "user", "domain"], sftp: ["host", "port", "user"], s3: ["endpoint", "region", "accessKey", "bucket", "pathStyle"] }[type];
    const t = { id: prev ? prev.id : store.uid("tgt_"), type, name: String(payload.name || "").trim(), createdAt: prev ? prev.createdAt : new Date().toISOString() };
    for (const k of keep) if (payload[k] !== undefined) t[k] = typeof payload[k] === "string" ? payload[k].trim() : payload[k];
    for (const f of SECRET_FIELDS) {
      if (payload[f]) t[f] = store.encrypt(payload[f]);
      else if (prev && prev[f] && !payload["clear_" + f]) t[f] = prev[f];
    }
    if (!t.name) t.name = t.host || t.bucket || t.endpoint || type.toUpperCase();
    if (idx >= 0) cfg.targets[idx] = t;
    else cfg.targets.push(t);
    store.saveConfig(cfg);
    // Kredensial share berubah: lepas sesi lama agar login berikutnya memakai akun baru.
    const credChanged = prev && prev.type === "smb" && (prev.host !== t.host || prev.user !== t.user || prev.domain !== t.domain || payload.password);
    if (credChanged) smbDisconnect(prev.host).catch(() => {});
    return publicConfig({ connections: [], targets: [t] }).targets[0];
  },
  copyText(text) {
    clipboard.writeText(String(text || ""));
    return true;
  },
  async saveTextFile({ defaultName, content, title }) {
    const r = await dialog.showSaveDialog(win, { title: title || "Simpan file", defaultPath: path.join(app.getPath("desktop"), defaultName || "file.txt") });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, content, "utf8");
    return r.filePath;
  },
  clearCaches() {
    resetDriveCache();
    return true;
  },
  deleteTarget(id) {
    const cfg = store.loadConfig();
    const used = cfg.jobs.filter((j) => j.targetId === id);
    if (used.length) throw new Error(`Lokasi masih dipakai oleh: ${used.map((j) => j.name).join(", ")}`);
    cfg.targets = (cfg.targets || []).filter((t) => t.id !== id);
    store.saveConfig(cfg);
    return true;
  },
  testTarget(payload) {
    const t0 = Date.now();
    return withTarget(payload, async (t) => ({ ...(await t.test()), ms: Date.now() - t0 }));
  },
  // Isi sebuah folder di lokasi simpan; tanpa path = daftar drive/share/bucket.
  browse(payload) {
    return withTarget(payload, async (t) => {
      await t.prepare();
      if (!payload.path) return { path: "", roots: true, entries: await t.roots() };
      const entries = await t.list(payload.path);
      return { path: payload.path, entries, space: await t.space(payload.path).catch(() => null) };
    });
  },
  makeFolder(payload) {
    return withTarget(payload, async (t) => {
      await t.prepare();
      const p = t.join(payload.path, payload.name);
      await t.mkdir(p);
      return p;
    });
  },
  saveJob(job) {
    const cfg = store.loadConfig();
    const idx = cfg.jobs.findIndex((j) => j.id === job.id);
    const prev = idx >= 0 ? cfg.jobs[idx] : null;
    const common = {
      id: prev ? prev.id : store.uid("job_"),
      kind: job.kind === "files" ? "files" : "database",
      name: String(job.name || "Backup").trim(),
      enabled: job.enabled !== false,
      schedule: job.schedule,
      destination: String(job.destination || "").trim(),
      targetId: job.targetId || null,
      options: job.options || {},
      retention: job.retention,
      createdAt: prev ? prev.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const clean =
      common.kind === "files"
        ? { ...common, sources: (job.sources || []).map((s) => String(s).trim()).filter(Boolean), excludes: job.excludes || [], mode: job.mode === "mirror" ? "mirror" : "zip" }
        : { ...common, connectionId: job.connectionId, databases: job.databases };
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
    if (j) {
      j.enabled = !!enabled;
      j.updatedAt = new Date().toISOString();
    }
    store.saveConfig(cfg);
    return true;
  },
  runJob(id) {
    engine.requestRun(id);
    return true;
  },
  cancelJob(id) {
    engine.requestCancel(id);
    return true;
  },
  // Estimasi isi folder sumber (jumlah file & ukuran) untuk wizard.
  async scanFolder({ path: p, excludes }) {
    const r = await withTimeout(scan(p, excludes, { limit: 300000 }), 60000, "Folder terlalu besar untuk dihitung cepat");
    return { files: r.files.length, bytes: r.totalBytes, truncated: r.truncated, warnings: r.warnings.length };
  },

  saveSettings(partial) {
    const cfg = store.loadConfig();
    cfg.settings = { ...cfg.settings, ...partial };
    store.saveConfig(cfg);
    if ("startWithWindows" in partial) applyLoginItem(partial.startWithWindows);
    if ("theme" in partial) nativeTheme.themeSource = partial.theme;
    return cfg.settings;
  },
  setTitleBar({ dark }) {
    uiDark = !!dark;
    if (win && !win.isDestroyed()) {
      try {
        win.setTitleBarOverlay(TITLEBAR[uiDark ? "dark" : "light"]);
        win.setBackgroundColor(TITLEBAR[uiDark ? "dark" : "light"].color);
      } catch {}
    }
    return true;
  },
  detectTools() {
    const s = store.loadConfig().settings;
    return { mysqldump: findTool("mysqldump", s.mysqldumpPath), pg_dump: findTool("pg_dump", s.pgDumpPath) };
  },
  async pickFolder(defaultPath) {
    const r = await dialog.showOpenDialog(win, { title: "Pilih folder", defaultPath: defaultPath || undefined, properties: ["openDirectory", "createDirectory"] });
    return r.canceled ? null : r.filePaths[0];
  },
  async pickFolders(defaultPath) {
    const r = await dialog.showOpenDialog(win, { title: "Pilih folder yang akan dibackup", defaultPath: defaultPath || undefined, properties: ["openDirectory", "multiSelections"] });
    return r.canceled ? [] : r.filePaths;
  },
  async pickFile({ title, defaultPath, filters } = {}) {
    const r = await dialog.showOpenDialog(win, { title, defaultPath: defaultPath || undefined, properties: ["openFile"], filters: filters || [{ name: "Semua file", extensions: ["*"] }] });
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

  serviceStatus() {
    return service.status();
  },
  async installService() {
    const r = await service.install(app);
    if (r.ok) handlers.saveSettings({ serviceInstalled: true });
    return r;
  },
  async uninstallService() {
    const r = await service.uninstall(app);
    if (r.ok) {
      handlers.saveSettings({ serviceInstalled: false });
      // Kembali ke mode tray: scheduler aplikasi ini langsung mengambil alih.
      engine.takeOver();
    }
    return r;
  },
  restartService() {
    return service.restart();
  },
  quit() {
    quitApp();
  },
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

app.on("second-instance", showWindow);
app.on("window-all-closed", (e) => {
  if (!quitting) e.preventDefault?.();
});
app.on("before-quit", () => {
  quitting = true;
});

app.whenReady().then(() => {
  store.ensureDirs();
  const cfg = store.loadConfig();
  if (!fs.existsSync(store.P.config)) store.saveConfig(cfg);
  applyLoginItem(cfg.settings.startWithWindows);
  nativeTheme.themeSource = cfg.settings.theme || "system";
  uiDark = nativeTheme.shouldUseDarkColors;
  engine = new BackupEngine({ mode: "desktop" });
  engine.start();
  createTray();
  createWindow();
  watchEvents();
});

app.on("will-quit", () => {
  if (engine) engine.release();
});
