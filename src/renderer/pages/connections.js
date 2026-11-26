"use strict";
// Halaman Sumber database.
/* global api, S, $, esc, I, render, refresh, toast, go, cfg, settings, ACTIONS, CHANGE_FN */

// ====================================================================
// Koneksi
// ====================================================================
function pageConnections() {
  let html = head("Koneksi", "Database yang mau diamankan. Password disimpan terenkripsi, tidak pernah polos.", `<button class="btn pri" data-act="new-conn">${I("plus", "s")}Koneksi baru</button>`);
  const list = cfg().connections;
  if (!list.length) return html + `<div class="card">${emptyState("plug", "Belum ada koneksi", "Hubungkan MySQL, MariaDB, PostgreSQL, atau SQLite. Cuma butuh semenit.", `<button class="btn pri" data-act="new-conn">${I("plus", "s")}Tambah koneksi</button>`)}</div>`;
  const h = healthItems();
  html += `<div class="card"><div class="tbl">
    <div class="tr head conn-grid"><div class="pl">Nama</div><div>Tipe</div><div>Status</div><div class="c-use">Dipakai oleh</div><div class="r">Aksi</div></div>
    ${list
      .map((c) => {
        const used = cfg().jobs.filter((j) => j.connectionId === c.id);
        const watched = used.some((j) => j.enabled);
        const hs = h[`conn:${c.id}`];
        const status = !hs
          ? cell(`<span class="state"><span class="dot"></span>${watched ? "Belum diperiksa" : "Tidak dipantau"}</span>`, watched ? "menunggu pemeriksaan" : "tidak ada jadwal aktif")
          : hs.ok
            ? cell(`<span class="state"><span class="dot ok"></span>Terhubung</span>`, `diperiksa ${rel(hs.checkedAt)}`)
            : cell(`<span class="state" style="color:var(--red)"><span class="dot bad"></span>Error</span>`, esc(hs.error), "", hs.error);
        const where = c.type === "sqlite" ? shortPath(c.path) : `${c.user}@${c.host}:${c.port}`;
        const typeSub = c.type === "sqlite" ? "berbasis file" : c.ssl ? "SSL aktif" : "tanpa SSL";
        const names = used.map((j) => j.name);
        return `<div class="tr body conn-grid" data-act="edit-conn" data-id="${c.id}" data-key="${c.id}">
        <div class="name"><div class="ico-box">${I(c.type === "sqlite" ? "file" : "server", "s")}</div><div class="trunc"><div class="t trunc">${esc(c.name)}</div><div class="s trunc mono" title="${esc(where)}">${esc(where)}</div></div></div>
        ${cell(TYPE_LABEL[c.type], typeSub)}
        ${status}
        ${used.length ? cell(`${used.length} jadwal`, esc(names.join(", ")), "c-use", names.join("\n")) : cell(`<span class="muted">—</span>`, "belum dipakai", "c-use")}
        <div class="acts">
          <button class="btn xs" data-act="test-conn" data-id="${c.id}">${I("zap", "xs")}Tes</button>
          <button class="btn xs icon ghost" data-act="del-conn" data-id="${c.id}" title="Hapus">${I("trash", "s")}</button>
        </div></div>`;
      })
      .join("")}
  </div></div>`;
  return html;
}

Object.assign(ACTIONS, {
  "new-conn": () => openConnModal(null),
  "edit-conn": (el) => openConnModal(connById(el.dataset.id)),
  async "del-conn"(el) {
    const c = connById(el.dataset.id);
    if (!(await confirmBox({ title: "Hapus koneksi?", message: `Koneksi <b>${esc(c.name)}</b> akan dihapus.`, okText: "Hapus", danger: true }))) return;
    try {
      await api.deleteConnection(c.id);
      toast("Koneksi dihapus");
      refresh();
    } catch (e) {
      toast(e.message, "err");
    }
  },
  async "test-conn"(el) {
    const old = el.innerHTML;
    el.disabled = true;
    el.innerHTML = `<span class="spin" style="width:11px;height:11px"></span>Tes`;
    try {
      const r = await api.testConnection({ id: el.dataset.id });
      toast(`Terhubung · ${r.version} · ${r.ms} ms`);
    } catch (e) {
      toast(e.message, "err");
    }
    el.disabled = false;
    el.innerHTML = old;
  },
});
