"use strict";
// Dialog lokasi simpan baru / ubah.
/* global api, S, $, esc, I, render, refresh, toast, cfg, openModal, closeModal, topModal, confirmBox, head, emptyState, cell, fmtBytes, shortPath, pad, safeName */

// ====================================================================
// result: hasil tes yang langsung ditampilkan saat dialog dibuka.
function openTargetModal(existing, onSaved, result = null) {
  const isNew = !existing;
  const st = {
    d: existing ? { ...existing } : { type: "smb", name: "", host: "", user: "", domain: "", password: "", port: 22, auth: "password", endpoint: "", region: "", accessKey: "", secretKey: "", bucket: "", preset: "aws" },
    testing: false,
    result,
    saving: false,
    showPw: false,
  };
  if (existing) st.d.auth = existing.has_privateKey ? "key" : "password";
  // Kunci server hanya berlaku untuk alamat tempat ia dikenali.
  const address = () => `${st.d.host}:${st.d.port || 22}`;
  let keyAddress = address();
  const secretPh = (f) => (!isNew && existing["has_" + f] ? "•••••• (tidak diubah)" : "");
  // Form SFTP lebih tinggi dari layar kecil: pastikan hasil tes terlihat.
  const showResult = () => $(".modal .result")?.scrollIntoView({ block: "nearest" });
  const m = {
    state: st,
    afterOpen: showResult,
    onBind() {
      st.result = null;
    },
    render() {
      const d = st.d;
      const r = st.result;
      const pw = (f, label, ph) => `<div class="field"><label>${label}</label><div class="iw"><input class="input mono" id="tg-${f}" type="${st.showPw ? "text" : "password"}" data-bind="d.${f}" value="${esc(d[f] || "")}" placeholder="${esc(secretPh(f) || ph || "")}"/><button class="btn xs icon ghost sfx" data-act="tg-pw" title="Tampilkan">${I(st.showPw ? "eyeoff" : "eye", "s")}</button></div></div>`;
      let fields = "";
      if (d.type === "smb") {
        fields = `
          <div class="field"><label>Server</label><input class="input mono" id="tg-host" data-bind="d.host" value="${esc(d.host)}" placeholder="192.168.1.10 atau SERVER-KANTOR"/>
            <div class="hint">Nama komputer atau IP.</div></div>
          <div class="row"><div class="field"><label>Username</label><input class="input mono" id="tg-user" data-bind="d.user" value="${esc(d.user || "")}" placeholder="administrator"/></div>
            <div class="field"><label>Domain <span class="muted">(opsional)</span></label><input class="input mono" data-bind="d.domain" value="${esc(d.domain || "")}" placeholder="KANTOR"/></div></div>
          ${pw("password", "Password")}
          <div class="callout info">${I("info", "s")}<div class="grow">Boleh kosong untuk memakai akun Windows Anda, kecuali backup dijalankan <b>Service Windows</b>.</div></div>
          <div class="callout">${I("wrench", "s")}<div class="grow"><b>Belum punya akun di server?</b> Buat dengan satu skrip.</div><button class="btn xs" data-act="tg-setup" ${isNew ? "disabled title='Simpan lokasi dulu'" : ""}>Siapkan server…</button></div>`;
      } else if (d.type === "sftp") {
        fields = `
          <div class="row r3"><div class="field"><label>Host</label><input class="input mono" id="tg-host" data-bind="d.host" value="${esc(d.host)}" placeholder="203.0.113.10 atau vps.domain.com"/></div>
            <div class="field"><label>Port</label><input class="input mono" type="number" data-bind="d.port" data-t="num" value="${esc(d.port || 22)}"/></div></div>
          <div class="field"><label>Username</label><input class="input mono" data-bind="d.user" value="${esc(d.user || "")}" placeholder="root"/></div>
          <div class="field"><label>Autentikasi</label><div class="seg"><button class="${d.auth !== "key" ? "on" : ""}" data-act="tg-auth" data-v="password">Password</button><button class="${d.auth === "key" ? "on" : ""}" data-act="tg-auth" data-v="key">Private key</button></div></div>
          ${
            d.auth === "key"
              ? `<div class="field"><label>Private key</label><textarea class="input mono" rows="4" data-bind="d.privateKey" placeholder="${esc(secretPh("privateKey") || "Tempel isi key (-----BEGIN OPENSSH PRIVATE KEY-----) atau path file")}">${esc(d.privateKey || "")}</textarea>
                <div class="ig" style="margin-top:6px"><button class="btn xs" data-act="tg-keyfile">${I("file", "xs")}Pilih file key…</button></div></div>${pw("passphrase", 'Passphrase <span class="muted">(opsional)</span>')}`
              : pw("password", "Password")
          }`;
      } else if (CLOUD_TYPES.includes(d.type)) {
        const google = d.type === "gdrive";
        const linked = d.authId || (!isNew && existing.has_refreshToken);
        fields = `
          <div class="cloud-acc ${linked ? "on" : ""}">${I(TARGET_TYPES[d.type].icon, "s")}
            <div class="grow">${linked ? `<b>Terhubung</b><div class="muted">${esc(d.account || "akun tersimpan")}</div>` : `<b>Belum terhubung</b><div class="muted">Login lewat browser.</div>`}</div>
            <button class="btn ${linked ? "" : "pri"}" data-act="tg-connect" ${st.connecting ? "disabled" : ""}>${st.connecting ? `<span class="spin"></span>Menunggu login…` : linked ? "Hubungkan ulang" : `Hubungkan ${google ? "akun Google" : "akun Microsoft"}`}</button></div>
          <div class="lbl" style="margin:14px 0 8px">Aplikasi OAuth</div>
          <div class="row"><div class="field"><label>Client ID</label><input class="input mono" data-bind="d.clientId" value="${esc(d.clientId || "")}" placeholder="${google ? "xxxx.apps.googleusercontent.com" : "00000000-0000-0000-0000-000000000000"}"/></div>
            ${google ? pw("clientSecret", "Client secret") : ""}</div>
          <div class="hint">${
            google
              ? "Dari Google Cloud Console: aktifkan Google Drive API, lalu buat OAuth client ID tipe <b>Desktop app</b>."
              : "Dari Azure Portal → App registrations: platform <b>Mobile and desktop</b> dengan redirect URI <span class='mono'>http://localhost</span>, dan aktifkan <b>Allow public client flows</b>."
          }</div>`;
      } else {
        fields = `
          <div class="field"><label>Provider</label><div class="presets">${S3_PRESETS.map(([k, l]) => `<button class="preset ${d.preset === k ? "on" : ""}" data-act="tg-preset" data-v="${k}">${l}</button>`).join("")}</div></div>
          <div class="row r3"><div class="field"><label>Endpoint ${d.preset === "aws" ? '<span class="muted">(kosong = AWS)</span>' : ""}</label><input class="input mono" id="tg-endpoint" data-bind="d.endpoint" value="${esc(d.endpoint || "")}" placeholder="https://..."/></div>
            <div class="field"><label>Region</label><input class="input mono" data-bind="d.region" value="${esc(d.region || "")}" placeholder="auto"/></div></div>
          <div class="row"><div class="field"><label>Access key ID</label><input class="input mono" data-bind="d.accessKey" value="${esc(d.accessKey || "")}"/></div>${pw("secretKey", "Secret access key")}</div>
          <div class="field"><label>Bucket <span class="muted">(opsional)</span></label><input class="input mono" data-bind="d.bucket" value="${esc(d.bucket || "")}" placeholder="isi bila key hanya punya akses ke satu bucket"/></div>`;
      }
      return `<div class="modal md">
        <div class="m-h"><div class="grow"><h2>${isNew ? "Lokasi simpan baru" : "Ubah lokasi simpan"}</h2></div><button class="btn sm icon ghost" data-act="modal-close">${I("x", "s")}</button></div>
        <div class="m-b">
          <div class="typecards">${["smb", "sftp", "s3", ...CLOUD_TYPES].map((k) => `<button class="typecard ${d.type === k ? "on" : ""}" data-act="tg-type" data-v="${k}" ${isNew ? "" : "disabled"}>${I(TARGET_TYPES[k].icon, "s")}<div><b>${TARGET_TYPES[k].label}</b><br/><small>${TARGET_TYPES[k].desc}</small></div></button>`).join("")}</div>
          <div class="field"><label>Nama lokasi</label><input class="input" id="tg-name" data-bind="d.name" value="${esc(d.name || "")}" placeholder="mis. Server Kantor, NAS Gudang, Cloud R2"/></div>
          ${fields}
          ${st.testing ? `<div class="result"><span class="spin"></span><div>Menghubungkan…</div></div>` : ""}
          ${r ? `<div class="result ${r.ok ? "ok" : "bad"}">${I(r.ok ? "ok" : "alert", "s")}<div>${r.ok ? `<b>Terhubung</b><div class="muted">${esc(r.info)} · ${r.ms} ms</div>` : `<b>${r.hostKeyChanged ? "Server ini berbeda dari sebelumnya" : "Gagal terhubung"}</b><div>${esc(r.error)}</div>${r.hostKeyChanged ? `<button class="btn xs" style="margin-top:8px" data-act="tg-trust">Percayai server ini</button>` : ""}`}</div></div>` : ""}
        </div>
        <div class="m-f">
          <button class="btn" data-act="tg-test" ${st.testing ? "disabled" : ""}>${I("zap", "s")}Tes koneksi</button>
          <span class="grow"></span>
          <button class="btn ghost" data-act="modal-close">Batal</button>
          <button class="btn pri" data-act="tg-save" ${st.saving ? "disabled" : ""}>Simpan</button>
        </div></div>`;
    },
    payload() {
      const d = { ...st.d };
      if (d.type === "sftp") {
        if (address() !== keyAddress) d.hostKey = "";
        if (d.auth === "key") delete d.password;
        else {
          delete d.privateKey;
          delete d.passphrase;
        }
      }
      return d;
    },
    actions: {
      "tg-setup"() {
        const saved = targetById(existing.id);
        openServerSetup(saved, () => {
          // modal lokasi masih terbuka di bawahnya: perbarui isian dengan akun baru
          const fresh = targetById(existing.id);
          if (fresh) Object.assign(st.d, { user: fresh.user, domain: fresh.domain || "", password: "" });
          st.result = null;
          render();
        });
      },
      async "tg-connect"() {
        const d = st.d;
        st.connecting = true;
        st.result = null;
        render();
        try {
          const r = await api.connectCloud({ provider: d.type, clientId: d.clientId, clientSecret: d.clientSecret, targetId: existing ? existing.id : null });
          d.authId = r.authId;
          d.account = r.account;
          if (!String(d.name || "").trim()) d.name = `${TARGET_TYPES[d.type].label}${r.account ? ` (${r.account})` : ""}`;
          toast("Akun terhubung");
        } catch (e) {
          st.result = { ok: false, error: e.message };
        }
        st.connecting = false;
        render();
      },
      "tg-type"(el) {
        st.d.type = el.dataset.v;
        if (CLOUD_TYPES.includes(st.d.type) && !st.d.clientId) {
          const s = S.snap.config.settings;
          st.d.clientId = st.d.type === "gdrive" ? s.googleClientId || "" : s.msClientId || "";
        }
        st.result = null;
        render();
      },
      "tg-pw"() {
        st.showPw = !st.showPw;
        render();
      },
      "tg-auth"(el) {
        st.d.auth = el.dataset.v;
        render();
      },
      "tg-preset"(el) {
        const p = S3_PRESETS.find((x) => x[0] === el.dataset.v);
        st.d.preset = p[0];
        st.d.endpoint = p[2];
        st.d.region = p[3];
        st.result = null;
        render();
        if (p[2].includes("<")) setTimeout(() => $("#tg-endpoint") && $("#tg-endpoint").focus(), 20);
      },
      async "tg-keyfile"() {
        const f = await api.pickFile({ title: "Pilih private key" });
        if (f) {
          st.d.privateKey = f;
          render();
        }
      },
      async "tg-test"() {
        st.testing = true;
        st.result = null;
        render();
        try {
          const at = address();
          st.result = await api.testTarget({ target: m.payload() });
          if (st.result.hostKey) {
            st.d.hostKey = st.result.hostKey;
            keyAddress = at;
          }
        } catch (e) {
          st.result = { ok: false, error: e.message };
        }
        st.testing = false;
        render();
        showResult();
      },
      "tg-trust"() {
        st.d.hostKey = "";
        return m.actions["tg-test"]();
      },
      async "tg-save"() {
        const d = st.d;
        if (CLOUD_TYPES.includes(d.type)) {
          if (!d.authId && !(existing && existing.has_refreshToken)) return toast("Hubungkan akun dulu.", "err");
        } else {
          const need = d.type === "s3" ? d.accessKey : d.host;
          if (!String(need || "").trim()) return toast(d.type === "s3" ? "Access key wajib diisi." : "Host/server wajib diisi.", "err");
        }
        st.saving = true;
        render();
        try {
          const saved = await api.saveTarget(m.payload());
          closeModal();
          toast("Lokasi simpan tersimpan");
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
// Halaman "Lokasi simpan"
