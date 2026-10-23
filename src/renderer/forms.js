"use strict";
/* global api, S, $, esc, I, CHK, clone, morph, fmtBytes, fmtNum, fmtDayTime, rel, toLocalInput, nowRounded, safeName, pad, Sched,
   cfg, settings, connById, render, refresh, toast, go, TYPE_LABEL */

// ====================================================================
// Sistem modal (tumpukan). Overlay diberi data-key = id modal sehingga
// animasi masuk hanya diputar sekali; render berikutnya hanya di-morph.
// ====================================================================
let modalSeq = 0;
function openModal(m) {
  m.id = `m${++modalSeq}`;
  S.modals.push(m);
  render();
  if (m.afterOpen) setTimeout(() => m.afterOpen(), 30);
}
function closeModal() {
  const m = S.modals.pop();
  render();
  return m;
}
function topModal() {
  return S.modals[S.modals.length - 1];
}
function renderModal() {
  const root = $("#modal-root");
  const m = topModal();
  if (!m) {
    if (root.firstChild) root.innerHTML = "";
    return;
  }
  morph(root, `<div class="overlay enter" data-overlay="1" data-key="${m.id}">${m.render()}</div>`);
}

function confirmBox({ title, message, okText = "Lanjutkan", danger = false }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    openModal({
      state: {},
      render: () => `
        <div class="modal">
          <div class="m-h"><div class="grow"><h2>${esc(title)}</h2></div></div>
          <div class="m-b" style="color:var(--fg-2)">${message}</div>
          <div class="m-f"><span class="grow"></span>
            <button class="btn" data-act="cf-no">Batal</button>
            <button class="btn ${danger ? "danger-solid" : "pri"}" data-act="cf-yes">${esc(okText)}</button>
          </div>
        </div>`,
      actions: {
        "cf-yes": () => {
          closeModal();
          finish(true);
        },
        "cf-no": () => {
          closeModal();
          finish(false);
        },
      },
      onClose: () => finish(false),
    });
  });
}

const closeBtn = `<button class="btn sm icon ghost" data-act="modal-close" title="Tutup (Esc)">${I("x", "s")}</button>`;
const sw = (bind, on) => `<label class="sw"><input type="checkbox" data-bind="${bind}" ${on ? "checked" : ""}/><span></span></label>`;
const optRow = (bind, on, t, s) => `<div class="opt"><div class="grow"><div class="t">${t}</div><div class="s">${s}</div></div>${sw(bind, on)}</div>`;

// ====================================================================
// Modal koneksi
// ====================================================================
const CONN_TYPES = [
  ["mysql", "MySQL / MariaDB", "XAMPP, Laragon, server", "server"],
  ["postgres", "PostgreSQL", "Butuh pg_dump", "server"],
  ["sqlite", "SQLite", "File .db / .sqlite", "file"],
];
const DEF = { mysql: { port: 3306, user: "root" }, postgres: { port: 5432, user: "postgres" } };

function openConnModal(existing, onSaved) {
  const st = {
    d: existing ? { ...existing, password: "" } : { type: "mysql", name: "", host: "127.0.0.1", port: 3306, user: "root", password: "", ssl: false, path: "" },
    showPw: false,
    testing: false,
    result: null,
    saving: false,
  };
  const isNew = !existing;
  const m = {
    state: st,
    onBind() {
      st.result = null;
    },
    render() {
      const d = st.d;
      const r = st.result;
      const sqlite = d.type === "sqlite";
      const fields = sqlite
        ? `<div class="field"><label>Lokasi file atau folder</label>
            <div class="ig"><input class="input mono" id="cn-path" data-bind="d.path" value="${esc(d.path)}" placeholder="C:\\app\\data\\app.db"/>
              <button class="btn" data-act="cn-file">File…</button><button class="btn" data-act="cn-folder">Folder…</button></div>
            <div class="hint">Pilih satu file database, atau sebuah folder: semua file SQLite di dalamnya bisa dibackup sekaligus.</div></div>`
        : `<div class="row r3"><div class="field"><label>Host</label><input class="input mono" id="cn-host" data-bind="d.host" value="${esc(d.host)}" placeholder="127.0.0.1"/></div>
            <div class="field"><label>Port</label><input class="input mono" id="cn-port" type="number" data-bind="d.port" data-t="num" value="${esc(d.port)}"/></div></div>
          <div class="row"><div class="field"><label>Username</label><input class="input mono" id="cn-user" data-bind="d.user" value="${esc(d.user)}"/></div>
            <div class="field"><label>Password</label><div class="iw"><input class="input mono" id="cn-pw" type="${st.showPw ? "text" : "password"}" data-bind="d.password" value="${esc(d.password)}" placeholder="${!isNew && existing.hasPassword ? "•••••• (tidak diubah)" : "kosong bila tanpa password"}"/>
              <button class="btn xs icon ghost sfx" data-act="cn-pw" title="Tampilkan">${I(st.showPw ? "eyeoff" : "eye", "s")}</button></div></div></div>
          <div class="opt" style="padding-top:2px"><div class="grow"><div class="t">SSL/TLS</div><div class="s">Untuk server cloud yang mewajibkan koneksi terenkripsi.</div></div>${sw("d.ssl", d.ssl)}</div>`;
      return `<div class="modal md">
        <div class="m-h"><div class="grow"><h2>${isNew ? "Koneksi baru" : "Ubah koneksi"}</h2><p>Sumber database yang akan dibackup.</p></div>${closeBtn}</div>
        <div class="m-b">
          <div class="typecards">${CONN_TYPES.map(([v, t, s, ic]) => `<button class="typecard ${d.type === v ? "on" : ""}" data-act="cn-type" data-v="${v}">${I(ic, "s")}<div><b>${t}</b><br/><small>${s}</small></div></button>`).join("")}</div>
          <div class="field"><label>Nama koneksi</label><input class="input" id="cn-name" data-bind="d.name" value="${esc(d.name)}" placeholder="${sqlite ? "mis. Database Aplikasi Kasir" : "mis. Server Produksi"}"/></div>
          ${fields}
          ${st.testing ? `<div class="result"><span class="spin"></span><div>Menghubungkan…</div></div>` : ""}
          ${r ? `<div class="result ${r.ok ? "ok" : "bad"}">${I(r.ok ? "ok" : "alert", "s")}<div>${r.ok ? `<b>Koneksi berhasil</b><div class="muted">${esc(r.version)} · ${r.ms} ms</div>` : `<b>Koneksi gagal</b><div>${esc(r.error)}</div>`}</div></div>` : ""}
        </div>
        <div class="m-f">
          <button class="btn" data-act="cn-test" ${st.testing ? "disabled" : ""}>${I("zap", "s")}Tes koneksi</button>
          <span class="grow"></span>
          <button class="btn ghost" data-act="modal-close">Batal</button>
          <button class="btn pri" data-act="cn-save" ${st.saving ? "disabled" : ""}>Simpan</button>
        </div></div>`;
    },
    payload() {
      const d = st.d;
      return { ...d, port: Number(d.port) || (DEF[d.type] || {}).port };
    },
    afterOpen() {
      const el = $("#cn-name");
      if (el && isNew) el.focus();
    },
    actions: {
      "cn-type"(el) {
        const v = el.dataset.v;
        const d = st.d;
        if (d.type === v) return;
        if (DEF[d.type] && DEF[v]) {
          if (!d.port || Number(d.port) === DEF[d.type].port) d.port = DEF[v].port;
          if (!d.user || d.user === DEF[d.type].user) d.user = DEF[v].user;
        } else if (DEF[v]) {
          d.port = d.port || DEF[v].port;
          d.user = d.user || DEF[v].user;
        }
        d.type = v;
        st.result = null;
        render();
      },
      "cn-pw"() {
        st.showPw = !st.showPw;
        render();
      },
      async "cn-file"() {
        const p = await api.pickFile({ title: "Pilih file database SQLite", filters: [{ name: "SQLite", extensions: ["db", "sqlite", "sqlite3", "db3", "s3db"] }, { name: "Semua file", extensions: ["*"] }] });
        if (p) {
          st.d.path = p;
          st.result = null;
          render();
        }
      },
      async "cn-folder"() {
        const p = await api.pickFolder(st.d.path);
        if (p) {
          st.d.path = p;
          st.result = null;
          render();
        }
      },
      async "cn-test"() {
        st.testing = true;
        st.result = null;
        render();
        try {
          st.result = { ok: true, ...(await api.testConnection(m.payload())) };
        } catch (e) {
          st.result = { ok: false, error: e.message };
        }
        st.testing = false;
        render();
      },
      async "cn-save"() {
        const d = st.d;
        if (d.type === "sqlite" ? !String(d.path).trim() : !String(d.host).trim() || !String(d.user).trim()) {
          toast(d.type === "sqlite" ? "Pilih file atau folder SQLite." : "Host dan username wajib diisi.", "err");
          return;
        }
        st.saving = true;
        render();
        try {
          const saved = await api.saveConnection(m.payload());
          closeModal();
          toast("Koneksi tersimpan");
          await refresh();
          if (onSaved) onSaved(saved);
        } catch (e) {
          st.saving = false;
          render();
          toast(e.message, "err");
        }
      },
    },
  };
  openModal(m);
}

