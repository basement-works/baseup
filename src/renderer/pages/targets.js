"use strict";
// Halaman Lokasi simpan.
/* global api, S, $, esc, I, render, refresh, toast, cfg, openModal, closeModal, topModal, confirmBox, head, emptyState, cell, fmtBytes, shortPath, pad, safeName */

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
      ${cell(meta.label, builtIn ? "bawaan" : t.type === "smb" ? (t.user ? `akun ${esc(t.user)}` : "akun Windows saat ini") : CLOUD_TYPES.includes(t.type) ? (t.has_refreshToken ? "akun terhubung" : "perlu dihubungkan ulang") : t.type === "sftp" ? (t.has_privateKey ? "private key" : "password") : esc(t.bucket || t.region || "semua bucket"))}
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
    html += `<div class="callout info" style="margin-top:16px">${I("info", "s")}<div class="grow"><b>Simpan backup ke server atau cloud.</b> Tambahkan Network share (server Windows/NAS di kantor), server SFTP (Linux/VPS), S3-compatible storage (AWS, R2, MinIO, Wasabi, B2), Google Drive, atau OneDrive.</div><button class="btn xs" data-act="new-target">${I("plus", "xs")}Lokasi baru</button></div>`;
  }
  return html;
}

Object.assign(ACTIONS, {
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
    if (!(await confirmBox({ title: "Hapus lokasi simpan?", message: `Lokasi <b>${esc(t.name)}</b> dihapus dari Baseup. File backup di server/cloud tidak ikut terhapus.`, okText: "Hapus", danger: true }))) return;
    try {
      await api.deleteTarget(t.id);
      toast("Lokasi dihapus");
      refresh();
    } catch (e) {
      toast(e.message, "err");
    }
  },
});
