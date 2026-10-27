"use strict";
/* global api, S, $, esc, I, render, refresh, toast, cfg, openModal, closeModal, topModal, confirmBox, head, emptyState, cell, fmtBytes, shortPath, pad, safeName */
// Lokasi simpan: komputer ini, network share (SMB), SFTP, dan S3/cloud.
// Berisi: penjelajah folder tujuan, modal lokasi baru, halaman "Lokasi simpan",
// dan field "Disimpan ke" yang dipakai wizard backup.

const TARGET_TYPES = {
  local: { label: "Komputer ini", icon: "hdd", desc: "Drive lokal, USB, drive jaringan" },
  smb: { label: "Network share", icon: "server", desc: "Server Windows / NAS (SMB)" },
  sftp: { label: "SFTP / SSH", icon: "terminal", desc: "Server Linux, OpenSSH, VPS" },
  s3: { label: "S3 / Cloud", icon: "cloud", desc: "AWS, R2, MinIO, Wasabi, B2" },
};
const S3_PRESETS = [
  ["aws", "AWS S3", "", "ap-southeast-1"],
  ["r2", "Cloudflare R2", "https://<ACCOUNT_ID>.r2.cloudflarestorage.com", "auto"],
  ["minio", "MinIO", "http://192.168.1.10:9000", "us-east-1"],
  ["wasabi", "Wasabi", "https://s3.ap-southeast-1.wasabisys.com", "ap-southeast-1"],
  ["b2", "Backblaze B2", "https://s3.us-west-004.backblazeb2.com", "us-west-004"],
  ["do", "DO Spaces", "https://sgp1.digitaloceanspaces.com", "sgp1"],
];

const targetById = (id) => (cfg().targets || []).find((t) => t.id === id);
const targetType = (id) => (id ? (targetById(id) || {}).type || "missing" : "local");
const targetName = (id) => (id ? (targetById(id) || { name: "lokasi terhapus" }).name : "Komputer ini");
const isRemote = (id) => ["sftp", "s3"].includes(targetType(id));
const targetSep = (id) => (isRemote(id) ? "/" : S.snap.platform === "win32" ? "\\" : "/");
const targetSub = (t) => (t.type === "smb" ? `\\\\${String(t.host || "").replace(/^\\+/, "")}` : t.type === "sftp" ? `${t.user || ""}@${t.host}:${t.port || 22}` : t.endpoint || `AWS · ${t.region || "us-east-1"}`);
function destJoin(id, ...parts) {
  const sep = targetSep(id);
  return parts
    .filter(Boolean)
    .map((p, i) => (i ? String(p).replace(/^[\\/]+/, "") : String(p)).replace(/[\\/]+$/, ""))
    .join(sep);
}
// "Server Linux: /backups/db" atau path saja untuk komputer ini
const destLabel = (job) => (job.targetId ? `${targetName(job.targetId)}: ${job.destination}` : job.destination);

// ====================================================================
// Field "Disimpan ke" di wizard
// ====================================================================
function destField(job, { example = "", mirror = false } = {}) {
  const type = targetType(job.targetId);
  const meta = TARGET_TYPES[type] || { label: "Lokasi terhapus", icon: "alert" };
  const bad = mirror && isRemote(job.targetId);
  return `<div class="field"><label>Disimpan ke</label>
    <div class="dest ${bad ? "bad" : ""}">
      <button class="dest-loc" data-act="dest-browse" title="Ganti lokasi">${I(meta.icon, "s")}<span class="trunc"><b>${esc(targetName(job.targetId))}</b><span class="muted">${esc(meta.label === targetName(job.targetId) ? meta.desc : meta.label)}</span></span>${I("down", "xs")}</button>
      <input class="input mono" id="wz-dest" data-bind="job.destination" value="${esc(job.destination)}" placeholder="${isRemote(job.targetId) ? "/backups atau bucket/folder" : "D:\\Backup"}"/>
      <button class="btn pri" data-act="dest-browse">${I("folder", "s")}Jelajahi…</button>
    </div>
    ${example ? `<div class="hint">Hasil: <span class="mono sel">${esc(example)}</span></div>` : ""}
    ${bad ? `<div class="hint err">Mode mirror hanya bisa ke komputer ini atau Network share. Pilih Arsip ZIP untuk SFTP/S3.</div>` : ""}
  </div>`;
}

