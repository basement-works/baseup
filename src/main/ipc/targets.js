"use strict";
// Lokasi simpan: CRUD, tes koneksi, jelajah folder, dan login akun Google Drive / OneDrive.
const { shell } = require("electron");
const store = require("../../core/store");
const oauth = require("../../core/oauth");
const { withTimeout } = require("../../core/util");
const { createTarget, targetFor, SECRET_FIELDS, CLOUD_TYPES } = require("../../core/targets");
const { disconnect: smbDisconnect } = require("../../core/targets/smb");
const { resetDriveCache } = require("../../core/targets/local");
const { BACKUP_FILE } = require("../../core/restore-task");
const { normalizeTarget, maskTarget } = require("../sanitize");
const { showWindow } = require("../window");
const { saveSettings } = require("./settings");

const TARGET_TIMEOUT_MS = 45000;

// Akun cloud yang baru dihubungkan tapi lokasinya belum disimpan. Refresh token
// tidak pernah dikirim ke renderer; form hanya memegang authId.
const pendingAuth = new Map();

const savedTarget = (cfg, id) => (cfg.targets || []).find((t) => t.id === id);

// Target dari payload UI: { targetId } (tersimpan) atau { target } (draf di form).
// Kolom rahasia yang kosong di draf diambil dari versi tersimpan.
function targetFromPayload(payload = {}) {
  const cfg = store.loadConfig();
  if (payload.target) {
    const draft = { ...payload.target };
    const prev = draft.id ? savedTarget(cfg, draft.id) : null;
    for (const f of SECRET_FIELDS) if (!draft[f] && prev && prev[f]) draft[f] = store.decrypt(prev[f]);
    const auth = draft.authId && pendingAuth.get(draft.authId);
    if (auth) Object.assign(draft, auth);
    return createTarget(draft);
  }
  if (!payload.targetId) return createTarget(null);
  return targetFor(cfg, payload.targetId);
}

async function withTarget(payload, fn) {
  const t = targetFromPayload(payload);
  try {
    return await withTimeout(Promise.resolve().then(() => fn(t)), TARGET_TIMEOUT_MS, "Lokasi simpan tidak merespons (45 dtk)");
  } finally {
    await t.close();
  }
}

// Kredensial share berubah: sesi lama harus dilepas agar login berikutnya memakai akun baru.
const smbCredentialsChanged = (prev, t, payload) => prev && prev.type === "smb" && (prev.host !== t.host || prev.user !== t.user || prev.domain !== t.domain || !!payload.password);

module.exports = {
  saveTarget(payload) {
    const cfg = store.loadConfig();
    cfg.targets = cfg.targets || [];
    const idx = cfg.targets.findIndex((t) => t.id === payload.id);
    const prev = idx >= 0 ? cfg.targets[idx] : null;
    const auth = (payload.authId && pendingAuth.get(payload.authId)) || null;
    const t = normalizeTarget(payload, prev, auth);
    if (auth) pendingAuth.delete(payload.authId);
    if (idx >= 0) cfg.targets[idx] = t;
    else cfg.targets.push(t);
    store.saveConfig(cfg);
    if (smbCredentialsChanged(prev, t, payload)) smbDisconnect(prev.host).catch(() => {});
    return maskTarget(t);
  },
  deleteTarget(id) {
    const cfg = store.loadConfig();
    const used = cfg.jobs.filter((j) => j.targetId === id);
    if (used.length) throw new Error(`Lokasi masih dipakai oleh: ${used.map((j) => j.name).join(", ")}`);
    cfg.targets = (cfg.targets || []).filter((t) => t.id !== id);
    store.saveConfig(cfg);
    return true;
  },
  clearCaches() {
    resetDriveCache();
    return true;
  },
  // Login akun Google Drive / OneDrive di browser. Client ID diingat di pengaturan
  // agar lokasi berikutnya tidak perlu mengisi ulang.
  async connectCloud({ provider, clientId, clientSecret, targetId }) {
    if (!CLOUD_TYPES.includes(provider)) throw new Error("Provider tidak dikenal.");
    const cfg = store.loadConfig();
    const prev = targetId ? savedTarget(cfg, targetId) : null;
    const id = String(clientId || "").trim() || (prev && prev.clientId) || "";
    const secret =
      String(clientSecret || "").trim() ||
      (prev && prev.clientSecret ? store.decrypt(prev.clientSecret) : "") ||
      (provider === "gdrive" ? cfg.settings.googleClientSecret || "" : "");
    const r = await oauth.connect(provider, { clientId: id, clientSecret: secret }, (url) => shell.openExternal(url));
    saveSettings(provider === "gdrive" ? { googleClientId: id, googleClientSecret: secret } : { msClientId: id });
    const authId = store.uid("auth_");
    pendingAuth.set(authId, { refreshToken: r.refreshToken, clientId: id, clientSecret: secret, account: r.account });
    showWindow();
    return { authId, account: r.account };
  },
  testTarget(payload) {
    const t0 = Date.now();
    return withTarget(payload, async (t) => ({ ok: true, ...(await t.test()), ms: Date.now() - t0 })).catch((e) => {
      // form menawarkan "Percayai server ini" hanya untuk kasus ini
      if (e.code === "HOST_KEY_CHANGED") return { ok: false, hostKeyChanged: true, error: e.message };
      throw e;
    });
  },
  // Isi sebuah folder di lokasi simpan; tanpa path = daftar drive/share/bucket.
  // files: sertakan file backup di folder itu, terbaru lebih dulu.
  browse(payload) {
    return withTarget(payload, async (t) => {
      await t.prepare();
      if (!payload.path) return { path: "", roots: true, entries: await t.roots() };
      const entries = await t.list(payload.path);
      const files = !payload.files
        ? []
        : (await t.listFiles(payload.path))
            .filter((f) => BACKUP_FILE.test(f.name))
            .sort((a, b) => b.mtimeMs - a.mtimeMs)
            .slice(0, 500)
            .map((f) => ({ name: f.name, path: t.join(payload.path, f.name), size: f.size, mtimeMs: f.mtimeMs, kind: "file" }));
      return { path: payload.path, entries, files, space: await t.space(payload.path).catch(() => null) };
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
};
