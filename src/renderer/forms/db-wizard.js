"use strict";
// Wizard jadwal backup database.
/* global api, S, $, esc, I, CHK, clone, morph, fmtBytes, fmtNum, fmtDayTime, rel, toLocalInput, nowRounded, safeName, pad, Sched,
   cfg, settings, connById, render, refresh, toast, go, TYPE_LABEL */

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
  job.retry = { count: 2, delayMin: 5, ...job.retry };
  job.verify = job.verify !== false;
  job.encryption = { enabled: false, password: "", again: "", ...job.encryption };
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
          const now = new Date();
          const ex = destJoin(j.targetId, j.destination, o.subfolderPerDb ? base : "", `${base}_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_02-00-00.sql${o.gzip ? ".gz" : ""}`);
          return `
            ${destField(j, { example: ex })}
            <div class="row">
              ${retentionField(j.retention, "backup per database")}
              <div class="field"><label>Format</label>
                <div class="seg full"><button class="${!o.gzip ? "on" : ""}" data-act="wz-gzip" data-v="0">.sql</button><button class="${o.gzip ? "on" : ""}" data-act="wz-gzip" data-v="1">.sql.gz (kompres)</button></div>
                <div class="hint" style="margin-top:6px">${o.gzip ? "5–10× lebih kecil. Ekstrak dulu sebelum di-import." : "Bisa langsung di-import via phpMyAdmin, HeidiSQL, dll."}</div></div>
            </div>
            ${reliabilityFields(j)}
            ${encryptionFields(j, true)}
            <div class="lbl" style="margin:12px 0 8px">Opsi lanjutan</div>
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
          if (s.job.targetId && !targetById(s.job.targetId)) return "Lokasi simpan sudah dihapus, pilih lokasi lain.";
          if (s.job.retention.mode !== "none" && !(Number(s.job.retention.value) >= 1)) return "Nilai retensi minimal 1.";
          if (encryptionError(s.job)) return encryptionError(s.job);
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
            ${summaryRow("Tujuan", `${esc(targetName(j.targetId))}<div class="mono muted" style="font-weight:400;font-size:12px">${esc(j.destination)}</div>`, 2)}
            ${summaryRow("Format", `${j.encryption.enabled ? ".sql.zip · terenkripsi AES-256" : j.options.gzip ? ".sql.gz" : ".sql"} · ${retText(j.retention, "terakhir")}`, 2)}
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
      ...destActions(st),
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
