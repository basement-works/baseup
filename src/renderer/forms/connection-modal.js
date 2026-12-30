"use strict";
// Dialog koneksi database (MySQL/MariaDB, PostgreSQL, SQLite).
/* global api, S, $, esc, I, CHK, clone, morph, fmtBytes, fmtNum, fmtDayTime, rel, toLocalInput, nowRounded, safeName, pad, Sched,
   cfg, settings, connById, render, refresh, toast, go, TYPE_LABEL */

// ====================================================================
const CONN_TYPES = [
  ["mysql", "MySQL / MariaDB", "XAMPP, Laragon, server", "server"],
  ["postgres", "PostgreSQL", "Butuh pg_dump", "server"],
  ["sqlite", "SQLite", "File .db / .sqlite", "file"],
];
const DEF = { mysql: { port: 3306, user: "root" }, postgres: { port: 5432, user: "postgres" } };

function openConnModal(existing, onSaved, type = null) {
  const st = {
    d: existing ? { ...existing, password: "" } : { type: "mysql", name: "", host: "127.0.0.1", port: 3306, user: "root", password: "", ssl: false, sslVerify: true, path: "" },
    showPw: false,
    testing: false,
    result: null,
    saving: false,
  };
  const isNew = !existing;
  if (isNew && DEF[type]) Object.assign(st.d, DEF[type], { type });
  // Pilihan sertifikat hanya muncul saat dibutuhkan: koneksi lama yang belum memeriksa,
  // CA sendiri sudah dipilih, atau tes gagal karena sertifikat.
  const sslExtra = (d, r) => {
    if (!d.ssl) return "";
    const needCa = d.sslCa || (r && !r.ok && /^Sertifikat server|^File (ini bukan )?sertifikat/.test(r.error));
    if (d.sslVerify && !needCa && !(existing && existing.ssl && !existing.sslVerify)) return "";
    const verify = optRow("d.sslVerify", d.sslVerify, "Pastikan keaslian server", "Disarankan.");
    const ca =
      !d.sslVerify || !needCa
        ? ""
        : `<div class="field"><label>Sertifikat CA</label><div class="ig"><input class="input mono" readonly value="${esc(!d.sslCa ? "" : d.sslCa.includes("BEGIN CERTIFICATE") ? "Tersimpan" : d.sslCa)}" placeholder="File .pem, .crt, atau .cer dari penyedia server"/><button class="btn" data-act="cn-ca">Pilih…</button>${d.sslCa ? `<button class="btn icon ghost" data-act="cn-ca-clear" title="Hapus sertifikat">${I("x", "s")}</button>` : ""}</div></div>`;
    return verify + ca;
  };
  const m = {
    state: st,
    onBind(p, v) {
      st.result = null;
      if (p === "d.ssl" && v && !(existing && existing.ssl)) st.d.sslVerify = true;
    },
    render() {
      const d = st.d;
      const r = st.result;
      const sqlite = d.type === "sqlite";
      const fields = sqlite
        ? `<div class="field"><label>Lokasi file atau folder</label>
            <div class="ig"><input class="input mono" id="cn-path" data-bind="d.path" value="${esc(d.path)}" placeholder="C:\\app\\data\\app.db"/>
              <button class="btn" data-act="cn-file">File…</button><button class="btn" data-act="cn-folder">Folder…</button></div>
            <div class="hint">Pilih folder untuk mem-backup semua file SQLite di dalamnya.</div></div>`
        : `<div class="row r3"><div class="field"><label>Host</label><input class="input mono" id="cn-host" data-bind="d.host" value="${esc(d.host)}" placeholder="127.0.0.1"/></div>
            <div class="field"><label>Port</label><input class="input mono" id="cn-port" type="number" data-bind="d.port" data-t="num" value="${esc(d.port)}"/></div></div>
          <div class="row"><div class="field"><label>Username</label><input class="input mono" id="cn-user" data-bind="d.user" value="${esc(d.user)}"/></div>
            <div class="field"><label>Password</label><div class="iw"><input class="input mono" id="cn-pw" type="${st.showPw ? "text" : "password"}" data-bind="d.password" value="${esc(d.password)}" placeholder="${!isNew && existing.hasPassword ? "•••••• (tidak diubah)" : "kosong bila tanpa password"}"/>
              <button class="btn xs icon ghost sfx" data-act="cn-pw" title="Tampilkan">${I(st.showPw ? "eyeoff" : "eye", "s")}</button></div></div></div>
          <div class="opt" style="padding-top:2px"><div class="grow"><div class="t">SSL/TLS</div></div>${sw("d.ssl", d.ssl)}</div>${sslExtra(d, r)}`;
      return `<div class="modal md">
        <div class="m-h"><div class="grow"><h2>${isNew ? "Koneksi baru" : "Ubah koneksi"}</h2></div>${closeBtn}</div>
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
      async "cn-ca"() {
        const p = await api.pickFile({ title: "Pilih sertifikat CA", filters: [{ name: "Sertifikat", extensions: ["pem", "crt", "cer", "der"] }, { name: "Semua file", extensions: ["*"] }] });
        if (p) {
          st.d.sslCa = p;
          st.result = null;
          render();
        }
      },
      "cn-ca-clear"() {
        st.d.sslCa = "";
        st.result = null;
        render();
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
