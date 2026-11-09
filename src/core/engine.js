"use strict";
// BackupEngine: penjadwal + eksekutor backup.
// Hanya SATU proses yang menjadi "pemilik" engine pada satu waktu (dikunci lewat
// engine.lock). Proses lain (mis. UI saat service Windows aktif) cukup membaca
// status dan mengirim perintah lewat folder queue/.
const fs = require("fs");
const path = require("path");
const store = require("./store");
const schedule = require("./schedule");
const { checkAll } = require("./health");
const { runDatabaseJob, drivers, resolveConnection } = require("./runners/database");
const { runFilesJob } = require("./runners/files");
const { healthEvent, missedEvent, runEvents } = require("./messages");

const LOCK_STALE_MS = 25000;
const MAX_PARALLEL = 3;
const MISSED_GRACE_MS = 2 * 60e3; // jadwal dianggap terlewat bila lewat lebih dari ini
// Default untuk jadwal lama yang belum punya pengaturan retry.
const DEFAULT_RETRY = { count: 2, delayMin: 5 };
const retryOf = (job) => ({ ...DEFAULT_RETRY, ...(job.retry || {}) });

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

class BackupEngine {
  constructor({ mode = "desktop", onHistory, onLog } = {}) {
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
    this.lastHealthAt = Date.now();
    this.healthDueAt = 0;
  }

  // ---------- Lock ----------
  lockInfo() {
    return store.readJson(store.P.lock, null);
  }