// ====================================================================
// Editor jadwal (dipakai wizard database & folder)
// ====================================================================
const SCHED_TYPES = [
  ["once", "Sekali"],
  ["interval", "Interval"],
  ["daily", "Harian"],
  ["weekly", "Mingguan"],
  ["monthly", "Bulanan"],
];
const DAY_SHORT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function scheduleEditor(s) {
  const t = s.type;
  const times = `<div class="field"><label>Jam backup</label>
      <div class="times">
        ${(s.times || [])
          .map(
            (tm, i) => `<span class="tslot" data-key="t${i}">${I("clock", "xs")}<input type="time" id="sc-time-${i}" data-bind="job.schedule.times.${i}" data-t="time" value="${esc(tm)}" title="Klik untuk mengubah jam"/>${
              s.times.length > 1 ? `<button data-act="sc-time-del" data-i="${i}" title="Hapus jam ini">${I("x", "xs")}</button>` : ""
            }</span>`,
          )
          .join("")}
        <button class="btn sm ghost" data-act="sc-time-add">${I("plus", "xs")}Tambah jam</button>
      </div>
      <div class="hint">Klik jam untuk mengubah. Bisa lebih dari satu jam per hari.</div></div>`;
  const startField = (label, hint) =>
    `<div class="field"><label>${label}</label><input type="datetime-local" class="input" style="max-width:240px" data-bind="job.schedule.startAt" data-t="dt" value="${toLocalInput(s.startAt)}"/><div class="hint">${hint}</div></div>`;
  let detail = "";
  if (t === "once") detail = startField("Waktu backup", "Backup dijalankan satu kali pada waktu ini.");
  else if (t === "interval") {
    detail = `<div class="field"><label>Ulangi setiap</label>
        <div class="ig" style="max-width:260px"><input type="number" min="1" class="input" id="sc-every" data-bind="job.schedule.every" data-t="num" value="${esc(s.every)}"/>
        <select class="input" data-bind="job.schedule.unit">${[
          ["minutes", "Menit"],
          ["hours", "Jam"],
          ["days", "Hari"],
        ]
          .map(([v, l]) => `<option value="${v}" ${s.unit === v ? "selected" : ""}>${l}</option>`)
          .join("")}</select></div></div>${startField("Mulai pada", "Backup pertama pada waktu ini, lalu berulang sesuai interval.")}`;
  } else {
    if (t === "weekly") detail += `<div class="field"><label>Hari</label><div class="days">${DAY_ORDER.map((d) => `<button class="${(s.days || []).map(Number).includes(d) ? "on" : ""}" data-act="sc-day" data-d="${d}">${DAY_SHORT[d]}</button>`).join("")}</div></div>`;
    if (t === "monthly")
      detail += `<div class="field"><label>Tanggal</label><select class="input" style="max-width:200px" data-bind="job.schedule.dayOfMonth">
          ${Array.from({ length: 31 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${String(s.dayOfMonth) === String(n) ? "selected" : ""}>Tanggal ${n}</option>`).join("")}
          <option value="last" ${s.dayOfMonth === "last" ? "selected" : ""}>Hari terakhir bulan</option></select>
          <div class="hint">Bila bulan tidak punya tanggal tsb (mis. 31), dijalankan di hari terakhir bulan itu.</div></div>`;
    detail += times + startField("Mulai berlaku sejak", "Jadwal tidak berjalan sebelum waktu ini.");
  }
  const runs = Sched.upcoming(s, 5);
  return `
    <div class="field"><label>Pilihan cepat</label><div class="presets">
      <button class="preset" data-act="sc-preset" data-p="daily">Tiap hari 02:00</button>
      <button class="preset" data-act="sc-preset" data-p="twice">2× sehari</button>
      <button class="preset" data-act="sc-preset" data-p="h6">Tiap 6 jam</button>
      <button class="preset" data-act="sc-preset" data-p="weekly">Mingguan</button>
      <button class="preset" data-act="sc-preset" data-p="monthly">Bulanan</button>
    </div></div>
    <div class="sched">
      <div>
        <div class="field"><label>Frekuensi</label><div class="seg">${SCHED_TYPES.map(([v, l]) => `<button class="${t === v ? "on" : ""}" data-act="sc-type" data-v="${v}">${l}</button>`).join("")}</div></div>
        ${detail}
      </div>
      <div class="preview"><div class="h">Pratinjau</div><div class="d">${esc(Sched.describe(s))}</div>
        ${runs.length ? `<ol>${runs.map((d) => `<li><span>${fmtDayTime(d.toISOString())}</span><span>${rel(d.toISOString())}</span></li>`).join("")}</ol>` : `<div class="hint err">Tidak ada jadwal mendatang${s.type === "once" ? ", pilih waktu di masa depan" : ""}.</div>`}
      </div>
    </div>`;
}

function scheduleActions(st) {
  const s = () => st.job.schedule;
  return {
    "sc-type"(el) {
      const sc = s();
      sc.type = el.dataset.v;
      if (sc.type === "once" && new Date(sc.startAt) <= new Date()) sc.startAt = nowRounded(30);
      if (!(sc.times || []).length) sc.times = ["02:00"];
      render();
    },
    "sc-preset"(el) {
      const sc = s();
      const p = el.dataset.p;
      sc.startAt = nowRounded();
      if (p === "daily") Object.assign(sc, { type: "daily", times: ["02:00"] });
      if (p === "twice") Object.assign(sc, { type: "daily", times: ["00:00", "12:00"] });
      if (p === "h6") Object.assign(sc, { type: "interval", every: 6, unit: "hours", startAt: nowRounded(5) });
      if (p === "weekly") Object.assign(sc, { type: "weekly", days: [0], times: ["01:00"] });
      if (p === "monthly") Object.assign(sc, { type: "monthly", dayOfMonth: 1, times: ["01:00"] });
      render();
    },
    "sc-day"(el) {
      const sc = s();
      const d = Number(el.dataset.d);
      const days = (sc.days || []).map(Number);
      sc.days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
      render();
    },
    "sc-time-add"() {
      const sc = s();
      const last = sc.times.length ? sc.times[sc.times.length - 1] : "01:00";
      let h = parseInt(last, 10) || 0;
      let v = last;
      for (let k = 0; k < 24; k++) {
        h = (h + 1) % 24;
        v = `${pad(h)}:${last.split(":")[1] || "00"}`;
        if (!sc.times.includes(v)) break;
      }
      sc.times = [...sc.times, v];
      render();
      const el = $(`#sc-time-${sc.times.length - 1}`);
      if (el) el.focus();
    },
    "sc-time-del"(el) {
      const sc = s();
      sc.times = sc.times.filter((_, i) => i !== Number(el.dataset.i));
      render();
    },
  };
}

