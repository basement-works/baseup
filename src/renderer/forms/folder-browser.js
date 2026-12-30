"use strict";
// Penjelajah folder tujuan (komputer ini, share, SFTP, S3, Google Drive, OneDrive).
/* global api, S, $, esc, I, render, refresh, toast, cfg, openModal, closeModal, topModal, confirmBox, head, emptyState, cell, fmtBytes, shortPath, pad, safeName */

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
    html += `<div class="callout warn br-callout">${I("alert", "s")}<div class="grow"><b>Partisi ditolak walau akun administrator?</b> Windows membatasi akun admin lokal lewat jaringan. Buat akun dan folder khusus lewat <b>Siapkan server</b>.</div><button class="btn xs pri" data-act="br-setup">Siapkan server…</button></div>`;
  }
  if (offline && offline.length) {
    html += `<div class="callout br-callout">${I("info", "s")}<div class="grow">Share <b>${offline.map(esc).join(", ")}</b> tidak bisa dibuka karena drive-nya terlepas di server.</div></div>`;
  }
  return html;
}

// files: true = memilih satu file backup, bukan folder.
function openBrowser({ targetId = null, path = "", onPick, title = "Pilih folder tujuan", files = false }) {
  const st = { targetId, path: "", entries: [], files: [], loading: false, error: null, newFolder: null, typed: "", space: null, req: 0 };
  const load = async (p) => {
    const req = ++st.req;
    st.loading = true;
    st.error = null;
    st.newFolder = null;
    render();
    try {
      const r = await api.browse({ targetId: st.targetId, path: p, files });
      if (req !== st.req) return;
      st.path = r.path;
      st.typed = r.path;
      st.entries = r.entries;
      st.files = r.files || [];
      st.space = r.space || null;
    } catch (e) {
      if (req !== st.req) return;
      st.error = e.message;
      st.entries = [];
      st.files = [];
      st.path = p;
      st.typed = p;
    }
    st.loading = false;
    render();
    const list = $(".br-list");
    if (list) list.scrollTop = 0;
  };
  const icon = (e) => (e.kind === "drive" ? "hdd" : e.kind === "share" ? "server" : e.kind === "bucket" ? "archive" : "folder");
  const fileRow = (f, i) => `<div class="br-row" data-act="br-file" data-i="${i}" data-key="${esc(f.path)}">
      <span class="br-ic file">${I(/\.sql(\.gz|\.zip)?$/i.test(f.name) ? "db" : "archive", "s")}</span>
      <span class="br-n"><b class="trunc">${esc(f.name)}</b><span class="br-meta muted num">${fmtDate(f.mtimeMs)}<span class="sep">·</span>${fmtBytes(f.size)}</span></span>
      ${I("right", "xs")}</div>`;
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
          : st.entries.length || st.files.length
            ? st.files.map(fileRow).join("") +
              st.entries
                .map(
                  (e, i) => `<div class="br-row ${e.status && e.status !== "ok" ? "dim" : ""}" data-act="br-open" data-i="${i}" data-key="${esc(e.path)}">
                    <span class="br-ic ${e.kind}">${I(icon(e), "s")}</span>
                    <span class="br-n"><b class="trunc">${esc(e.name)}</b>${e.kind === "dir" ? "" : `<span class="br-meta">${spaceBar(e)}</span>`}</span>
                    ${I("right", "xs")}</div>`,
                )
                .join("")
            : `<div class="br-empty"><span class="muted">${!st.path ? "Tidak ada lokasi yang bisa ditampilkan." : files ? "Tidak ada file backup di folder ini." : "Folder ini kosong. Pilih saja, atau buat folder baru."}</span></div>`;
      const newRow =
        st.newFolder !== null
          ? `<div class="br-row new" data-key="__new"><span class="br-ic">${I("folder", "s")}</span><input class="input sm" id="br-new" placeholder="Nama folder baru" value="${esc(st.newFolder)}" data-bind="newFolder" data-enter="br-create"/><button class="btn xs pri" data-act="br-create">Buat</button><button class="btn xs ghost" data-act="br-new-cancel">Batal</button></div>`
          : "";
      return `<div class="modal xl">
        <div class="m-h"><div class="grow"><h2>${esc(title)}</h2><p>${files ? "File .sql, .sql.gz, atau .zip" : ""}</p></div><button class="btn sm icon ghost" data-act="modal-close">${I("x", "s")}</button></div>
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
          ${files ? "" : `<button class="btn" data-act="br-new" ${st.path && !st.error ? "" : "disabled"}>${I("plus", "s")}Folder baru</button>`}
          <button class="btn ghost" data-act="modal-close">Batal</button>
          ${files ? "" : `<button class="btn pri" data-act="br-pick" ${canPick && !st.error ? "" : "disabled"}>Pilih folder ini</button>`}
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
      "br-file"(el) {
        const f = st.files[Number(el.dataset.i)];
        if (!f) return;
        closeModal();
        return onPick({ targetId: st.targetId, path: f.path, size: f.size });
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