  tryAcquire() {
    store.ensureDirs();
    const me = {
      pid: process.pid,
      mode: this.mode,
      at: Date.now(),
      startedAt: this.startedAt,
    };
    for (let i = 0; i < 2; i++) {
      try {
        const fd = fs.openSync(store.P.lock, "wx");
        fs.writeSync(fd, JSON.stringify(me));
        fs.closeSync(fd);
        return true;
      } catch (e) {
        if (e.code !== "EEXIST") return false;
        const cur = this.lockInfo();
        const stale =
          !cur ||
          Date.now() - (cur.at || 0) > LOCK_STALE_MS ||
          !pidAlive(cur.pid);
        if (cur && cur.pid === process.pid) return true;
        if (!stale) return false;
        try {
          fs.unlinkSync(store.P.lock);
        } catch {}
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
      fs.writeFileSync(
        store.P.lock,
        JSON.stringify({
          pid: process.pid,
          mode: this.mode,
          at: Date.now(),
          startedAt: this.startedAt,
        }),
      );
    } catch {}
  }

  release() {
    if (!this.owner) return;
    const cur = this.lockInfo();
    if (cur && cur.pid === process.pid) {
      try {
        fs.unlinkSync(store.P.lock);
      } catch {}
    }
    this.owner = false;
    this.writeStatus(true);
  }

  // ---------- Siklus hidup ----------
  start() {
    store.ensureDirs();
    this.acquireLoop();
    this.timers.push(setInterval(() => this.acquireLoop(), 5000));
    this.timers.push(
      setInterval(
        () => this.tick().catch((e) => store.log("tick error", e)),
        1000,
      ),
    );
    store.log(
      `Engine dimulai (mode=${this.mode}, pid=${process.pid}, data=${store.DATA_DIR})`,
    );
  }

  async stop() {
    this.timers.forEach(clearInterval);
    this.timers = [];
    for (const r of this.running.values()) r.ctrl.abort();
    const deadline = Date.now() + 5000;
    while (this.running.size && Date.now() < deadline)
      await new Promise((r) => setTimeout(r, 100));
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
    if (
      this.mode === "agent" &&
      cur &&
      cur.mode === "desktop" &&
      !this.handoverPending
    ) {
      this.enqueue({ type: "handover" });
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

  // Dipanggil setelah service dicopot: abaikan jeda serah-terima dan ambil lock.
  takeOver() {
    this.yieldUntil = 0;
    this.acquireLoop();
  }

  becomeOwner() {
    if (!this.tryAcquire()) return false;
    this.owner = true;
    this.cfgMtime = -1;
    this.state = store.readJson(store.P.state, {});
    this.missedChecked = false; // diperiksa sekali setelah konfigurasi dimuat
    store.log(`Engine (${this.mode}) menjadi pemilik scheduler`);
    return true;
  }

  isOwner() {
    return this.owner;
  }

  // ---------- Perintah via queue ----------
  enqueue(cmd) {
    store.ensureDirs();
    const f = path.join(
      store.P.queue,
      `${Date.now()}-${Math.random().toString(36).slice(2)}.json`,
    );
    fs.writeFileSync(f, JSON.stringify(cmd));
  }

  requestRun(jobId) {
    this.enqueue({ type: "run", jobId });
  }
  requestCancel(jobId) {
    this.enqueue({ type: "cancel", jobId });
  }
  requestHealth() {
    this.enqueue({ type: "health" });
  }

  processQueue() {
    let files = [];
    try {
      files = fs
        .readdirSync(store.P.queue)
        .filter((f) => f.endsWith(".json"))
        .sort();
    } catch {
      return;
    }
    for (const f of files) {
      const full = path.join(store.P.queue, f);
      const cmd = store.readJson(full, null);
      try {
        fs.unlinkSync(full);
      } catch {
        continue;
      }
      if (!cmd) continue;
      if (cmd.type === "run") this.schedule(cmd.jobId, "manual");
      if (cmd.type === "health") this.healthDueAt = Date.now();
      if (cmd.type === "cancel") {
        const r = this.running.get(cmd.jobId);
        if (r) r.ctrl.abort();
        this.pending = this.pending.filter((p) => p.jobId !== cmd.jobId);
      }
      if (
        cmd.type === "handover" &&
        this.mode === "desktop" &&
        !this.running.size
      ) {
        store.log("Desktop menyerahkan scheduler ke service");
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
      this.healthDueAt = Date.now() + 3000; // periksa ulang setelah konfigurasi berubah
    }
  }

  // Jadwal yang waktunya lewat saat tidak ada scheduler aktif (komputer mati,
  // aplikasi ditutup). Dicatat sebagai peringatan sekali per kejadian.
  reportMissed() {
    const now = Date.now();
    const catchUp = !!this.cfg.settings.catchUpMissed;
    for (const job of this.cfg.jobs) {
      const st = this.state[job.id];
      if (!job.enabled || !st || !st.nextRunAt) continue;
      const due = new Date(st.nextRunAt).getTime();
      if (now - due < MISSED_GRACE_MS || st.missedReported === st.nextRunAt) continue;
      st.missedReported = st.nextRunAt;
      store.appendEvent(missedEvent(job, new Date(due), catchUp));
    }
  }

  syncState() {
    const now = new Date();
    if (!this.missedChecked) {
      this.missedChecked = true;
      this.reportMissed();
    }
    const ids = new Set(this.cfg.jobs.map((j) => j.id));
    let changed = false;
    for (const id of Object.keys(this.state))
      if (!ids.has(id)) {
        delete this.state[id];
        changed = true;
      }
    for (const job of this.cfg.jobs) {
      const st = this.state[job.id] || (this.state[job.id] = {});
      const sig = schedule.signature(job.schedule) + "|" + !!job.enabled;
      if (st.sig !== sig) {
        st.sig = sig;
        const n = job.enabled ? schedule.nextRun(job.schedule, now) : null;
        st.nextRunAt = n ? n.toISOString() : null;
        changed = true;
      } else if (
        st.nextRunAt &&
        new Date(st.nextRunAt) < now &&
        !this.cfg.settings.catchUpMissed
      ) {
        // Lewati jadwal yang terlewat (komputer mati) bila catch-up dimatikan.
        const n = schedule.nextRun(job.schedule, now);
        st.nextRunAt = n ? n.toISOString() : null;
        changed = true;
      }
    }
    if (changed) this.saveState();
  }

  saveState() {
    try {
      store.writeJson(store.P.state, this.state);
    } catch (e) {
      store.log("saveState", e);
    }
  }

  async tick() {
    if (!this.owner) return;
    this.reloadConfig();
    this.processQueue();
    if (!this.owner) return;
    const now = new Date();
    for (const job of this.cfg.jobs) {
      const st = this.state[job.id];
      if (!job.enabled || !st) continue;
      if (st.retryAt && new Date(st.retryAt) <= now) {
        const attempt = st.retryAttempt || 1;
        delete st.retryAt;
        this.saveState();
        this.schedule(job.id, "retry", attempt);
      }
      if (!st.nextRunAt) continue;
      if (new Date(st.nextRunAt) <= now) {
        const n = schedule.nextRun(job.schedule, now);
        st.nextRunAt = n ? n.toISOString() : null;
        this.saveState();
        this.schedule(job.id, "schedule");
      }
    }
    this.drain();
    this.writeStatus();

    const every = (Number(this.cfg.settings.healthIntervalMin) || 0) * 60e3;
    const due = (this.healthDueAt && Date.now() >= this.healthDueAt) || (every > 0 && Date.now() - this.lastHealthAt >= every);
    if (due) {
      this.healthDueAt = 0;
      this.runHealth();
    }
  }

  schedule(jobId, trigger, attempt = 0) {
    if (this.running.has(jobId) || this.pending.some((p) => p.jobId === jobId))
      return;
    this.pending.push({ jobId, trigger, attempt, queuedAt: new Date().toISOString() });
    this.drain();
  }

  drain() {
    while (this.running.size < MAX_PARALLEL && this.pending.length) {
      const next = this.pending.shift();
      const job = this.cfg && this.cfg.jobs.find((j) => j.id === next.jobId);
      if (!job) continue;
      this.runJob(job, next.trigger, next.attempt).catch((e) => store.log("runJob fatal", e));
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
        owner: this.owner
          ? { pid: process.pid, mode: this.mode, startedAt: this.startedAt }
          : null,
        updatedAt: new Date().toISOString(),
        running,
        pending: this.pending.map((p) => p.jobId),
      });
    } catch {}
  }

  // ---------- Health check ----------
  async runHealth() {
    if (!this.owner || this.healthRunning || !this.cfg) return;
    this.healthRunning = true;
    this.lastHealthAt = Date.now();
    try {
      const prev = store.readJson(store.P.health, { items: {} }).items || {};
      const now = new Date().toISOString();
      const res = await checkAll(this.cfg, this.state);
      const items = {};
      for (const [key, r] of Object.entries(res)) {
        const p = prev[key];
        const changed = !p || p.ok !== r.ok;
        items[key] = { ...r, checkedAt: now, since: changed ? now : p.since };
        // Notifikasi hanya saat status berubah (bukan setiap pemeriksaan).
        const wasOk = !p || p.ok;
        if (wasOk && !r.ok) store.appendEvent(healthEvent(r, false, r.error));
        else if (p && !p.ok && r.ok) store.appendEvent(healthEvent(r, true, "Sudah bisa diakses kembali."));
      }
      store.writeJson(store.P.health, { checkedAt: now, items });
    } catch (e) {
      store.log("health error", e);
    } finally {
      this.healthRunning = false;
    }
  }

  // ---------- Eksekusi ----------
  async runJob(job, trigger, attempt = 0) {
    const cfg = this.cfg;
    const ctrl = new AbortController();
    const runId = store.uid("run_");
    const startedAt = new Date();
    const kind = job.kind === "files" ? "files" : "database";
    const progress = { runId, kind, startedAt: startedAt.toISOString(), trigger, phase: "start", bytes: 0 };
    this.running.set(job.id, { ctrl, progress });
    this.writeStatus(true);

    const entry = {
      id: runId,
      jobId: job.id,
      jobName: job.name,
      kind,
      trigger,
      attempt,
      startedAt: startedAt.toISOString(),
      finishedAt: null,
      status: "running",
      files: [],
      error: null,
      totalBytes: 0,
    };
    const ctx = {
      signal: ctrl.signal,
      progress: (p, force) => {
        Object.assign(progress, p);
        this.writeStatus(force);
      },
      log: (...a) => store.log(...a),
    };

    try {
      if (kind === "files") {
        const r = await runFilesJob(job, cfg, ctx);
        entry.files = r.items;
        entry.warnings = r.warnings;
        entry.warnCount = r.warnCount;
        entry.sourceFiles = r.sourceFiles;
        entry.sourceBytes = r.sourceBytes;
      } else {
        const r = await runDatabaseJob(job, cfg, ctx);
        entry.files = r.items;
        entry.connectionName = r.connectionName;
      }
      const ok = entry.files.filter((f) => f.ok).length;
      entry.totalBytes = entry.files.reduce((a, f) => a + (f.ok ? f.size || 0 : 0), 0);
      if (ctrl.signal.aborted) entry.status = "cancelled";
      else if (ok === entry.files.length) entry.status = "success";
      else if (ok > 0) entry.status = "partial";
      else {
        entry.status = "failed";
        entry.error = entry.files[0] && entry.files[0].error;
      }
    } catch (e) {
      entry.status = ctrl.signal.aborted ? "cancelled" : "failed";
      entry.error = e.message || String(e);
      store.log(`Job gagal ${job.name}`, e);
    }

    entry.finishedAt = new Date().toISOString();
    entry.durationMs = Date.now() - startedAt.getTime();

    // Retry otomatis untuk backup gagal / sebagian gagal (bukan yang dibatalkan).
    const st = this.state[job.id] || (this.state[job.id] = {});
    const retry = retryOf(job);
    const bad = entry.status === "failed" || entry.status === "partial";
    if (bad && attempt < Number(retry.count) && job.enabled) {
      const at = new Date(Date.now() + Math.max(1, Number(retry.delayMin) || 1) * 60e3);
      st.retryAt = at.toISOString();
      st.retryAttempt = attempt + 1;
      entry.retryAt = st.retryAt;
      entry.retryOf = Number(retry.count);
    } else {
      delete st.retryAt;
      delete st.retryAttempt;
    }
    store.appendHistory(entry);
    store.trimHistory();
    for (const ev of runEvents(job, entry)) store.appendEvent(ev);
    this.healthFromRun(job, entry);

    st.lastRunAt = entry.finishedAt;
    st.lastStatus = entry.status;
    st.lastError = entry.error;
    if (entry.status === "success") st.lastSuccessAt = entry.finishedAt;
    if (entry.totalBytes) st.lastSize = entry.totalBytes;
    this.saveState();

    this.running.delete(job.id);
    this.writeStatus(true);
    store.log(`Job selesai ${job.name}: ${entry.status}`);
    try {
      this.onHistory(entry);
    } catch {}
    this.drain();
    return entry;
  }

  // Backup yang berhasil membuktikan koneksi & lokasi simpan sehat: perbarui status
  // kesehatan saat itu juga, agar tanda error di UI langsung hilang.
  healthFromRun(job, e) {
    if (e.status !== "success" && e.status !== "partial") return;
    try {
      const h = store.readJson(store.P.health, { items: {} });
      h.items = h.items || {};
      const now = new Date().toISOString();
      const keys = [`dest:${job.id}`];
      if (e.status === "success") keys.push(`stale:${job.id}`);
      if (job.kind === "files") {
        if (e.status === "success") keys.push(`src:${job.id}`);
      } else keys.push(`conn:${job.connectionId}`);
      // lokasi yang sama dipakai jadwal lain -> ikut sehat
      for (const j of this.cfg.jobs) {
        if (j.id !== job.id && (j.targetId || null) === (job.targetId || null) && j.destination === job.destination) keys.push(`dest:${j.id}`);
      }
      let changed = false;
      for (const k of keys) {
        const it = h.items[k];
        if (it && !it.ok) {
          h.items[k] = { ...it, ok: true, error: null, checkedAt: now, since: now };
          store.appendEvent(healthEvent(it, true, `Terbukti dari backup "${job.name}" yang berhasil.`));
          changed = true;
        } else if (it) {
          h.items[k] = { ...it, checkedAt: now };
          changed = true;
        }
      }
      if (changed) store.writeJson(store.P.health, h);
    } catch (err) {
      store.log("healthFromRun", err);
    }
  }
}

module.exports = { BackupEngine, drivers, resolveConnection };