const destActions = (st) => ({
  "dest-browse"() {
    openBrowser({
      targetId: st.job.targetId || null,
      path: st.job.destination,
      onPick: ({ targetId, path }) => {
        st.job.targetId = targetId;
        st.job.destination = path;
        render();
      },
    });
  },
});

// ====================================================================
// Penjelajah folder
// ====================================================================
function crumbsFor(targetId, p) {
  const type = targetType(targetId);
  const out = [{ label: targetName(targetId), path: "" }];
  if (!p) return out;
  if (type === "s3") {
    let acc = "";
    for (const seg of p.split("/").filter(Boolean)) {
      acc = acc ? `${acc}/${seg}` : seg;
      out.push({ label: seg, path: acc });
    }
  } else if (type === "sftp") {
    let acc = "";
    out.push({ label: "/", path: "/" });
    for (const seg of p.split("/").filter(Boolean)) {
      acc = `${acc}/${seg}`;
      out.push({ label: seg, path: acc });
    }
  } else {
    const unc = /^\\\\([^\\]+)\\([^\\]+)(.*)$/.exec(p);
    let acc;
    let rest;
    if (unc) {
      acc = `\\\\${unc[1]}\\${unc[2]}`;
      out.push({ label: /^[A-Za-z]\$$/.test(unc[2]) ? `${unc[2][0].toUpperCase()}:` : unc[2], path: acc });
      rest = unc[3];
    } else {
      const m = /^([A-Za-z]:)(.*)$/.exec(p);
      acc = m ? `${m[1]}\\` : p;
      out.push({ label: m ? m[1] : p, path: acc });
      rest = m ? m[2] : "";
    }
    for (const seg of String(rest).split(/[\\/]+/).filter(Boolean)) {
      acc = acc.replace(/\\$/, "") + "\\" + seg;
      out.push({ label: seg, path: acc });
    }
  }
  return out;
}

function spaceBar(e) {
  if (e.status && e.status !== "ok") {
    const txt = {
      denied: e.admin ? "Akses ditolak — Windows membatasi admin lokal lewat jaringan" : "Akses ditolak untuk akun ini",
      offline: "Drive di server tidak siap (terlepas / tidak terpasang)",
      timeout: "Server tidak merespons",
    }[e.status];
    return `<span class="br-st ${e.status === "denied" ? "bad" : "warn"}">${I(e.status === "denied" ? "shield" : "alert", "xs")}${esc(txt || e.reason || "Tidak bisa diakses")}</span>`;
  }
  if (!e.total) return e.denied ? `<span class="muted">tidak bisa dibaca dengan akun ini</span>` : `<span class="muted">${esc(e.label || "")}</span>`;
  const used = 1 - e.free / e.total;
  return `<span class="space"><i style="width:${Math.round(used * 100)}%" class="${used > 0.9 ? "hi" : ""}"></i></span><span class="muted num">${fmtBytes(e.free)} bebas dari ${fmtBytes(e.total)}</span>`;
}

// Info akun + penjelasan saat partisi server ditolak (khusus Network share).
function smbNotice(st) {
  const t = targetById(st.targetId);
  if (!t || t.type !== "smb" || st.loading) return "";
  const who = t.user ? `${t.domain ? t.domain + "\\" : ""}${t.user}` : "akun Windows saat ini";
  const atRoot = !st.path && !st.error;
  const deniedAdmin = atRoot && st.entries.some((e) => e.admin && e.status === "denied");
  const offline = atRoot && st.entries.filter((e) => e.status === "offline").map((e) => e.name);
  let html = `<div class="br-who">${I("shield", "xs")}Login ke <b>\\\\${esc(String(t.host).replace(/^\\+/, ""))}</b> sebagai <b>${esc(who)}</b><button class="btn xs ghost" data-act="br-edit">Ganti akun</button><button class="btn xs ghost" data-act="br-setup">${I("wrench", "xs")}Siapkan server…</button></div>`;
  if (deniedAdmin) {
    html += `<div class="callout warn br-callout">${I("alert", "s")}<div class="grow"><b>Partisi ditolak walau akun administrator?</b> Ini pembatasan bawaan Windows: akun administrator <i>lokal</i> yang login lewat jaringan kehilangan hak admin, sehingga partisi (C$, E$, …) ditolak. Solusi yang disarankan: <b>Siapkan server</b> untuk membuat akun & folder share khusus BaseUp di partisi yang Anda pilih.</div><button class="btn xs pri" data-act="br-setup">Siapkan server…</button></div>`;
  }
  if (offline && offline.length) {
    html += `<div class="callout br-callout">${I("info", "s")}<div class="grow">Share <b>${offline.map(esc).join(", ")}</b> tidak bisa dibuka karena drive-nya sedang tidak terpasang atau terlepas di server, bukan karena izin akun.</div></div>`;
  }
  return html;
}

