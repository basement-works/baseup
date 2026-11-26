"use strict";
/* global api, S, $, esc, I, render, toast, cfg, settings, openModal, closeModal, closeBtn, fmtBytes, fmtNum, fmtDate, TYPE_LABEL, targetName, pad */
// Dialog "Restore satu klik": mengembalikan file backup dari Riwayat ke database
// (baru atau menimpa yang asli) atau mengekstrak arsip folder.

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
};
const winJoin = (dir, name) => `${String(dir).replace(/[\\/]+$/, "")}\\${name}`;
const dirOf = (p) => String(p).replace(/[\\/][^\\/]*$/, "");

let restoreModal = null;
let lastPaint = 0;
api.on("restore-progress", (p) => {
  if (!restoreModal) return;
  Object.assign(restoreModal.state.prog, p);
  // batasi frekuensi render agar tetap halus
  const now = Date.now();
  if (now - lastPaint > 120) {
    lastPaint = now;
    render();
  }
});

async function openRestoreModal(runId, index) {
  const info = await api.restoreInfo({ runId, index });
  const files = info.kind === "files";
  const base = String(info.db || "").replace(/\.(sqlite3?|db3?|s3db)$/i, "");
  const st = {
    info,
    mode: "new",
    connectionId: info.connectionId || (cfg().connections[0] || {}).id || "",
    dbName: `${base}_restore_${today()}`,
    sqlitePath: info.sqliteFile ? winJoin(dirOf(info.sqliteFile), `${base}_restore_${today()}.db`) : "",
    folderMode: "new",
    destFolder: winJoin(settings().defaultDestination, `Restore ${info.jobName} ${today()}`.replace(/[\\/:*?"<>|]/g, "_")),
    password: "",
    confirm: false,
    running: false,
    prog: {},
    result: null,
    error: null,
  };
  const conn = () => cfg().connections.find((c) => c.id === st.connectionId);
  const overwrite = () => (files ? st.folderMode === "original" : st.mode === "overwrite");

  const progressHtml = () => {
    const p = st.prog;
    const label = { download: "Mengunduh file backup…", safety: "Membuat backup pengaman dari isi saat ini…", restore: files ? "Mengekstrak file…" : "Memulihkan database…" }[p.phase] || "Menyiapkan…";
    const frac = p.total ? Math.min(1, (p.read || 0) / p.total) : null;
    return `<div class="rs-prog">
      <div class="rs-pl"><span class="spin"></span><b>${label}</b><span class="grow"></span><span class="num muted">${frac == null ? "" : `${Math.round(frac * 100)}%`}</span></div>
      <div class="bar ${frac == null ? "ind" : ""}"><span style="width:${frac == null ? 30 : frac * 100}%"></span></div>
      <div class="muted num rs-sub">${p.total ? `${fmtBytes(p.read || 0)} dari ${fmtBytes(p.total)}` : ""}${p.statements ? `<span class="sep">·</span>${fmtNum(p.statements)} pernyataan SQL` : ""}${p.current ? `<span class="sep">·</span><span class="mono">${esc(p.current)}</span>` : ""}</div>
    </div>`;
  };

  const resultHtml = () => {
    const r = st.result;
    const lines = [];
    if (r.database) lines.push(`Database <b>${esc(r.database)}</b>${r.tables != null ? ` · ${fmtNum(r.tables)} tabel` : ""}${r.statements ? ` · ${fmtNum(r.statements)} pernyataan` : ""}`);
    if (r.file) lines.push(`File <span class="mono sel">${esc(r.file)}</span>${r.tables != null ? ` · ${fmtNum(r.tables)} tabel` : ""}`);
    if (r.files != null) lines.push(`${fmtNum(r.files)} file (${fmtBytes(r.bytes)}) ke <span class="mono sel">${esc(r.dest)}</span>`);
    if (r.safety) lines.push(`Backup pengaman isi sebelumnya: <span class="mono sel">${esc(r.safety)}</span>`);
    return `<div class="result ok">${I("ok", "s")}<div><b>Restore selesai</b>${lines.map((l) => `<div>${l}</div>`).join("")}</div></div>`;
  };

  const formHtml = () => {
    const i = st.info;
    const c = conn();
    let dest = "";
    if (files) {
      dest = `<div class="field"><label>Pulihkan ke</label><div class="seg full">
          <button class="${st.folderMode === "new" ? "on" : ""}" data-act="rs-fmode" data-v="new">Folder baru (disarankan)</button>
          <button class="${st.folderMode === "original" ? "on" : ""}" data-act="rs-fmode" data-v="original">Lokasi asli</button></div></div>
        ${
          st.folderMode === "new"
            ? `<div class="field"><label>Folder tujuan</label><div class="ig"><input class="input mono" data-bind="destFolder" value="${esc(st.destFolder)}"/><button class="btn" data-act="rs-pick">Pilih…</button></div>
                <div class="hint">Isi arsip diekstrak ke folder ini, dikelompokkan per folder sumber.</div></div>`
            : `<div class="callout warn">${I("alert", "s")}<div class="grow"><b>File dengan nama sama akan ditimpa</b> di:<ul class="mono">${i.sources.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>File lain yang tidak ada di arsip dibiarkan.</div></div>`
        }`;
    } else {
      const same = cfg().connections.filter((x) => !i.connectionType || x.type === i.connectionType);
      dest = `<div class="field"><label>Pulihkan ke</label><div class="seg full">
          <button class="${st.mode === "new" ? "on" : ""}" data-act="rs-mode" data-v="new">${c && c.type === "sqlite" ? "File database baru" : "Database baru"} (disarankan)</button>
          <button class="${st.mode === "overwrite" ? "on" : ""}" data-act="rs-mode" data-v="overwrite">Timpa yang asli</button></div></div>
        <div class="row">
          <div class="field"><label>Koneksi</label><select class="input" data-bind="connectionId">${same.map((x) => `<option value="${x.id}" ${x.id === st.connectionId ? "selected" : ""}>${esc(x.name)} · ${TYPE_LABEL[x.type]}</option>`).join("")}</select></div>
          ${
            c && c.type === "sqlite"
              ? ""
              : `<div class="field"><label>Nama database</label><input class="input mono" data-bind="dbName" value="${esc(st.mode === "overwrite" ? i.db : st.dbName)}" ${st.mode === "overwrite" ? "disabled" : ""}/></div>`
          }
        </div>
        ${
          c && c.type === "sqlite"
            ? st.mode === "new"
              ? `<div class="field"><label>File tujuan</label><input class="input mono" data-bind="sqlitePath" value="${esc(st.sqlitePath)}"/><div class="hint">File baru; file asli tidak disentuh.</div></div>`
              : `<div class="field"><label>File yang ditimpa</label><div class="input mono ro">${esc(i.sqliteFile || "")}</div></div>`
            : ""
        }
        ${overwrite() ? `<div class="callout warn">${I("alert", "s")}<div class="grow"><b>Isi saat ini akan diganti seluruhnya.</b> Sebelum menimpa, Baseup otomatis membuat backup pengaman dari isi sekarang di folder data aplikasi.</div></div>` : ""}`;
    }
    const pw = i.encrypted
      ? `<div class="field"><label>${I("lock", "xs")} Password arsip${i.jobPassword ? ' <span class="muted">(kosongkan = pakai password jadwal)</span>' : ""}</label><input class="input" type="password" id="rs-pw" data-bind="password" value="${esc(st.password)}" placeholder="${i.jobPassword ? "••••••••" : "password saat backup dibuat"}"/></div>`
      : "";
    const confirm = overwrite()
      ? `<label class="rs-confirm"><input type="checkbox" data-bind="confirm" ${st.confirm ? "checked" : ""}/> Saya mengerti isi saat ini akan diganti.</label>`
      : "";
    return `${dest}${pw}${i.remote ? `<div class="hint">${I("cloud", "xs")} File diunduh dulu dari <b>${esc(targetName(i.targetId))}</b>.</div>` : ""}${confirm}`;
  };

  const m = {
    state: st,
    onBind() {
      st.error = null;
    },
    render() {
      const i = st.info;
      return `<div class="modal md">
        <div class="m-h"><div class="grow"><h2>Restore backup</h2><p>${esc(i.jobName)} · ${fmtDate(i.startedAt)}</p></div>${st.running ? "" : closeBtn}</div>
        <div class="m-b">
          <div class="rs-file">${I(files ? "archive" : "db", "s")}<div class="grow trunc"><b class="trunc">${esc(i.db || i.path.split(/[\\/]/).pop())}</b><div class="mono trunc muted" title="${esc(i.path)}">${esc(i.path)}</div></div>
            <span class="num muted">${fmtBytes(i.size)}</span>${i.encrypted ? `<span class="badge info">${I("lock", "xs")}AES-256</span>` : ""}</div>
          ${st.result ? resultHtml() : st.running ? progressHtml() : formHtml()}
          ${st.error ? `<div class="result bad">${I("alert", "s")}<div><b>Restore gagal</b><div>${esc(st.error)}</div></div></div>` : ""}
        </div>
        <div class="m-f"><span class="grow"></span>
          ${
            st.result
              ? `${st.result.safety || st.result.dest || st.result.file ? `<button class="btn" data-act="rs-open">${I("folder", "s")}Buka lokasi</button>` : ""}<button class="btn pri" data-act="modal-close">Selesai</button>`
              : st.running
                ? `<button class="btn" data-act="rs-cancel">Batalkan</button>`
                : `<button class="btn ghost" data-act="modal-close">Batal</button><button class="btn ${overwrite() ? "danger-solid" : "pri"}" data-act="rs-go" ${overwrite() && !st.confirm ? "disabled" : ""}>${I("refresh", "s")}${overwrite() ? "Timpa & restore" : "Mulai restore"}</button>`
          }
        </div></div>`;
    },
    onClose() {
      restoreModal = null;
    },
    actions: {
      "rs-mode"(el) {
        st.mode = el.dataset.v;
        st.confirm = false;
        render();
      },
      "rs-fmode"(el) {
        st.folderMode = el.dataset.v;
        st.confirm = false;
        render();
      },
      async "rs-pick"() {
        const p = await api.pickFolder(st.destFolder);
        if (p) {
          st.destFolder = p;
          render();
        }
      },
      "rs-cancel"() {
        api.restoreCancel();
      },
      "rs-open"() {
        const r = st.result;
        if (r.dest && r.files != null && !r.dest.includes(", ")) api.openPath(r.dest);
        else api.showItem(r.file || r.safety);
      },
      async "rs-go"() {
        if (st.running) return;
        if (overwrite() && !st.confirm) return;
        st.running = true;
        st.error = null;
        st.prog = {};
        render();
        try {
          st.result = await api.restoreRun({
            runId,
            index,
            mode: st.mode,
            connectionId: st.connectionId,
            dbName: st.mode === "overwrite" ? st.info.db : st.dbName,
            sqlitePath: st.sqlitePath,
            folderMode: st.folderMode,
            destFolder: st.destFolder,
            password: st.password,
          });
          toast("Restore beres. Datanya sudah kembali");
        } catch (e) {
          st.error = e.message;
        }
        st.running = false;
        render();
      },
    },
  };
  restoreModal = m;
  openModal(m);
}
