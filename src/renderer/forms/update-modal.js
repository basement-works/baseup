"use strict";
// Dialog update Baseup: catatan rilis, unduh (dengan progres & verifikasi SHA-512),
// lalu pasang & mulai ulang. Isinya mengikuti S.update yang diperbarui proses utama
// lewat event "update-status", jadi dialog cukup dirender ulang.
/* global api, S, esc, I, render, toast, openModal, closeModal, closeBtn, fmtBytes, fmtDate */

// Catatan rilis (teks / markdown sederhana) -> daftar poin.
function releaseNotesHtml(text) {
  const lines = String(text || "")
    .replace(/<[^>]+>/g, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return `<p class="muted">Catatan rilis tidak tersedia.</p>`;
  return lines
    .map((l) => {
      const h = /^#{1,6}\s+(.*)$/.exec(l);
      if (h) return `<div class="upd-h">${esc(h[1])}</div>`;
      const li = /^[-*•]\s+(.*)$/.exec(l);
      return li ? `<div class="upd-li">${esc(li[1])}</div>` : `<p>${esc(l)}</p>`;
    })
    .join("");
}

function openUpdateModal() {
  const m = {
    state: {},
    render() {
      const u = S.update || {};
      const info = u.info || {};
      const busy = u.phase === "installing";
      const p = u.progress || {};
      const frac = p.total ? Math.min(1, p.got / p.total) : null;
      const meta = [`dari v${esc(u.current)}`, info.releaseDate ? `rilis ${fmtDate(info.releaseDate)}` : "", info.size ? fmtBytes(info.size) : ""].filter(Boolean).join('<span class="sep">·</span>');

      let body = "";
      if (u.phase === "downloading") {
        body = `<div class="rs-prog"><div class="rs-pl"><span class="spin"></span><b>Mengunduh update…</b><span class="grow"></span><span class="num muted">${frac == null ? "" : `${Math.round(frac * 100)}%`}</span></div>
          <div class="bar ${frac == null ? "ind" : ""}"><span style="width:${frac == null ? 30 : frac * 100}%"></span></div>
          <div class="muted num rs-sub">${fmtBytes(p.got || 0)}${p.total ? ` dari ${fmtBytes(p.total)}` : ""}</div></div>`;
      } else if (u.phase === "ready") {
        body = `<div class="result ok">${I("ok", "s")}<div><b>Terunduh & terverifikasi</b><div class="muted">Checksum SHA-512 cocok dengan rilis resmi.</div></div></div>`;
      } else if (busy) {
        body = `<div class="rs-prog"><div class="rs-pl"><span class="spin"></span><b>Menunggu izin Administrator…</b></div><div class="muted rs-sub">Baseup akan tertutup sebentar, lalu terbuka lagi setelah update terpasang.</div></div>`;
      }
      const install =
        u.phase === "ready" || busy
          ? `<div class="callout info upd-note">${I("info", "s")}<div class="grow">Windows meminta izin Administrator, lalu Baseup tertutup sebentar dan terbuka lagi otomatis. Service Windows (bila terpasang) dihentikan sementara selama pemasangan. Jadwal, koneksi, dan pengaturan tidak berubah.</div></div>`
          : "";
      const dev = u.packaged === false && (u.phase === "ready" || u.phase === "available") ? `<div class="callout warn upd-note">${I("alert", "s")}<div class="grow">Mode development: update bisa diunduh, tapi hanya bisa dipasang dari aplikasi yang terpasang.</div></div>` : "";

      let footer;
      if (u.phase === "downloading") footer = `<button class="btn" data-act="upd-cancel">Batalkan unduhan</button>`;
      else if (busy) footer = "";
      else if (u.phase === "ready") footer = `<button class="btn ghost" data-act="modal-close">Nanti</button><button class="btn pri" data-act="upd-install" ${u.packaged === false ? "disabled" : ""}>${I("refresh", "s")}Pasang & mulai ulang</button>`;
      else footer = `<button class="btn ghost" data-act="modal-close">Nanti</button><button class="btn pri" data-act="upd-download">${I("download", "s")}Unduh update${info.size ? ` · ${fmtBytes(info.size)}` : ""}</button>`;

      return `<div class="modal md">
        <div class="m-h"><div class="grow"></div>${busy ? "" : closeBtn}</div>
        <div class="m-b upd-body">
          <div class="upd-hero">
            <div class="upd-logo lg"><img src="../../assets/logo.svg" alt=""/></div>
            <div class="grow"><div class="upd-k">${I("sparkle", "xs")}Versi baru tersedia</div><h2>Baseup v${esc(info.version || "")}</h2><div class="muted upd-meta">${meta}</div></div>
          </div>
          <div class="upd-notes"><div class="lbl">Yang baru</div>${releaseNotesHtml(info.notes)}</div>
          ${body}
          ${u.error && u.phase !== "error" ? `<div class="result bad">${I("alert", "s")}<div>${esc(u.error)}</div></div>` : ""}
          ${install}${dev}
          <div class="hint upd-src">Sumber: ${esc(info.source || u.source || "")}</div>
        </div>
        <div class="m-f"><span class="grow"></span>${footer}</div>
      </div>`;
    },
    actions: {
      async "upd-download"() {
        await api.downloadUpdate();
        if (S.update && S.update.phase === "ready") toast("Update siap dipasang");
      },
      "upd-cancel": () => api.cancelUpdate(),
      async "upd-install"() {
        await api.installUpdate();
        render();
      },
    },
  };
  openModal(m);
}