function validateSchedule(sc) {
  sc.times = [...new Set((sc.times || []).filter(Boolean))].sort();
  if (["daily", "weekly", "monthly"].includes(sc.type) && !sc.times.length) return "Tambahkan minimal satu jam backup.";
  if (sc.type === "weekly" && !(sc.days || []).length) return "Pilih minimal satu hari.";
  if (!Sched.nextRun(sc, new Date())) return sc.type === "once" ? "Waktu backup harus di masa depan." : "Jadwal tidak valid.";
  return null;
}

const retentionField = (r, unitLabel) => `
  <div class="field"><label>Retensi</label>
    <div class="seg full">${[
      ["none", "Simpan semua"],
      ["count", "N terakhir"],
      ["days", "N hari"],
    ]
      .map(([v, l]) => `<button class="${r.mode === v ? "on" : ""}" data-act="wz-ret" data-v="${v}">${l}</button>`)
      .join("")}</div>
    ${
      r.mode !== "none"
        ? `<div class="ig" style="margin-top:6px"><span class="muted">${r.mode === "count" ? "Simpan" : "Hapus yang lebih lama dari"}</span><input type="number" min="1" class="input" id="wz-retv" style="width:76px" data-bind="job.retention.value" data-t="num" value="${esc(r.value)}"/><span class="muted">${r.mode === "count" ? unitLabel : "hari"}</span></div>`
        : `<div class="hint" style="margin-top:6px">Backup lama tidak pernah dihapus otomatis.</div>`
    }</div>`;

