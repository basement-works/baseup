"use strict";
// Dialog password aplikasi (buat, ganti, matikan).
/* global api, S, $, esc, I, CHK, clone, morph, fmtBytes, fmtNum, fmtDayTime, rel, toLocalInput, nowRounded, safeName, pad, Sched,
   cfg, settings, connById, render, refresh, toast, go, TYPE_LABEL */

// ====================================================================
function openPasswordModal(mode) {
  const st = { current: "", next: "", again: "", show: false, saving: false, error: "" };
  const TITLE = { set: "Buat password", change: "Ganti password", remove: "Matikan password" };
  const input = (bind, label, id) =>
    `<div class="field"><label>${label}</label><div class="iw"><input class="input" id="${id}" type="${st.show ? "text" : "password"}" data-bind="${bind}" data-enter="pw-save" value="${esc(st[bind])}"/><button class="btn xs icon ghost sfx" data-act="pw-show" title="Tampilkan">${I(st.show ? "eyeoff" : "eye", "s")}</button></div></div>`;
  openModal({
    state: st,
    onBind() {
      st.error = "";
    },
    render: () => `<div class="modal">
      <div class="m-h"><div class="grow"><h2>${TITLE[mode]}</h2><p>${mode === "remove" ? "Baseup akan terbuka tanpa password." : "Dipakai setiap kali Baseup dibuka."}</p></div>${closeBtn}</div>
      <div class="m-b">
        ${mode === "set" ? "" : input("current", "Password saat ini", "pw-current")}
        ${mode === "remove" ? "" : input("next", "Password baru", "pw-next") + input("again", "Ulangi password baru", "pw-again")}
        ${mode === "remove" ? "" : `<div class="hint">Minimal 6 karakter. Simpan baik-baik: Baseup tidak menampilkan cara memulihkan password.</div>`}
        ${st.error ? `<div class="result bad">${I("alert", "s")}<div>${esc(st.error)}</div></div>` : ""}
      </div>
      <div class="m-f"><span class="grow"></span>
        <button class="btn ghost" data-act="modal-close">Batal</button>
        <button class="btn ${mode === "remove" ? "danger-solid" : "pri"}" data-act="pw-save" ${st.saving ? "disabled" : ""}>${mode === "remove" ? "Matikan" : "Simpan"}</button>
      </div></div>`,
    afterOpen() {
      const el = $(mode === "set" ? "#pw-next" : "#pw-current");
      if (el) el.focus();
    },
    actions: {
      "pw-show"() {
        st.show = !st.show;
        render();
      },
      async "pw-save"() {
        if (st.saving) return;
        if (mode !== "remove") {
          st.error = st.next.length < 6 ? "Password minimal 6 karakter." : st.next !== st.again ? "Kedua password baru tidak sama." : "";
          if (st.error) return render();
        }
        st.saving = true;
        render();
        try {
          if (mode === "remove") await api.removePassword({ current: st.current });
          else await api.setPassword({ current: st.current, password: st.next });
          closeModal();
          toast(mode === "remove" ? "Password aplikasi dimatikan" : "Password aplikasi disimpan");
          refresh();
        } catch (e) {
          st.saving = false;
          st.error = e.message;
          render();
        }
      },
    },
  });
}

// ====================================================================
// Modal koneksi