function openBrowser({ targetId = null, path = "", onPick, title = "Pilih folder tujuan" }) {
  const st = { targetId, path: "", entries: [], loading: false, error: null, newFolder: null, typed: "", space: null, req: 0 };
  const load = async (p) => {
    const req = ++st.req;
    st.loading = true;
    st.error = null;
    st.newFolder = null;
    render();
    try {
      const r = await api.browse({ targetId: st.targetId, path: p });
      if (req !== st.req) return;
      st.path = r.path;
      st.typed = r.path;
      st.entries = r.entries;
      st.space = r.space || null;
    } catch (e) {
      if (req !== st.req) return;
      st.error = e.message;
      st.entries = [];
      st.path = p;
      st.typed = p;
    }
    st.loading = false;
    render();
    const list = $(".br-list");
    if (list) list.scrollTop = 0;
  };
  const icon = (e) => (e.kind === "drive" ? "hdd" : e.kind === "share" ? "server" : e.kind === "bucket" ? "archive" : "folder");
  const m = {
    state: st,
    render() {
      const locs = [{ id: null, type: "local", name: "Komputer ini", sub: S.snap.hostname || "lokal" }, ...(cfg().targets || []).map((t) => ({ id: t.id, type: t.type, name: t.name, sub: targetSub(t) }))];
      const crumbs = crumbsFor(st.targetId, st.path);
      const canPick = !!st.path;
      const rows = st.loading
        ? `<div class="br-empty"><span class="spin"></span><span class="muted">Memuat…</span></div>`
        : st.error
          ? `<div class="br-empty err">${I("alert")}<div><b>Tidak bisa membuka lokasi ini</b><div>${esc(st.error)}</div><div class="ig" style="justify-content:center;margin-top:10px"><button class="btn sm" data-act="br-reload">${I("refresh", "xs")}Coba lagi</button>${st.targetId ? `<button class="btn sm" data-act="br-edit">${I("edit", "xs")}Ubah kredensial</button>` : ""}</div></div></div>`
          : st.entries.length
            ? st.entries
                .map(
                  (e, i) => `<div class="br-row ${e.status && e.status !== "ok" ? "dim" : ""}" data-act="br-open" data-i="${i}" data-key="${esc(e.path)}">
                    <span class="br-ic ${e.kind}">${I(icon(e), "s")}</span>
                    <span class="br-n"><b class="trunc">${esc(e.name)}</b>${e.kind === "dir" ? "" : `<span class="br-meta">${spaceBar(e)}</span>`}</span>
                    ${I("right", "xs")}</div>`,
                )
                .join("")
            : `<div class="br-empty"><span class="muted">${st.path ? "Folder ini kosong. Anda bisa memilihnya atau membuat folder baru." : "Tidak ada lokasi yang bisa ditampilkan."}</span></div>`;
      const newRow =
        st.newFolder !== null
          ? `<div class="br-row new" data-key="__new"><span class="br-ic">${I("folder", "s")}</span><input class="input sm" id="br-new" placeholder="Nama folder baru" value="${esc(st.newFolder)}" data-bind="newFolder" data-enter="br-create"/><button class="btn xs pri" data-act="br-create">Buat</button><button class="btn xs ghost" data-act="br-new-cancel">Batal</button></div>`
          : "";
      return `<div class="modal xl">
        <div class="m-h"><div class="grow"><h2>${esc(title)}</h2><p>Jelajahi komputer ini, server di jaringan, atau cloud storage.</p></div><button class="btn sm icon ghost" data-act="modal-close">${I("x", "s")}</button></div>
        <div class="br">
          <aside class="br-side">
            <div class="br-sec">Lokasi</div>
            ${locs
              .map(
                (l) => `<button class="br-loc ${l.id === st.targetId ? "on" : ""}" data-act="br-loc" data-id="${l.id || ""}" data-key="loc-${l.id || "local"}">
                ${I((TARGET_TYPES[l.type] || {}).icon || "hdd", "s")}<span class="trunc"><b class="trunc">${esc(l.name)}</b><small class="trunc">${esc(l.sub)}</small></span></button>`,
              )
              .join("")}
            <button class="br-add" data-act="br-add">${I("plus", "s")}Tambah server / cloud</button>
          </aside>
          <section class="br-main">
            <div class="br-bar">
              <button class="btn xs icon ghost" data-act="br-up" title="Naik satu folder" ${st.path ? "" : "disabled"}>${I("left", "s")}</button>
              <div class="crumbs">${crumbs.map((c, i) => `<button data-act="br-crumb" data-p="${esc(c.path)}" class="${i === crumbs.length - 1 ? "on" : ""}">${esc(c.label)}</button>`).join(`<span class="sl">/</span>`)}</div>
              <button class="btn xs icon ghost" data-act="br-reload" title="Muat ulang">${I("refresh", "s")}</button>
            </div>
            ${smbNotice(st)}
            <div class="br-list">${newRow}${rows}</div>
            ${st.space ? `<div class="br-foot muted num">${fmtBytes(st.space.free)} bebas di lokasi ini</div>` : ""}
          </section>
        </div>
        <div class="m-f">
          <div class="iw" style="flex:1"><span class="pfx">${I("folder", "s")}</span><input class="input mono" id="br-path" value="${esc(st.typed)}" placeholder="Ketik path lalu Enter" data-bind="typed" data-enter="br-go"/></div>
          <button class="btn" data-act="br-new" ${st.path && !st.error ? "" : "disabled"}>${I("plus", "s")}Folder baru</button>
          <button class="btn ghost" data-act="modal-close">Batal</button>
          <button class="btn pri" data-act="br-pick" ${canPick && !st.error ? "" : "disabled"}>Pilih folder ini</button>
        </div></div>`;
    },
    actions: {
      "br-loc"(el) {
        st.targetId = el.dataset.id || null;
        load("");
      },
      "br-open"(el) {
        const e = st.entries[Number(el.dataset.i)];
        if (e) load(e.path);
      },
      "br-crumb": (el) => load(el.dataset.p),
      "br-up"() {
        const c = crumbsFor(st.targetId, st.path);
        load(c.length > 1 ? c[c.length - 2].path : "");
      },
      "br-reload": () => load(st.path),
      "br-go": () => load(st.typed.trim()),
      "br-new"() {
        st.newFolder = "";
        render();
        setTimeout(() => $("#br-new") && $("#br-new").focus(), 20);
      },
      "br-new-cancel"() {
        st.newFolder = null;
        render();
      },
      async "br-create"() {
        const name = String(st.newFolder || "").trim();
        if (!name) return;
        if (/[<>:"/\\|?*]/.test(name)) return toast('Nama folder tidak boleh berisi < > : " / \\ | ? *', "err");
        try {
          const p = await api.makeFolder({ targetId: st.targetId, path: st.path, name });
          toast("Folder dibuat");
          load(p);
        } catch (e) {
          toast(e.message, "err");
        }
      },
      "br-pick"() {
        closeModal();
        onPick({ targetId: st.targetId, path: st.path });
      },
      "br-add"() {
        openTargetModal(null, (saved) => {
          st.targetId = saved.id;
          load("");
        });
      },
      "br-setup"() {
        openServerSetup(targetById(st.targetId), ({ share }) => load(share));
      },
      "br-edit"() {
        openTargetModal(targetById(st.targetId), () => load(st.path));
      },
    },
  };
  openModal(m);
  if (targetId && !targetById(targetId)) st.targetId = null;
  load(path && targetType(st.targetId) !== "missing" ? path : "");
}

// ====================================================================
// Modal lokasi baru / ubah
// ====================================================================
function openTargetModal(existing, onSaved) {
  const isNew = !existing;
  const st = {
    d: existing ? { ...existing } : { type: "smb", name: "", host: "", user: "", domain: "", password: "", port: 22, auth: "password", endpoint: "", region: "", accessKey: "", secretKey: "", bucket: "", preset: "aws" },
    testing: false,
    result: null,
    saving: false,
    showPw: false,
  };
  if (existing) st.d.auth = existing.has_privateKey ? "key" : "password";
  const secretPh = (f) => (!isNew && existing["has_" + f] ? "•••••• (tidak diubah)" : "");
  const m = {
    state: st,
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
            <div class="hint">Nama komputer atau IP server Windows/NAS. Partisi (C:, D:) terlihat bila memakai akun administrator server.</div></div>
          <div class="row"><div class="field"><label>Username</label><input class="input mono" id="tg-user" data-bind="d.user" value="${esc(d.user || "")}" placeholder="administrator"/></div>
            <div class="field"><label>Domain <span class="muted">(opsional)</span></label><input class="input mono" data-bind="d.domain" value="${esc(d.domain || "")}" placeholder="KANTOR"/></div></div>
          ${pw("password", "Password")}
          <div class="callout info">${I("info", "s")}<div class="grow">Wajib diisi bila backup dijalankan oleh <b>Service Windows</b>. Kosongkan username untuk memakai akun Windows yang sedang login.</div></div>
          <div class="callout">${I("wrench", "s")}<div class="grow"><b>Belum punya akun khusus di server, atau partisi ditolak?</b> Buat akun & folder share khusus BaseUp dengan satu skrip yang dijalankan di server.</div><button class="btn xs" data-act="tg-setup" ${isNew ? "disabled title='Simpan lokasi dulu'" : ""}>Siapkan server…</button></div>`;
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
      } else {
        fields = `
          <div class="field"><label>Provider</label><div class="presets">${S3_PRESETS.map(([k, l]) => `<button class="preset ${d.preset === k ? "on" : ""}" data-act="tg-preset" data-v="${k}">${l}</button>`).join("")}</div></div>
          <div class="row r3"><div class="field"><label>Endpoint ${d.preset === "aws" ? '<span class="muted">(kosong = AWS)</span>' : ""}</label><input class="input mono" id="tg-endpoint" data-bind="d.endpoint" value="${esc(d.endpoint || "")}" placeholder="https://..."/></div>
            <div class="field"><label>Region</label><input class="input mono" data-bind="d.region" value="${esc(d.region || "")}" placeholder="auto"/></div></div>
          <div class="row"><div class="field"><label>Access key ID</label><input class="input mono" data-bind="d.accessKey" value="${esc(d.accessKey || "")}"/></div>${pw("secretKey", "Secret access key")}</div>
          <div class="field"><label>Bucket <span class="muted">(opsional)</span></label><input class="input mono" data-bind="d.bucket" value="${esc(d.bucket || "")}" placeholder="isi bila key hanya punya akses ke satu bucket"/></div>`;
      }
      return `<div class="modal md">
        <div class="m-h"><div class="grow"><h2>${isNew ? "Lokasi simpan baru" : "Ubah lokasi simpan"}</h2><p>Server atau cloud tempat menyimpan hasil backup.</p></div><button class="btn sm icon ghost" data-act="modal-close">${I("x", "s")}</button></div>
        <div class="m-b">
          <div class="typecards">${["smb", "sftp", "s3"].map((k) => `<button class="typecard ${d.type === k ? "on" : ""}" data-act="tg-type" data-v="${k}" ${isNew ? "" : "disabled"}>${I(TARGET_TYPES[k].icon, "s")}<div><b>${TARGET_TYPES[k].label}</b><br/><small>${TARGET_TYPES[k].desc}</small></div></button>`).join("")}</div>
          <div class="field"><label>Nama lokasi</label><input class="input" id="tg-name" data-bind="d.name" value="${esc(d.name || "")}" placeholder="mis. Server Kantor, NAS Gudang, Cloud R2"/></div>
          ${fields}
          ${st.testing ? `<div class="result"><span class="spin"></span><div>Menghubungkan…</div></div>` : ""}
          ${r ? `<div class="result ${r.ok ? "ok" : "bad"}">${I(r.ok ? "ok" : "alert", "s")}<div>${r.ok ? `<b>Terhubung</b><div class="muted">${esc(r.info)} · ${r.ms} ms</div>` : `<b>Gagal terhubung</b><div>${esc(r.error)}</div>`}</div></div>` : ""}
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
      "tg-type"(el) {
        st.d.type = el.dataset.v;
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
          st.result = { ok: true, ...(await api.testTarget({ target: m.payload() })) };
        } catch (e) {
          st.result = { ok: false, error: e.message };
        }
        st.testing = false;
        render();
      },
      async "tg-save"() {
        const d = st.d;
        const need = d.type === "s3" ? d.accessKey : d.host;
        if (!String(need || "").trim()) return toast(d.type === "s3" ? "Access key wajib diisi." : "Host/server wajib diisi.", "err");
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
// ====================================================================
function pageTargets() {
  let html = head("Lokasi simpan", "Tempat hasil backup disimpan: komputer ini, server di jaringan, server SFTP, atau cloud storage.", `<button class="btn pri" data-act="new-target">${I("plus", "s")}Lokasi baru</button>`);
  const list = cfg().targets || [];
  const used = (id) => cfg().jobs.filter((j) => (j.targetId || null) === id);
  const row = (t, builtIn) => {
    const meta = TARGET_TYPES[t.type];
    const u = used(builtIn ? null : t.id);
    return `<div class="tr body tgt-grid" ${builtIn ? `data-act="browse-target" data-id=""` : `data-act="edit-target" data-id="${t.id}"`} data-key="${t.id || "local"}">
      <div class="name"><div class="ico-box">${I(meta.icon, "s")}</div><div class="trunc"><div class="t trunc">${esc(t.name)}</div><div class="s trunc mono">${esc(builtIn ? S.snap.hostname || "komputer lokal" : targetSub(t))}</div></div></div>
      ${cell(meta.label, builtIn ? "bawaan" : t.type === "smb" ? (t.user ? `akun ${esc(t.user)}` : "akun Windows saat ini") : t.type === "sftp" ? (t.has_privateKey ? "private key" : "password") : esc(t.bucket || t.region || "semua bucket"))}
      ${u.length ? cell(`${u.length} jadwal`, esc(u.map((j) => j.name).join(", ")), "", u.map((j) => j.name).join("\n")) : cell(`<span class="muted">—</span>`, "belum dipakai")}
      <div class="acts">
        ${builtIn ? "" : `<button class="btn xs" data-act="test-target" data-id="${t.id}">${I("zap", "xs")}Tes</button>`}
        <button class="btn xs" data-act="browse-target" data-id="${t.id || ""}">${I("folder", "xs")}Jelajahi</button>
        ${builtIn ? "" : `<button class="btn xs icon ghost" data-act="del-target" data-id="${t.id}" title="Hapus">${I("trash", "s")}</button>`}
      </div></div>`;
  };
  html += `<div class="card"><div class="tbl">
    <div class="tr head tgt-grid"><div class="pl">Nama</div><div>Tipe</div><div>Dipakai oleh</div><div class="r">Aksi</div></div>
    ${row({ type: "local", name: "Komputer ini" }, true)}
    ${list.map((t) => row(t, false)).join("")}
  </div></div>`;
  if (!list.length) {
    html += `<div class="callout info" style="margin-top:16px">${I("info", "s")}<div class="grow"><b>Simpan backup ke server atau cloud.</b> Tambahkan Network share (server Windows/NAS di kantor), server SFTP (Linux/VPS), atau S3-compatible storage (AWS, Cloudflare R2, MinIO, Wasabi, Backblaze B2).</div><button class="btn xs" data-act="new-target">${I("plus", "xs")}Lokasi baru</button></div>`;
  }
  return html;
}

const TARGET_ACTIONS = {
  "new-target": () => openTargetModal(null),
  "edit-target": (el) => openTargetModal(targetById(el.dataset.id)),
  "browse-target"(el) {
    openBrowser({
      targetId: el.dataset.id || null,
      title: "Jelajahi lokasi",
      onPick: ({ path }) => toast(`Folder dipilih: ${path}`, "info"),
    });
  },
  async "test-target"(el) {
    const old = el.innerHTML;
    el.disabled = true;
    el.innerHTML = `<span class="spin" style="width:11px;height:11px"></span>Tes`;
    try {
      const r = await api.testTarget({ targetId: el.dataset.id });
      toast(`Terhubung · ${r.info} · ${r.ms} ms`);
    } catch (e) {
      toast(e.message, "err");
    }
    el.disabled = false;
    el.innerHTML = old;
  },
  async "del-target"(el) {
    const t = targetById(el.dataset.id);
    if (!(await confirmBox({ title: "Hapus lokasi simpan?", message: `Lokasi <b>${esc(t.name)}</b> dihapus dari BaseUp. File backup di server/cloud tidak ikut terhapus.`, okText: "Hapus", danger: true }))) return;
    try {
      await api.deleteTarget(t.id);
      toast("Lokasi dihapus");
      refresh();
    } catch (e) {
      toast(e.message, "err");
    }
  },
};

// ====================================================================
// "Siapkan server": skrip PowerShell untuk dijalankan sekali di server
// (sebagai Administrator) yang membuat akun khusus BaseUp + folder share
// dengan izin tulis. Membuat user di server tidak bisa dilakukan dari jauh
// lewat SMB, jadi skrip ini dijalankan langsung di server.
// ====================================================================
function genPassword(len = 18) {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!#%*-_=+?"];
  const all = sets.join("");
  const rnd = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  const chars = sets.map((s) => s[rnd(s.length)]);
  while (chars.length < len) chars.push(all[rnd(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

const psq = (s) => `'${String(s).replace(/'/g, "''")}'`;

function serverScript(o, host) {
  return [
    "# ============================================================",
    "#  BaseUp by basement. - Siapkan server untuk menerima backup",
    `#  Jalankan di SERVER ${host} lewat PowerShell "Run as administrator".`,
    "# ============================================================",
    "$ErrorActionPreference = 'Stop'",
    `$User   = ${psq(o.user)}`,
    `$Pass   = ${psq(o.password)}`,
    `$Folder = ${psq(o.folder)}`,
    `$Share  = ${psq(o.share)}`,
    "",
    "# 1. Akun lokal khusus BaseUp (password tidak kedaluwarsa)",
    "if (Get-Command New-LocalUser -ErrorAction SilentlyContinue) {",
    "  $sec = ConvertTo-SecureString $Pass -AsPlainText -Force",
    "  if (Get-LocalUser -Name $User -ErrorAction SilentlyContinue) { Set-LocalUser -Name $User -Password $sec -PasswordNeverExpires $true }",
    "  else { New-LocalUser -Name $User -Password $sec -PasswordNeverExpires -AccountNeverExpires -Description 'Akun BaseUp untuk menyimpan backup' | Out-Null }",
    "} else {",
    "  net user $User $Pass /add /expires:never 2>$null; if ($LASTEXITCODE -ne 0) { net user $User $Pass | Out-Null }",
    "  wmic useraccount where \"name='$User'\" set PasswordExpires=false | Out-Null",
    "}",
    "",
    "# 2. Folder tujuan + izin ubah (modify) untuk akun tersebut",
    "New-Item -ItemType Directory -Force -Path $Folder | Out-Null",
    'icacls $Folder /grant "${User}:(OI)(CI)M" | Out-Null',
    "",
    "# 3. Share jaringan: hanya akun ini yang diberi akses penuh",
    "if (Get-SmbShare -Name $Share -ErrorAction SilentlyContinue) { Grant-SmbShareAccess -Name $Share -AccountName $User -AccessRight Full -Force | Out-Null }",
    "else { New-SmbShare -Name $Share -Path $Folder -FullAccess $User -Description 'Tujuan backup BaseUp' | Out-Null }",
    ...(o.admin
      ? ["", "# 4. Tambahkan ke grup Administrators (opsional)", "try { Add-LocalGroupMember -SID 'S-1-5-32-544' -Member $User -ErrorAction Stop } catch { if ($_.Exception.Message -notmatch 'already|sudah') { throw } }"]
      : []),
    ...(o.tokenPolicy
      ? [
          "",
          "# 5. Izinkan akun administrator lokal membuka partisi (C$, D$, ...) lewat jaringan (opsional)",
          "New-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System' -Name 'LocalAccountTokenFilterPolicy' -Value 1 -PropertyType DWord -Force | Out-Null",
        ]
      : []),
    "",
    "Write-Host ''",
    "Write-Host 'Selesai! Server siap menerima backup BaseUp.' -ForegroundColor Green",
    `Write-Host "  Folder share : \\\\${host}\\$Share"`,
    'Write-Host "  Username     : $User"',
    "",
  ].join("\r\n");
}

function openServerSetup(target, onDone) {
  const host = String((target && target.host) || "").replace(/^\\+/, "");
  const st = { o: { user: "baseup", password: genPassword(), folder: "D:\\BaseUp Backup", share: "BaseUpBackup", admin: false, tokenPolicy: false }, applying: false };
  const m = {
    state: st,
    render() {
      const o = st.o;
      const script = serverScript(o, host || "SERVER");
      return `<div class="modal lg">
        <div class="m-h"><div class="grow"><h2>Siapkan server ${esc(host)}</h2><p>Buat akun & folder share khusus BaseUp di server. Ini cara paling aman dan andal, tanpa perlu membuka partisi admin.</p></div><button class="btn sm icon ghost" data-act="modal-close">${I("x", "s")}</button></div>
        <div class="m-b">
          <div class="setup-step"><span class="n">1</span><div class="grow">
            <div class="lbl">Atur akun & folder</div>
            <div class="row" style="margin-top:8px"><div class="field"><label>Username baru</label><input class="input mono" data-bind="o.user" value="${esc(o.user)}"/></div>
              <div class="field"><label>Password</label><div class="ig"><input class="input mono" data-bind="o.password" value="${esc(o.password)}"/><button class="btn icon" data-act="ss-gen" title="Buat password acak">${I("refresh", "s")}</button></div></div></div>
            <div class="row"><div class="field"><label>Folder di server (partisi tujuan)</label><input class="input mono" data-bind="o.folder" value="${esc(o.folder)}" placeholder="D:\\BaseUp Backup"/><div class="hint">Mis. <span class="mono">E:\\Backup</span> untuk menyimpan di partisi E.</div></div>
              <div class="field"><label>Nama share</label><input class="input mono" data-bind="o.share" value="${esc(o.share)}"/><div class="hint">Diakses sebagai <span class="mono">\\\\${esc(host)}\\${esc(o.share)}</span></div></div></div>
            <div class="opt"><div class="grow"><div class="t">Jadikan administrator</div><div class="s">Tidak diperlukan untuk backup. Aktifkan hanya bila akun ini juga dipakai untuk hal lain.</div></div><label class="sw"><input type="checkbox" data-bind="o.admin" ${o.admin ? "checked" : ""}/><span></span></label></div>
            <div class="opt"><div class="grow"><div class="t">Izinkan admin lokal membuka partisi (C$, D$, …)</div><div class="s">Menonaktifkan pembatasan UAC jarak jauh (LocalAccountTokenFilterPolicy). Mengurangi keamanan server, jadi pakai hanya bila benar-benar perlu.</div></div><label class="sw"><input type="checkbox" data-bind="o.tokenPolicy" ${o.tokenPolicy ? "checked" : ""}/><span></span></label></div>
          </div></div>
          <div class="setup-step"><span class="n">2</span><div class="grow">
            <div class="lbl">Jalankan skrip ini di server</div>
            <div class="hint" style="margin:2px 0 8px">Di server: Start → ketik <b>PowerShell</b> → klik kanan → <b>Run as administrator</b> → tempel skrip → Enter.</div>
            <pre class="script mono sel">${esc(script)}</pre>
            <div class="ig" style="margin-top:8px"><button class="btn sm" data-act="ss-copy">${I("copy", "xs")}Salin skrip</button><button class="btn sm" data-act="ss-save">${I("file", "xs")}Simpan sebagai .ps1</button></div>
          </div></div>
          <div class="setup-step"><span class="n">3</span><div class="grow">
            <div class="lbl">Gunakan akun ini di BaseUp</div>
            <div class="hint">Setelah skrip selesai, klik tombol di bawah: lokasi <b>${esc((target && target.name) || host)}</b> akan login dengan akun <span class="mono">${esc(o.user)}</span> dan langsung membuka folder share.</div>
          </div></div>
        </div>
        <div class="m-f"><span class="grow"></span>
          <button class="btn ghost" data-act="modal-close">Tutup</button>
          <button class="btn pri" data-act="ss-apply" ${st.applying || !target || !target.id ? "disabled" : ""}>${st.applying ? `<span class="spin"></span>` : I("check", "s")}Skrip sudah dijalankan, gunakan akun ini</button>
        </div></div>`;
    },
    actions: {
      "ss-gen"() {
        st.o.password = genPassword();
        render();
      },
      async "ss-copy"() {
        await api.copyText(serverScript(st.o, host || "SERVER"));
        toast("Skrip disalin. Tempel di PowerShell server.");
      },
      async "ss-save"() {
        const p = await api.saveTextFile({ defaultName: `baseup-siapkan-${host || "server"}.ps1`, content: "\ufeff" + serverScript(st.o, host || "SERVER"), title: "Simpan skrip" });
        if (p) toast(`Disimpan: ${p}`);
      },
      async "ss-apply"() {
        st.applying = true;
        render();
        try {
          await api.saveTarget({ ...target, user: st.o.user, domain: "", password: st.o.password });
          await refresh();
          const share = `\\\\${host}\\${st.o.share}`;
          const r = await api.testTarget({ targetId: target.id }).catch((e) => ({ error: e.message }));
          closeModal();
          if (r.error) toast(`Akun disimpan, tapi tes gagal: ${r.error}`, "err");
          else toast(`Terhubung sebagai ${st.o.user}`);
          if (onDone) onDone({ share });
        } catch (e) {
          st.applying = false;
          render();
          toast(e.message, "err");
        }
      },
    },
  };
  openModal(m);
}