// ====================================================================
// Kerangka wizard
// ====================================================================
function makeWizard({ title, steps, state, onSave, extraActions }) {
  const st = state;
  st.step = st.step || 0;
  st.maxStep = st.maxStep || 0;
  const validate = (i) => (steps[i].validate ? steps[i].validate(st) : null);
  const tryGo = (target) => {
    for (let i = st.step; i < target; i++) {
      const err = validate(i);
      if (err) {
        st.step = i;
        render();
        toast(err, "err");
        return false;
      }
    }
    st.step = target;
    st.maxStep = Math.max(st.maxStep, target);
    render();
    const b = $(".m-b");
    if (b) b.scrollTop = 0;
    return true;
  };
  const m = {
    state: st,
    render() {
      const last = st.step === steps.length - 1;
      return `<div class="modal lg">
        <div class="m-h"><div class="grow"><h2>${esc(title())}</h2></div>${closeBtn}</div>
        <div class="steps">${steps
          .map((s, i) => {
            const done = i !== st.step && i <= st.maxStep;
            return `<button class="${i === st.step ? "on" : done ? "done" : ""}" data-act="wz-step" data-i="${i}"><span class="n">${done ? I("check", "xs") : i + 1}</span>${s.t}</button>`;
          })
          .join("")}</div>
        <div class="m-b" style="min-height:400px" data-key="step-${st.step}">${steps[st.step].render(st)}</div>
        <div class="m-f">
          ${st.step > 0 ? `<button class="btn ghost" data-act="wz-back">${I("left", "s")}Kembali</button>` : ""}
          <span class="grow"></span>
          <button class="btn ghost" data-act="modal-close">Batal</button>
          ${last ? `<button class="btn pri" data-act="wz-save" ${st.saving ? "disabled" : ""}>${st.saving ? `<span class="spin"></span>` : I("check", "s")}${st.isNew ? "Simpan jadwal" : "Simpan perubahan"}</button>` : `<button class="btn pri" data-act="wz-next">Lanjut${I("right", "s")}</button>`}
        </div></div>`;
    },
    actions: {
      "wz-step": (el) => tryGo(Number(el.dataset.i)) || null,
      "wz-next": () => tryGo(st.step + 1),
      "wz-back"() {
        st.step--;
        render();
      },
      "wz-ret"(el) {
        const r = st.job.retention;
        r.mode = el.dataset.v;
        if (r.mode === "count" && !(r.value > 0)) r.value = 14;
        if (r.mode === "days" && !(r.value > 0)) r.value = 30;
        render();
      },
      async "wz-save"() {
        for (let i = 0; i < steps.length; i++) {
          const err = validate(i);
          if (err) {
            st.step = i;
            render();
            toast(err, "err");
            return;
          }
        }
        st.saving = true;
        render();
        try {
          const saved = await api.saveJob(st.job);
          closeModal();
          toast(st.isNew ? "Jadwal backup dibuat" : "Perubahan disimpan");
          if (st.runNow) {
            await api.runJob(saved.id);
            toast("Backup pertama dimulai", "info");
          }
          if (onSave) onSave(saved);
          await refresh();
        } catch (e) {
          st.saving = false;
          render();
          toast(e.message, "err");
        }
      },
      ...scheduleActions(st),
      ...(extraActions || {}),
    },
  };
  return m;
}

function baseSchedule(s) {
  return { type: "daily", times: ["02:00"], startAt: nowRounded(), days: [1], dayOfMonth: 1, every: 6, unit: "hours", ...(s || {}) };
}

function summaryRow(k, v, step) {
  return `<div class="sr"><div class="k">${k}</div><div class="v">${v}</div><button class="btn xs ghost" data-act="wz-step" data-i="${step}">Ubah</button></div>`;
}
const summaryEnd = (st) => `
  <div style="margin-top:14px">
    ${optRow("job.enabled", st.job.enabled, "Aktifkan jadwal", "Jadwal yang dijeda tidak berjalan otomatis.")}
    ${optRow("runNow", st.runNow, "Jalankan backup pertama sekarang", "Langsung uji setelah disimpan untuk memastikan semuanya berfungsi.")}
  </div>`;
const retText = (r, unit) => (r.mode === "count" ? `simpan ${r.value} ${unit}` : r.mode === "days" ? `simpan ${r.value} hari` : "simpan semua");

