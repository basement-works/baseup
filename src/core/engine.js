'use strict';
// BackupEngine: penjadwal + eksekutor backup.
// Hanya SATU proses yang menjadi "pemilik" engine pada satu waktu (dikunci lewat
// engine.lock). Proses lain (mis. UI saat service Windows aktif) cukup membaca
// status dan mengirim perintah lewat folder queue/.
const fs = require('fs');
const path = require('path');
const store = require('./store');
const schedule = require('./schedule');
const { DumpWriter } = require('./writer');

const drivers = {
  mysql: require('./drivers/mysql'),
  postgres: require('./drivers/postgres'),
};

const LOCK_STALE_MS = 25000;
const MAX_PARALLEL = 3;

function pad(n) { return String(n).padStart(2, '0'); }
function stamp(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}
function safeName(s) { return String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_'); }
function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function pidAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function resolveConnection(cfg, id) {
  const c = cfg.connections.find((x) => x.id === id);
  if (!c) return null;
  return { ...c, password: store.decrypt(c.password) };
}

async function resolveDatabases(job, conn) {
  const d = job.databases || {};
  if (d.mode === 'all') {
    const list = await drivers[conn.type].listDatabases(conn);
    const ex = new Set(d.exclude || []);
    return list.map((x) => x.name).filter((n) => !ex.has(n));
  }
  return d.list || [];
}

function applyRetention(dir, db, ret) {
  if (!ret || ret.mode === 'none' || !(Number(ret.value) > 0)) return [];
  const re = new RegExp(`^${escRe(safeName(db))}_\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}\\.sql(\\.gz)?$`);
  let files;
  try {
    files = fs.readdirSync(dir).filter((f) => re.test(f)).sort().reverse();
  } catch {
    return [];
  }
  let remove = [];
  if (ret.mode === 'count') remove = files.slice(Number(ret.value));
  if (ret.mode === 'days') {
    const limit = Date.now() - Number(ret.value) * 86400e3;
    remove = files.filter((f) => {
      try { return fs.statSync(path.join(dir, f)).mtimeMs < limit; } catch { return false; }
    });
    if (remove.length === files.length) remove = remove.slice(1); // selalu sisakan minimal 1 backup
  }
  const deleted = [];
  for (const f of remove) {
    try { fs.unlinkSync(path.join(dir, f)); deleted.push(f); } catch {}
  }
  return deleted;
}

class BackupEngine {
  constructor({ mode = 'desktop', onHistory, onLog } = {}) {
    this.mode = mode; // 'desktop' | 'agent'
    this.onHistory = onHistory || (() => {});
    this.onLog = onLog || (() => {});
    this.owner = false;
    this.cfg = null;
    this.cfgMtime = -1;
    this.state = store.readJson(store.P.state, {});
    this.running = new Map(); // jobId -> {ctrl, progress}
    this.pending = []; // [{jobId, trigger}]
    this.timers = [];
    this.lastStatusWrite = 0;
    this.startedAt = new Date().toISOString();
  }

  // ---------- Lock ----------
  lockInfo() {
    return store.readJson(store.P.lock, null);
  }

  tryAcquire() {
    store.ensureDirs();
    const me = { pid: process.pid, mode: this.mode, at: Date.now(), startedAt: this.startedAt };
    for (let i = 0; i < 2; i++) {
      try {
        const fd = fs.openSync(store.P.lock, 'wx');
        fs.writeSync(fd, JSON.stringify(me));
        fs.closeSync(fd);
        return true;
      } catch (e) {
        if (e.code !== 'EEXIST') return false;
        const cur = this.lockInfo();
        const stale = !cur || Date.now() - (cur.at || 0) > LOCK_STALE_MS || !pidAlive(cur.pid);
        if (cur && cur.pid === process.pid) return true;
        if (!stale) return false;
        try { fs.unlinkSync(store.P.lock); } catch {}
      }
    }
    return false;
  }

  heartbeat() {
    if (!this.owner) return;
    const cur = this.lockInfo();
    if (cur && cur.pid !== process.pid) {
      // Proses lain mengambil alih (lock kita dianggap basi). Mundur.
      this.owner = false;
      store.log(`Engine (${this.mode}) kehilangan lock ke pid ${cur.pid}`);
      return;
    }
    try {
      fs.writeFileSync(store.P.lock, JSON.stringify({ pid: process.pid, mode: this.mode, at: Date.now(), startedAt: this.startedAt }));
    } catch {}
  }

  release() {
    if (!this.owner) return;
    const cur = this.lockInfo();
    if (cur && cur.pid === process.pid) {
      try { fs.unlinkSync(store.P.lock); } catch {}
    }
    this.owner = false;
    this.writeStatus(true);
  }

  // ---------- Siklus hidup ----------
  start() {
    store.ensureDirs();
    this.acquireLoop();
    this.timers.push(setInterval(() => this.acquireLoop(), 5000));
    this.timers.push(setInterval(() => this.tick().catch((e) => store.log('tick error', e)), 1000));
    store.log(`Engine dimulai (mode=${this.mode}, pid=${process.pid}, data=${store.DATA_DIR})`);
  }

  async stop() {
    this.timers.forEach(clearInterval);
    this.timers = [];
    for (const r of this.running.values()) r.ctrl.abort();
    const deadline = Date.now() + 5000;
    while (this.running.size && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
    this.release();
  }

  acquireLoop() {
    if (this.owner) {
      this.heartbeat();
      return;
    }
    // Setelah menyerahkan ke service, desktop menahan diri agar tidak merebut lagi.
    if (this.yieldUntil && Date.now() < this.yieldUntil) return;
    if (this.becomeOwner()) return;
    // Agent (service) diprioritaskan: minta desktop menyerahkan scheduler,
    // lalu coba ambil lock beberapa kali dengan cepat.
    const cur = this.lockInfo();
    if (this.mode === 'agent' && cur && cur.mode === 'desktop' && !this.handoverPending) {
      this.enqueue({ type: 'handover' });
      this.handoverPending = true;
      let tries = 0;
      const retry = setInterval(() => {
        if (this.owner || ++tries > 12 || this.becomeOwner()) {
          clearInterval(retry);
          this.handoverPending = false;
        }
      }, 500);
      this.timers.push(retry);
    }
  }

  becomeOwner() {
    if (!this.tryAcquire()) return false;
    this.owner = true;
    this.cfgMtime = -1;
    this.state = store.readJson(store.P.state, {});
    store.log(`Engine (${this.mode}) menjadi pemilik scheduler`);
    return true;
  }

  isOwner() { return this.owner; }

  // ---------- Perintah via queue ----------
  enqueue(cmd) {
    store.ensureDirs();
    const f = path.join(store.P.queue, `${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
    fs.writeFileSync(f, JSON.stringify(cmd));
  }

  requestRun(jobId) { this.enqueue({ type: 'run', jobId }); }
  requestCancel(jobId) { this.enqueue({ type: 'cancel', jobId }); }

  processQueue() {
    let files = [];
    try { files = fs.readdirSync(store.P.queue).filter((f) => f.endsWith('.json')).sort(); } catch { return; }
    for (const f of files) {
      const full = path.join(store.P.queue, f);
      const cmd = store.readJson(full, null);
      try { fs.unlinkSync(full); } catch { continue; }
      if (!cmd) continue;
      if (cmd.type === 'run') this.schedule(cmd.jobId, 'manual');
      if (cmd.type === 'cancel') {
        const r = this.running.get(cmd.jobId);
        if (r) r.ctrl.abort();
        this.pending = this.pending.filter((p) => p.jobId !== cmd.jobId);
      }
      if (cmd.type === 'handover' && this.mode === 'desktop' && !this.running.size) {
        store.log('Desktop menyerahkan scheduler ke service');
        this.yieldUntil = Date.now() + LOCK_STALE_MS + 5000;
        this.release();
        return;
      }
    }
  }

  // ---------- Scheduler ----------
  reloadConfig() {
    const m = store.mtime(store.P.config);
    if (m !== this.cfgMtime || !this.cfg) {
      this.cfg = store.loadConfig();
      this.cfgMtime = m;
      this.syncState();
    }
  }

  syncState() {
    const now = new Date();
    const ids = new Set(this.cfg.jobs.map((j) => j.id));
    let changed = false;
    for (const id of Object.keys(this.state)) if (!ids.has(id)) { delete this.state[id]; changed = true; }
    for (const job of this.cfg.jobs) {
      const st = this.state[job.id] || (this.state[job.id] = {});
      const sig = schedule.signature(job.schedule) + '|' + !!job.enabled;
      if (st.sig !== sig) {
        st.sig = sig;
        const n = job.enabled ? schedule.nextRun(job.schedule, now) : null;
        st.nextRunAt = n ? n.toISOString() : null;
        changed = true;
      } else if (st.nextRunAt && new Date(st.nextRunAt) < now && !this.cfg.settings.catchUpMissed) {
        // Lewati jadwal yang terlewat (komputer mati) bila catch-up dimatikan.
        const n = schedule.nextRun(job.schedule, now);
        st.nextRunAt = n ? n.toISOString() : null;
        changed = true;
      }
    }
    if (changed) this.saveState();
  }

  saveState() {
    try { store.writeJson(store.P.state, this.state); } catch (e) { store.log('saveState', e); }
  }

  async tick() {
    if (!this.owner) return;
    this.reloadConfig();
    this.processQueue();
    if (!this.owner) return;
    const now = new Date();
    for (const job of this.cfg.jobs) {
      const st = this.state[job.id];
      if (!job.enabled || !st || !st.nextRunAt) continue;
      if (new Date(st.nextRunAt) <= now) {
        const n = schedule.nextRun(job.schedule, now);
        st.nextRunAt = n ? n.toISOString() : null;
        this.saveState();
        this.schedule(job.id, 'schedule');
      }
    }
    this.drain();
    this.writeStatus();
  }

  schedule(jobId, trigger) {
    if (this.running.has(jobId) || this.pending.some((p) => p.jobId === jobId)) return;
    this.pending.push({ jobId, trigger, queuedAt: new Date().toISOString() });
    this.drain();
  }

  drain() {
    while (this.running.size < MAX_PARALLEL && this.pending.length) {
      const next = this.pending.shift();
      const job = this.cfg && this.cfg.jobs.find((j) => j.id === next.jobId);
      if (!job) continue;
      this.runJob(job, next.trigger).catch((e) => store.log('runJob fatal', e));
    }
  }

  writeStatus(force) {
    const now = Date.now();
    if (!force && now - this.lastStatusWrite < 700) return;
    this.lastStatusWrite = now;
    const running = {};
    for (const [id, r] of this.running) running[id] = r.progress;
    try {
      store.writeJson(store.P.status, {
        owner: this.owner ? { pid: process.pid, mode: this.mode, startedAt: this.startedAt } : null,
        updatedAt: new Date().toISOString(),
        running,
        pending: this.pending.map((p) => p.jobId),
      });
    } catch {}
  }

  // ---------- Eksekusi ----------
  async runJob(job, trigger) {
    const cfg = this.cfg;
    const ctrl = new AbortController();
    const runId = store.uid('run_');
    const startedAt = new Date();
    const progress = { runId, startedAt: startedAt.toISOString(), trigger, db: null, dbIndex: 0, dbCount: 0, table: null, tableIndex: 0, tableCount: 0, rows: 0, bytes: 0 };
    this.running.set(job.id, { ctrl, progress });
    this.writeStatus(true);

    const entry = {
      id: runId, jobId: job.id, jobName: job.name, trigger,
      startedAt: startedAt.toISOString(), finishedAt: null,
      status: 'running', files: [], error: null, totalBytes: 0,
    };

    try {
      const conn = resolveConnection(cfg, job.connectionId);
      if (!conn) throw new Error('Koneksi untuk job ini tidak ditemukan.');
      const driver = drivers[conn.type];
      if (!driver) throw new Error(`Tipe database tidak didukung: ${conn.type}`);
      entry.connectionName = conn.name;
      const dbs = await resolveDatabases(job, conn);
      if (!dbs.length) throw new Error('Tidak ada database yang dipilih untuk dibackup.');
      progress.dbCount = dbs.length;
      const opt = { gzip: false, subfolderPerDb: true, createDatabase: true, dropTable: true, stripDefiner: true, engine: 'builtin', ...(job.options || {}) };
      const root = job.destination || cfg.settings.defaultDestination;

      for (let i = 0; i < dbs.length; i++) {
        if (ctrl.signal.aborted) break;
        const db = dbs[i];
        Object.assign(progress, { db, dbIndex: i + 1, table: null, tableIndex: 0, tableCount: 0, rows: 0, bytes: 0 });
        this.writeStatus(true);
        const dir = opt.subfolderPerDb ? path.join(root, safeName(db)) : root;
        const fileName = `${safeName(db)}_${stamp(new Date())}.sql${opt.gzip ? '.gz' : ''}`;
        const finalPath = path.join(dir, fileName);
        const partPath = finalPath + '.part';
        const t0 = Date.now();
        const fileEntry = { db, path: finalPath, size: 0, ok: false, error: null, durationMs: 0 };
        let writer;
        try {
          fs.mkdirSync(dir, { recursive: true });
          writer = new DumpWriter(partPath, { gzip: opt.gzip });
          await driver.dump(conn, db, writer, opt, (p) => {
            Object.assign(progress, p);
            if (p.bytes === undefined) progress.bytes = writer.bytes;
            this.writeStatus();
          }, ctrl.signal, cfg.settings);
          await writer.close();
          if (ctrl.signal.aborted) throw new Error('Dibatalkan');
          fs.renameSync(partPath, finalPath);
          fileEntry.size = fs.statSync(finalPath).size;
          fileEntry.ok = true;
          fileEntry.removed = applyRetention(dir, db, job.retention);
        } catch (e) {
          if (writer) writer.destroy();
          await new Promise((r) => setTimeout(r, 100));
          try { fs.unlinkSync(partPath); } catch {}
          fileEntry.error = ctrl.signal.aborted ? 'Dibatalkan' : e.message || String(e);
          store.log(`Backup gagal job=${job.name} db=${db}`, e);
        }
        fileEntry.durationMs = Date.now() - t0;
        entry.files.push(fileEntry);
      }

      const ok = entry.files.filter((f) => f.ok).length;
      entry.totalBytes = entry.files.reduce((a, f) => a + (f.size || 0), 0);
      if (ctrl.signal.aborted) entry.status = 'cancelled';
      else if (ok === entry.files.length) entry.status = 'success';
      else if (ok > 0) entry.status = 'partial';
      else {
        entry.status = 'failed';
        entry.error = entry.files[0] && entry.files[0].error;
      }
    } catch (e) {
      entry.status = ctrl.signal.aborted ? 'cancelled' : 'failed';
      entry.error = e.message || String(e);
      store.log(`Job gagal ${job.name}`, e);
    }

    entry.finishedAt = new Date().toISOString();
    entry.durationMs = Date.now() - startedAt.getTime();
    store.appendHistory(entry);
    store.trimHistory();

    const st = this.state[job.id] || (this.state[job.id] = {});
    st.lastRunAt = entry.finishedAt;
    st.lastStatus = entry.status;
    st.lastError = entry.error;
    if (entry.status === 'success') st.lastSuccessAt = entry.finishedAt;
    this.saveState();

    this.running.delete(job.id);
    this.writeStatus(true);
    store.log(`Job selesai ${job.name}: ${entry.status}`);
    try { this.onHistory(entry); } catch {}
    this.drain();
    return entry;
  }
}

module.exports = { BackupEngine, drivers, resolveConnection };
