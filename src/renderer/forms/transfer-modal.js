"use strict";
// Dialog pindah komputer: simpan pengaturan ke satu file terkunci, dan pulihkan dari file itu.
/* global api, S, $, esc, I, render, refresh, toast, openModal, closeModal, closeBtn, optRow, fmtDate */

const pwField = (st, bind, label, id, enter) =>
  `<div class="field"><label>${label}</label><div class="iw"><input class="input" id="${id}" type="${st.show ? "text" : "password"}" data-bind="${bind}" data-enter="${enter}" value="${esc(st[bind])}"/><button class="btn xs icon ghost sfx" data-act="tr-show" title="Tampilkan">${I(st.show ? "eyeoff" : "eye", "s")}</button></div></div>`;
const trError = (st) => (st.error ? `<div class="result bad">${I("alert", "s")}<div>${esc(st.error)}</div></div>` : "");

// Jalankan satu langkah: tombol nonaktif selama proses, error tampil di dialog.
async function trBusy(st, fn) {
  if (st.busy) return;
  st.busy = true;
  st.error = "";
  render();
  try {
    await fn();
  } catch (e) {
    st.error = e.message;
  }
  st.busy = false;
  render();
}
const trShow = (st) => () => {
  st.show = !st.show;
  render();
};

function openExportModal() {
  const locked = S.snap.passwordEnabled;
  const st = { password: "", again: "", current: "", show: false, busy: false, error: "" };
  openModal({
    state: st,
    onBind() {
      st.error = "";
    },
    render: () => `<div class="modal">
      <div class="m-h"><div class="grow"><h2>Simpan pengaturan</h2><p>File ini berisi semua password Anda, jadi dikunci.</p></div>${closeBtn}</div>
      <div class="m-b">
        ${locked ? pwField(st, "current", "Password aplikasi", "tr-current", "tr-save") : ""}
        ${pwField(st, "password", "Password untuk file ini", "tr-pw", "tr-save")}
        ${pwField(st, "again", "Ulangi password", "tr-again", "tr-save")}
        <div class="hint">Minimal 8 karakter. Password yang lupa tidak bisa dipulihkan.</div>
        ${trError(st)}
      </div>
      <div class="m-f"><span class="grow"></span><button class="btn ghost" data-act="modal-close">Batal</button>
        <button class="btn pri" data-act="tr-save" ${st.busy ? "disabled" : ""}>Simpan…</button></div></div>`,
    afterOpen: () => $(locked ? "#tr-current" : "#tr-pw")?.focus(),
    actions: {
      "tr-show": trShow(st),
      "tr-save": () =>
        trBusy(st, async () => {
          if (st.password.length < 8) throw new Error("Password minimal 8 karakter.");
          if (st.password !== st.again) throw new Error("Kedua password tidak sama.");
          const file = await api.exportSettings({ password: st.password, current: st.current });
          if (!file) return;
          closeModal();
          toast("Pengaturan tersimpan");
        }),
    },
  });
}

async function openImportModal() {
  const file = await api.pickFile({ title: "Buka file pengaturan Baseup", filters: [{ name: "Pengaturan Baseup", extensions: ["baseup"] }] });
  if (file) importDialog(file);
}

function importDialog(file) {
  const st = { password: "", show: false, busy: false, error: "", info: null, pauseJobs: false };
  const count = (n, label) => `<div class="tr-count"><b class="num">${n}</b><span>${label}</span></div>`;
  openModal({
    state: st,
    onBind() {
      st.error = "";
    },
    render: () => `<div class="modal">
      <div class="m-h"><div class="grow"><h2>Pulihkan pengaturan</h2><p>${st.info ? `Dari ${esc(st.info.host)}, disimpan ${fmtDate(st.info.createdAt)}.` : "Masukkan password file ini."}</p></div>${closeBtn}</div>
      <div class="m-b">
        ${
          st.info
            ? `<div class="tr-counts">${count(st.info.jobs, "jadwal")}${count(st.info.connections, "koneksi")}${count(st.info.targets, "lokasi simpan")}</div>
               ${st.info.jobs ? optRow("pauseJobs", st.pauseJobs, "Jeda semua jadwal dulu", "Bila PC lama masih dipakai.") : ""}`
            : pwField(st, "password", "Password file", "tr-pw", "tr-open")
        }
        ${trError(st)}
      </div>
      <div class="m-f"><span class="grow"></span><button class="btn ghost" data-act="modal-close">Batal</button>
        ${st.info ? `<button class="btn pri" data-act="tr-apply" ${st.busy ? "disabled" : ""}>Pulihkan</button>` : `<button class="btn pri" data-act="tr-open" ${st.busy ? "disabled" : ""}>Lanjut</button>`}</div></div>`,
    afterOpen: () => $("#tr-pw")?.focus(),
    actions: {
      "tr-show": trShow(st),
      "tr-open": () =>
        trBusy(st, async () => {
          st.info = await api.previewImport({ path: file, password: st.password });
        }),
      "tr-apply": () =>
        trBusy(st, async () => {
          await api.importSettings({ path: file, password: st.password, pauseJobs: st.pauseJobs });
          closeModal();
          toast(st.pauseJobs ? "Pengaturan pulih. Jadwal masih dijeda" : "Pengaturan pulih");
          await refresh();
        }),
    },
  });
}