// ====================================================================
// Wizard backup database
// ====================================================================
function openDbWizard(existing, { duplicate = false } = {}) {
  const conns = cfg().connections;
  const job = existing
    ? clone(existing)
    : {
        kind: "database",
        name: "",
        enabled: true,
        // utamakan koneksi yang sehat (berdasarkan pemeriksaan terakhir)
        connectionId: (conns.find((c) => ((S.snap.health || {}).items || {})[`conn:${c.id}`]?.ok) || conns[0] || {}).id || "",
        databases: { mode: "selected", list: [], exclude: [] },
        destination: settings().defaultDestination,
        options: {},
        retention: { mode: "count", value: 14 },
      };
  if (duplicate) {
    delete job.id;
    job.name = `${job.name} (salinan)`;
  }
  job.kind = "database";
  job.schedule = baseSchedule(job.schedule);
  job.options = { gzip: false, subfolderPerDb: true, createDatabase: true, dropTable: true, stripDefiner: true, engine: "builtin", ...job.options };
  job.retention = { mode: "count", value: 14, ...job.retention };
  job.databases = { mode: "selected", list: [], exclude: [], ...job.databases };

  const st = { job, isNew: !existing || duplicate, nameTouched: !!existing, dbs: null, dbLoading: false, dbError: null, dbQ: "", runNow: !existing || duplicate, maxStep: existing && !duplicate ? 3 : 0 };

  const autoName = () => {
    if (st.nameTouched) return;
    const d = st.job.databases;
    const freq = { once: "Sekali", interval: "Berkala", daily: "Harian", weekly: "Mingguan", monthly: "Bulanan" }[st.job.schedule.type];
    const target = d.mode === "all" ? "semua DB" : d.list.length === 1 ? d.list[0] : d.list.length > 1 ? `${d.list[0]} +${d.list.length - 1}` : "";
    if (target) st.job.name = `${freq} ${target}`;
  };

  const loadDbs = async () => {
    const c = connById(st.job.connectionId);
    if (!c) return;
    st.dbLoading = true;
    st.dbError = null;
    render();
    try {
      st.dbs = await api.listDatabases({ id: c.id });
    } catch (e) {
      st.dbError = e.message;
      st.dbs = null;
    }
    st.dbLoading = false;
    render();
  };

  const m = makeWizard({
    title: () => (st.isNew ? "Backup database baru" : "Ubah backup database"),
    state: st,
    steps: [
      {
        t: "Sumber",
        render() {
          const all = cfg().connections;
          if (!all.length)
            return `<div class="empty"><div class="art">${I("plug")}</div><h3>Tambahkan koneksi dulu</h3><p>Jadwal backup membutuhkan koneksi database.</p><button class="btn pri" data-act="wz-new-conn">${I("plus", "s")}Koneksi baru</button></div>`;
          const j = st.job;
          const d = j.databases;
          const c = connById(j.connectionId);
          let area = "";
          if (st.dbLoading) area = `<div class="picklist" style="padding:28px;text-align:center"><span class="spin"></span> <span class="muted">Memuat daftar database…</span></div>`;
          else if (st.dbError) area = `<div class="result bad">${I("alert", "s")}<div><b>Tidak bisa memuat database</b><div>${esc(st.dbError)}</div><button class="btn xs" style="margin-top:8px" data-act="wz-db-refresh">${I("refresh", "xs")}Coba lagi</button></div></div>`;
          else if (st.dbs) {
            const q = st.dbQ.toLowerCase();
            const list = st.dbs.filter((x) => !q || x.name.toLowerCase().includes(q));
            const sel = new Set(d.mode === "all" ? st.dbs.map((x) => x.name).filter((n) => !d.exclude.includes(n)) : d.list);
            const missing = d.mode === "selected" ? d.list.filter((n) => !st.dbs.some((x) => x.name === n)) : [];
            area = `
              <div class="toolbar" style="margin-bottom:8px">
                <div class="iw" style="flex:1"><span class="pfx">${I("search", "s")}</span><input class="input" id="wz-dbq" placeholder="Cari database…" value="${esc(st.dbQ)}" data-bind="dbQ"/></div>
                <button class="btn sm ghost" data-act="wz-db-all">Pilih semua</button><button class="btn sm ghost" data-act="wz-db-none">Kosongkan</button>
                <button class="btn sm icon ghost" title="Muat ulang" data-act="wz-db-refresh">${I("refresh", "s")}</button>
              </div>
              <div class="picklist">${
                list.map((x) => `<div class="pick ${sel.has(x.name) ? "on" : ""}" data-act="wz-db-toggle" data-name="${esc(x.name)}" data-key="${esc(x.name)}">${CHK}<span class="n trunc">${esc(x.name)}</span><span class="m">${x.tables != null ? `${x.tables} tabel · ` : ""}${fmtBytes(x.size)}</span></div>`).join("") ||
                `<div class="empty sm"><p>Tidak ada database${q ? " yang cocok" : ""}.</p></div>`
              }</div>
              ${missing.length ? `<div class="hint" style="color:var(--amber);margin-top:6px">Tidak ditemukan di server: ${missing.map(esc).join(", ")}</div>` : ""}
              <div class="hint" style="margin-top:6px">${sel.size} dipilih${d.mode === "all" ? " · database baru yang dibuat nanti otomatis ikut dibackup" : ""}.</div>`;
          }
          return `
            <div class="row">
              <div class="field"><label>Koneksi</label><div class="ig"><select class="input" data-bind="job.connectionId">${all.map((x) => `<option value="${x.id}" ${x.id === j.connectionId ? "selected" : ""}>${esc(x.name)} · ${TYPE_LABEL[x.type]}</option>`).join("")}</select>
                <button class="btn icon" title="Koneksi baru" data-act="wz-new-conn">${I("plus", "s")}</button></div></div>
              <div class="field"><label>Nama jadwal</label><input class="input" id="wz-name" data-bind="job.name" value="${esc(j.name)}" placeholder="mis. Backup Harian Produksi"/></div>
            </div>
            <div class="field"><label>${c && c.type === "sqlite" ? "File database" : "Database"}</label>
              <div class="seg full" style="margin-bottom:10px">
                <button class="${d.mode === "selected" ? "on" : ""}" data-act="wz-dbmode" data-v="selected">${I("db", "s")}Pilih tertentu</button>
                <button class="${d.mode === "all" ? "on" : ""}" data-act="wz-dbmode" data-v="all">${I("layers", "s")}Semua (otomatis)</button>
              </div>${area}</div>`;
        },
        validate(s) {
          const j = s.job;
          if (!j.connectionId || !connById(j.connectionId)) return "Pilih koneksi database.";
          if (j.databases.mode === "selected" && !j.databases.list.length) return "Pilih minimal satu database.";
          autoName();
          if (!j.name.trim()) return "Isi nama jadwal.";
          return null;
        },
      },
      { t: "Jadwal", render: (s) => scheduleEditor(s.job.schedule), validate: (s) => validateSchedule(s.job.schedule) },
      {
        t: "Penyimpanan",
        render(s) {
          const j = s.job;
          const o = j.options;
          const c = connById(j.connectionId);
          const sqlite = c && c.type === "sqlite";
          const sample = (j.databases.mode === "selected" && j.databases.list[0]) || (s.dbs && s.dbs[0] && s.dbs[0].name) || "nama_db";
          const base = safeName(String(sample).replace(/\.(sqlite3?|db3?|s3db)$/i, ""));
          const sep = S.snap.platform === "win32" ? "\\" : "/";
          const now = new Date();
          const ex = [j.destination.replace(/[\\/]+$/, ""), o.subfolderPerDb ? base : "", `${base}_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_02-00-00.sql${o.gzip ? ".gz" : ""}`].filter(Boolean).join(sep);
          return `
            <div class="field"><label>Folder tujuan</label>
              <div class="ig"><input class="input mono" id="wz-dest" data-bind="job.destination" value="${esc(j.destination)}"/><button class="btn" data-act="wz-browse">Pilih folder…</button></div>
              <div class="hint">Contoh: <span class="mono sel">${esc(ex)}</span></div>
              <div class="hint">Bisa folder lokal, drive eksternal, folder jaringan (<span class="mono">\\\\NAS\\backup</span>), atau folder Google Drive/OneDrive.</div></div>
            <div class="row">
              ${retentionField(j.retention, "backup per database")}
              <div class="field"><label>Format</label>
                <div class="seg full"><button class="${!o.gzip ? "on" : ""}" data-act="wz-gzip" data-v="0">.sql</button><button class="${o.gzip ? "on" : ""}" data-act="wz-gzip" data-v="1">.sql.gz (kompres)</button></div>
                <div class="hint" style="margin-top:6px">${o.gzip ? "5–10× lebih kecil. Ekstrak dulu sebelum di-import." : "Bisa langsung di-import via phpMyAdmin, HeidiSQL, dll."}</div></div>
            </div>
            <div class="lbl" style="margin:4px 0 8px">Opsi lanjutan</div>
            ${optRow("job.options.subfolderPerDb", o.subfolderPerDb, "Subfolder per database", "Setiap database disimpan di foldernya sendiri.")}
            ${sqlite ? "" : optRow("job.options.createDatabase", o.createDatabase, "Sertakan CREATE DATABASE", "Database dibuat otomatis saat file di-restore.")}
            ${optRow("job.options.dropTable", o.dropTable, "Sertakan DROP TABLE IF EXISTS", "Tabel lama ditimpa saat restore sehingga hasilnya identik.")}
            ${sqlite ? "" : optRow("job.options.stripDefiner", o.stripDefiner, c && c.type === "postgres" ? "Tanpa owner (--no-owner)" : "Hapus DEFINER", "Memudahkan restore ke server lain dengan user berbeda.")}
            ${
              c && c.type === "mysql"
                ? `<div class="opt"><div class="grow"><div class="t">Engine backup</div><div class="s">Bawaan tidak butuh instalasi apa pun. Pilih mysqldump untuk memakai tool resmi.</div></div>
              <div class="seg"><button class="${o.engine !== "tool" ? "on" : ""}" data-act="wz-engine" data-v="builtin">Bawaan</button><button class="${o.engine === "tool" ? "on" : ""}" data-act="wz-engine" data-v="tool">mysqldump</button></div></div>`
                : ""
            }`;
        },
        validate(s) {
          if (!s.job.destination.trim()) return "Tentukan folder tujuan.";
          if (s.job.retention.mode !== "none" && !(Number(s.job.retention.value) >= 1)) return "Nilai retensi minimal 1.";
          return null;
        },
      },
      {
        t: "Ringkasan",
        render(s) {
          const j = s.job;
          const c = connById(j.connectionId);
          const d = j.databases;
          const next = Sched.nextRun(j.schedule, new Date());
          return `<div class="summary">
            ${summaryRow("Nama", esc(j.name), 0)}
            ${summaryRow("Koneksi", c ? `${esc(c.name)} <span class="muted">· ${TYPE_LABEL[c.type]}</span>` : "—", 0)}
            ${summaryRow("Database", d.mode === "all" ? `Semua${d.exclude.length ? ` <span class="muted">kecuali ${d.exclude.map(esc).join(", ")}</span>` : ""}` : `<div style="display:flex;flex-wrap:wrap;gap:4px">${d.list.map((n) => `<span class="tag">${esc(n)}</span>`).join("")}</div>`, 0)}
            ${summaryRow("Jadwal", `${esc(Sched.describe(j.schedule))}<div class="muted" style="font-weight:400;font-size:12px">Berikutnya ${next ? `${fmtDayTime(next.toISOString())} (${rel(next.toISOString())})` : "—"}</div>`, 1)}
            ${summaryRow("Tujuan", `<span class="mono">${esc(j.destination)}</span>`, 2)}
            ${summaryRow("Format", `${j.options.gzip ? ".sql.gz" : ".sql"} · ${retText(j.retention, "terakhir")}`, 2)}
          </div>${summaryEnd(s)}`;
        },
      },
    ],
    extraActions: {
      "wz-new-conn"() {
        openConnModal(null, (saved) => {
          st.job.connectionId = saved.id;
          st.job.databases.list = [];
          st.job.databases.exclude = [];
          st.dbs = null;
          loadDbs();
        });
      },
      "wz-dbmode"(el) {
        st.job.databases.mode = el.dataset.v;
        autoName();
        render();
      },
      "wz-db-toggle"(el) {
        const n = el.dataset.name;
        const d = st.job.databases;
        if (d.mode === "all") d.exclude = d.exclude.includes(n) ? d.exclude.filter((x) => x !== n) : [...d.exclude, n];
        else d.list = d.list.includes(n) ? d.list.filter((x) => x !== n) : [...d.list, n];
        autoName();
        render();
      },
      "wz-db-all"() {
        const d = st.job.databases;
        if (d.mode === "all") d.exclude = [];
        else d.list = [...new Set([...d.list, ...st.dbs.map((x) => x.name)])];
        autoName();
        render();
      },
      "wz-db-none"() {
        const d = st.job.databases;
        if (d.mode === "all") d.exclude = st.dbs.map((x) => x.name);
        else d.list = [];
        autoName();
        render();
      },
      "wz-db-refresh": () => loadDbs(),
      async "wz-browse"() {
        const p = await api.pickFolder(st.job.destination);
        if (p) {
          st.job.destination = p;
          render();
        }
      },
      "wz-gzip"(el) {
        st.job.options.gzip = el.dataset.v === "1";
        render();
      },
      "wz-engine"(el) {
        st.job.options.engine = el.dataset.v;
        render();
      },
    },
  });
  m.onBind = (p) => {
    if (p === "job.name") st.nameTouched = true;
    if (p === "job.connectionId") {
      st.job.databases.list = [];
      st.job.databases.exclude = [];
      st.dbs = null;
      loadDbs();
    }
    if (p.startsWith("job.schedule")) autoName();
  };
  openModal(m);
  if (job.connectionId && connById(job.connectionId)) loadDbs();
}

