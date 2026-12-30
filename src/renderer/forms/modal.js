"use strict";
// Sistem modal (tumpukan) & dialog konfirmasi. Helper form kecil: closeBtn, sw, optRow.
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
const optRow = (bind, on, t, s) => `<div class="opt"><div class="grow"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ""}</div>${sw(bind, on)}</div>`;

// ====================================================================
// Modal password aplikasi (mode: set, change, remove)