// ====================================================================
// Wizard backup folder & file
// ====================================================================
const EXCLUDE_PRESETS = ["node_modules", ".git", "vendor", "*.log", "*.tmp", "cache", "tmp", "Thumbs.db", "~$*"];

function openFilesWizard(existing, { duplicate = false } = {}) {
  const job = existing
    ? clone(existing)
    : { kind: "files", name: "", enabled: true, sources: [], excludes: ["node_modules", ".git", "*.log", "*.tmp"], mode: "zip", destination: settings().defaultDestination, options: {}, retention: { mode: "count", value: 7 } };
  if (duplicate) {
    delete job.id;
    job.name = `${job.name} (salinan)`;
  }
  job.kind = "files";
  job.schedule = baseSchedule(job.schedule);
  job.options = { compression: "normal", mirrorDelete: false, ...job.options };
  job.retention = { mode: "count", value: 7, ...job.retention };
  const st = { job, isNew: !existing || duplicate, nameTouched: !!existing, scans: {}, newSrc: "", newEx: "", runNow: !existing || duplicate, maxStep: existing && !duplicate ? 3 : 0 };

  const scanTimers = {};
  const scanSource = (p) => {
    clearTimeout(scanTimers[p]);
    scanTimers[p] = setTimeout(async () => {
      st.scans[p] = { loading: true };
      render();
      try {
        st.scans[p] = await api.scanFolder({ path: p, excludes: st.job.excludes });
      } catch (e) {
        st.scans[p] = { error: e.message };
      }
      render();
    }, 250);
  };
  const rescanAll = () => st.job.sources.forEach(scanSource);
  const autoName = () => {
    if (st.nameTouched || !st.job.sources.length) return;
    const base = st.job.sources[0].split(/[\\/]/).filter(Boolean).pop() || "Folder";
    st.job.name = st.job.sources.length > 1 ? `Folder ${base} +${st.job.sources.length - 1}` : `Folder ${base}`;
  };
  const addSources = (paths) => {
    for (const p of paths) {
      const v = String(p).trim().replace(/[\\/]+$/, "");
      if (v && !st.job.sources.some((x) => x.toLowerCase() === v.toLowerCase())) {
        st.job.sources.push(v);
        scanSource(v);
      }
    }
    autoName();
    render();
  };

  const m = makeWizard({
    title: () => (st.isNew ? "Backup folder baru" : "Ubah backup folder"),
    state: st,
    steps: [
      {
        t: "Sumber",
        render(s) {
          const j = s.job;
          const totals = j.sources.reduce((a, p) => {
            const r = s.scans[p];
            if (r && r.files != null) {
              a.files += r.files;
              a.bytes += r.bytes;
            }
            return a;
          }, { files: 0, bytes: 0 });
          return `
            <div class="field"><label>Nama jadwal</label><input class="input" id="wz-name" data-bind="job.name" value="${esc(j.name)}" placeholder="mis. Backup htdocs XAMPP"/></div>
            <div class="field"><label>Folder yang dibackup</label>
              ${
                j.sources.length
                  ? `<div class="srcs">${j.sources
                      .map((p, i) => {
                        const r = s.scans[p];
                        const meta = !r ? "" : r.loading ? `<span class="spin" style="width:11px;height:11px"></span> menghitung…` : r.error ? `<span style="color:var(--red)">${esc(r.error)}</span>` : `${fmtNum(r.files)} file · ${fmtBytes(r.bytes)}${r.truncated ? "+" : ""}`;
                        return `<div class="src" data-key="${esc(p)}">${I("folder", "s")}<div class="grow"><div class="mono trunc" title="${esc(p)}">${esc(p)}</div><div class="m">${meta}</div></div>
                          <button class="btn xs icon ghost" data-act="fs-open" data-i="${i}" title="Buka">${I("ext", "s")}</button>
                          <button class="btn xs icon ghost" data-act="fs-del" data-i="${i}" title="Hapus dari daftar">${I("x", "s")}</button></div>`;
                      })
                      .join("")}</div>
                     <div class="hint" style="margin-top:6px">Total: <b class="num">${fmtNum(totals.files)}</b> file · <b class="num">${fmtBytes(totals.bytes)}</b> (setelah pengecualian)</div>`
                  : `<div class="srcs"><div class="empty sm"><p>Belum ada folder. Tambahkan folder aplikasi, mis. <span class="mono">C:\\xampp\\htdocs\\app</span>.</p></div></div>`
              }
              <div class="ig" style="margin-top:8px">
                <input class="input mono" id="fs-new" placeholder="Ketik/tempel path folder lalu Enter" value="${esc(s.newSrc)}" data-bind="newSrc" data-enter="fs-add-typed"/>
                <button class="btn" data-act="fs-add-typed">Tambah</button>
                <button class="btn pri" data-act="fs-pick">${I("folder", "s")}Pilih folder…</button>
              </div></div>
            <div class="field"><label>Kecualikan</label>
              <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px">${j.excludes.map((x, i) => `<span class="tag x mono" data-key="ex-${esc(x)}">${esc(x)}<button data-act="fs-ex-del" data-i="${i}" title="Hapus">${I("x", "xs")}</button></span>`).join("") || `<span class="muted">Tidak ada, semua file ikut dibackup.</span>`}</div>
              <div class="ig"><input class="input mono" id="fs-ex" style="max-width:260px" placeholder="mis. *.bak atau storage/logs" value="${esc(s.newEx)}" data-bind="newEx" data-enter="fs-ex-add"/><button class="btn" data-act="fs-ex-add">Tambah</button></div>
              <div class="presets" style="margin-top:8px">${EXCLUDE_PRESETS.filter((p) => !j.excludes.includes(p)).map((p) => `<button class="preset mono" data-act="fs-ex-preset" data-v="${esc(p)}">+ ${esc(p)}</button>`).join("")}</div>
              <div class="hint" style="margin-top:6px">Nama (<span class="mono">node_modules</span>), wildcard (<span class="mono">*.log</span>), atau path relatif (<span class="mono">storage/cache</span>).</div></div>`;
        },
        validate(s) {
          if (!s.job.sources.length) return "Tambahkan minimal satu folder.";
          const bad = s.job.sources.find((p) => s.scans[p] && s.scans[p].error);
          if (bad) return `Folder tidak bisa dibaca: ${bad}`;
          autoName();
          if (!s.job.name.trim()) return "Isi nama jadwal.";
          return null;
        },
      },
      { t: "Jadwal", render: (s) => scheduleEditor(s.job.schedule), validate: (s) => validateSchedule(s.job.schedule) },
      {
        t: "Penyimpanan",
        render(s) {
          const j = s.job;
          const o = j.options;
          const zip = j.mode !== "mirror";
          const sep = S.snap.platform === "win32" ? "\\" : "/";
          const now = new Date();
          const label = (j.sources[0] || "folder").split(/[\\/]/).filter(Boolean).pop() || "folder";
          const ex = zip ? `${j.destination.replace(/[\\/]+$/, "")}${sep}${safeName(j.name || "backup")}_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_02-00-00.zip` : `${j.destination.replace(/[\\/]+$/, "")}${sep}${label}${sep}…`;
          return `
            <div class="field"><label>Metode</label>
              <div class="typecards" style="grid-template-columns:1fr 1fr;margin-bottom:0">
                <button class="typecard ${zip ? "on" : ""}" data-act="fs-mode" data-v="zip">${I("archive", "s")}<div><b>Arsip ZIP bertanggal</b><br/><small>Satu file .zip per backup, bisa disimpan beberapa versi</small></div></button>
                <button class="typecard ${!zip ? "on" : ""}" data-act="fs-mode" data-v="mirror">${I("mirror", "s")}<div><b>Mirror (sinkron)</b><br/><small>Salinan 1:1 terbaru, hanya file berubah yang disalin, cepat</small></div></button>
              </div></div>
            <div class="field"><label>Folder tujuan</label>
              <div class="ig"><input class="input mono" id="wz-dest" data-bind="job.destination" value="${esc(j.destination)}"/><button class="btn" data-act="wz-browse">Pilih folder…</button></div>
              <div class="hint">Hasil: <span class="mono sel">${esc(ex)}</span></div></div>
            ${
              zip
                ? `<div class="row">${retentionField(j.retention, "arsip terakhir")}
                <div class="field"><label>Kompresi</label><div class="seg full">${[
                  ["fast", "Cepat"],
                  ["normal", "Normal"],
                  ["max", "Maksimal"],
                ]
                  .map(([v, l]) => `<button class="${o.compression === v ? "on" : ""}" data-act="fs-comp" data-v="${v}">${l}</button>`)
                  .join("")}</div>
                  <div class="hint" style="margin-top:6px">File yang sudah terkompres (jpg, zip, mp4…) disimpan apa adanya agar cepat.</div></div></div>`
                : optRow("job.options.mirrorDelete", o.mirrorDelete, "Hapus file yang sudah tidak ada di sumber", "Tujuan menjadi salinan persis. Matikan jika ingin tetap menyimpan file yang terhapus di sumber.")
            }
            <div class="callout info" style="margin:8px 0 0">${I("info", "s")}<div class="grow">File yang sedang dikunci program lain (mis. data MySQL yang sedang berjalan) akan dilewati dan dicatat sebagai peringatan. Untuk database, gunakan menu <b>Backup Database</b>.</div></div>`;
        },
        validate(s) {
          if (!s.job.destination.trim()) return "Tentukan folder tujuan.";
          const dest = s.job.destination.toLowerCase().replace(/[\\/]+$/, "");
          const inside = s.job.sources.find((p) => dest === p.toLowerCase() || dest.startsWith(p.toLowerCase() + "\\") || dest.startsWith(p.toLowerCase() + "/"));
          if (inside) return "Folder tujuan tidak boleh berada di dalam folder sumber.";
          if (s.job.mode !== "mirror" && s.job.retention.mode !== "none" && !(Number(s.job.retention.value) >= 1)) return "Nilai retensi minimal 1.";
          return null;
        },
      },
      {
        t: "Ringkasan",
        render(s) {
          const j = s.job;
          const next = Sched.nextRun(j.schedule, new Date());
          const total = j.sources.reduce((a, p) => a + ((s.scans[p] && s.scans[p].bytes) || 0), 0);
          return `<div class="summary">
            ${summaryRow("Nama", esc(j.name), 0)}
            ${summaryRow("Folder", `<div style="display:flex;flex-direction:column;gap:2px">${j.sources.map((p) => `<span class="mono">${esc(p)}</span>`).join("")}</div>${total ? `<div class="muted" style="font-weight:400;font-size:12px">± ${fmtBytes(total)}</div>` : ""}`, 0)}
            ${summaryRow("Kecualikan", j.excludes.length ? `<div style="display:flex;flex-wrap:wrap;gap:4px">${j.excludes.map((x) => `<span class="tag mono">${esc(x)}</span>`).join("")}</div>` : `<span class="muted">—</span>`, 0)}
            ${summaryRow("Jadwal", `${esc(Sched.describe(j.schedule))}<div class="muted" style="font-weight:400;font-size:12px">Berikutnya ${next ? `${fmtDayTime(next.toISOString())} (${rel(next.toISOString())})` : "—"}</div>`, 1)}
            ${summaryRow("Metode", j.mode === "mirror" ? `Mirror${j.options.mirrorDelete ? " · hapus file yang hilang" : ""}` : `Arsip ZIP · ${retText(j.retention, "terakhir")}`, 2)}
            ${summaryRow("Tujuan", `<span class="mono">${esc(j.destination)}</span>`, 2)}
          </div>${summaryEnd(s)}`;
        },
      },
    ],
    extraActions: {
      async "fs-pick"() {
        const ps = await api.pickFolders(st.job.sources[0]);
        if (ps.length) addSources(ps);
      },
      "fs-add-typed"() {
        if (!st.newSrc.trim()) return $("#fs-new") && $("#fs-new").focus();
        addSources([st.newSrc]);
        st.newSrc = "";
        render();
      },
      "fs-del"(el) {
        const p = st.job.sources[Number(el.dataset.i)];
        st.job.sources = st.job.sources.filter((x) => x !== p);
        delete st.scans[p];
        render();
      },
      "fs-open": (el) => api.openPath(st.job.sources[Number(el.dataset.i)]),
      "fs-ex-add"() {
        const v = st.newEx.trim();
        if (!v) return;
        if (!st.job.excludes.includes(v)) st.job.excludes.push(v);
        st.newEx = "";
        rescanAll();
        render();
      },
      "fs-ex-preset"(el) {
        if (!st.job.excludes.includes(el.dataset.v)) st.job.excludes.push(el.dataset.v);
        rescanAll();
        render();
      },
      "fs-ex-del"(el) {
        st.job.excludes.splice(Number(el.dataset.i), 1);
        rescanAll();
        render();
      },
      "fs-mode"(el) {
        st.job.mode = el.dataset.v;
        render();
      },
      "fs-comp"(el) {
        st.job.options.compression = el.dataset.v;
        render();
      },
      async "wz-browse"() {
        const p = await api.pickFolder(st.job.destination);
        if (p) {
          st.job.destination = p;
          render();
        }
      },
    },
  });
  m.onBind = (p) => {
    if (p === "job.name") st.nameTouched = true;
  };
  openModal(m);
  rescanAll();
}
