"use strict";
// Kerangka wizard + field bersama: retensi, keandalan (verifikasi/retry), enkripsi.
/* global api, S, $, esc, I, CHK, clone, morph, fmtBytes, fmtNum, fmtDayTime, rel, toLocalInput, nowRounded, safeName, pad, Sched,
   cfg, settings, connById, render, refresh, toast, go, TYPE_LABEL */

const retentionField = (r, unitLabel) => `
  <div class="field"><label>Retensi</label>
    <div class="seg full">${[
      ["none", "Simpan semua"],
      ["count", "N terakhir"],
      ["days", "N hari"],
    ]
      .map(([v, l]) => `<button class="${r.mode === v ? "on" : ""}" data-act="wz-ret" data-v="${v}">${l}</button>`)
      .join("")}</div>
    ${
      r.mode !== "none"
        ? `<div class="ig" style="margin-top:6px"><span class="muted">${r.mode === "count" ? "Simpan" : "Hapus yang lebih lama dari"}</span><input type="number" min="1" class="input" id="wz-retv" style="width:76px" data-bind="job.retention.value" data-t="num" value="${esc(r.value)}"/><span class="muted">${r.mode === "count" ? unitLabel : "hari"}</span></div>`
        : `<div class="hint" style="margin-top:6px">Backup lama tidak pernah dihapus otomatis.</div>`
    }</div>`;

// Enkripsi AES-256: password baru wajib dikonfirmasi; kosong = memakai yang tersimpan.
function encryptionError(j) {
  const e = j.encryption || {};
  if (!e.enabled) return null;
  if (!e.password && !e.hasPassword) return "Isi password enkripsi.";
  if (e.password && e.password.length < 8) return "Password enkripsi minimal 8 karakter.";
  if (e.password && e.password !== e.again) return "Konfirmasi password enkripsi tidak sama.";
  return null;
}

const encryptionFields = (j, db) => {
  const e = j.encryption;
  return `${optRow("job.encryption.enabled", e.enabled, "Enkripsi file backup (AES-256)", `File ${db ? "menjadi .sql.zip" : ".zip"} berpassword; bisa dibuka Baseup, 7-Zip, atau WinRAR.`)}
  ${
    e.enabled
      ? `<div class="enc-box"><div class="row">
          <div class="field"><label>Password${e.hasPassword ? ' <span class="muted">(kosongkan = tidak diubah)</span>' : ""}</label><input class="input" type="password" id="wz-encpw" data-bind="job.encryption.password" value="${esc(e.password || "")}" placeholder="${e.hasPassword ? "••••••••" : "minimal 8 karakter"}"/></div>
          <div class="field"><label>Ulangi password</label><input class="input" type="password" data-bind="job.encryption.again" value="${esc(e.again || "")}"/></div></div>
        <div class="hint warn-t">${I("alert", "xs")}<span>Simpan password ini di tempat aman. Tanpa password, backup <b>tidak bisa dibuka sama sekali</b>, termasuk oleh Baseup.${db ? " Opsi .sql.gz diabaikan karena ZIP sudah terkompres." : " Nama file di dalam arsip tetap terlihat; isinya terenkripsi."}</span></div></div>`
      : ""
  }`;
};

// Verifikasi & coba ulang otomatis (dipakai wizard database dan folder)
const reliabilityFields = (j, { verify = true } = {}) => `
  <div class="lbl" style="margin:12px 0 8px">Keandalan</div>
  ${verify ? optRow("job.verify", j.verify, "Verifikasi hasil backup", "File dibaca ulang dari lokasi simpan: isi ZIP dicek per file, dump SQL harus lengkap sampai akhir.") : ""}
  <div class="opt"><div class="grow"><div class="t">Coba ulang otomatis bila gagal</div><div class="s">Berguna saat server atau jaringan terputus sebentar.</div></div>
    <div class="ig"><select class="input" style="width:118px" data-bind="job.retry.count">${[0, 1, 2, 3, 5]
      .map((n) => `<option value="${n}" ${Number(j.retry.count) === n ? "selected" : ""}>${n ? `${n}× lagi` : "Tidak"}</option>`)
      .join("")}</select>${
      Number(j.retry.count)
        ? `<select class="input" style="width:128px" data-bind="job.retry.delayMin">${[1, 5, 15, 30, 60]
            .map((n) => `<option value="${n}" ${Number(j.retry.delayMin) === n ? "selected" : ""}>jeda ${n < 60 ? `${n} menit` : "1 jam"}</option>`)
            .join("")}</select>`
        : ""
    }</div></div>`;

// ====================================================================
// Kerangka wizard
// ====================================================================
function makeWizard({ title, steps, state, onSave, extraActions }) {
  const st = state;
  st.step = st.step || 0;
  st.maxStep = st.maxStep || 0;
  const validate = (i) => (steps[i].validate ? steps[i].validate(st) : null);
  const tryGo = (target) => {
    for (let i = st.step; i < target; i++) {
      const err = validate(i);
      if (err) {
        st.step = i;
        render();
        toast(err, "err");
        return false;
      }
    }
    st.step = target;
    st.maxStep = Math.max(st.maxStep, target);
    render();
    const b = $(".m-b");
    if (b) b.scrollTop = 0;
    return true;
  };
  const m = {
    state: st,
    render() {
      const last = st.step === steps.length - 1;
      return `<div class="modal lg">
        <div class="m-h"><div class="grow"><h2>${esc(title())}</h2></div>${closeBtn}</div>
        <div class="steps">${steps
          .map((s, i) => {
            const done = i !== st.step && i <= st.maxStep;
            return `<button class="${i === st.step ? "on" : done ? "done" : ""}" data-act="wz-step" data-i="${i}"><span class="n">${done ? I("check", "xs") : i + 1}</span>${s.t}</button>`;
          })
          .join("")}</div>
        <div class="m-b" style="min-height:400px" data-key="step-${st.step}">${steps[st.step].render(st)}</div>
        <div class="m-f">
          ${st.step > 0 ? `<button class="btn ghost" data-act="wz-back">${I("left", "s")}Kembali</button>` : ""}
          <span class="grow"></span>
          <button class="btn ghost" data-act="modal-close">Batal</button>
          ${last ? `<button class="btn pri" data-act="wz-save" ${st.saving ? "disabled" : ""}>${st.saving ? `<span class="spin"></span>` : I("check", "s")}${st.isNew ? "Simpan jadwal" : "Simpan perubahan"}</button>` : `<button class="btn pri" data-act="wz-next">Lanjut${I("right", "s")}</button>`}
        </div></div>`;
    },
    actions: {
      "wz-step": (el) => tryGo(Number(el.dataset.i)) || null,
      "wz-next": () => tryGo(st.step + 1),
      "wz-back"() {
        st.step--;
        render();
      },
      "wz-ret"(el) {
        const r = st.job.retention;
        r.mode = el.dataset.v;
        if (r.mode === "count" && !(r.value > 0)) r.value = 14;
        if (r.mode === "days" && !(r.value > 0)) r.value = 30;
        render();
      },
      async "wz-save"() {
        for (let i = 0; i < steps.length; i++) {
          const err = validate(i);
          if (err) {
            st.step = i;
            render();
            toast(err, "err");
            return;
          }
        }
        st.saving = true;
        render();
        try {
          const saved = await api.saveJob(st.job);
          closeModal();
          toast(st.isNew ? "Jadwal backup dibuat" : "Perubahan disimpan");
          if (st.runNow) {
            await api.runJob(saved.id);
            toast("Backup pertama meluncur", "info");
          }
          if (onSave) onSave(saved);
          await refresh();
        } catch (e) {
          st.saving = false;
          render();
          toast(e.message, "err");
        }
      },
      ...scheduleActions(st),
      ...(extraActions || {}),
    },
  };
  return m;
}

function baseSchedule(s) {
  return { type: "daily", times: ["02:00"], startAt: nowRounded(), days: [1], dayOfMonth: 1, every: 6, unit: "hours", ...(s || {}) };
}

function summaryRow(k, v, step) {
  return `<div class="sr"><div class="k">${k}</div><div class="v">${v}</div><button class="btn xs ghost" data-act="wz-step" data-i="${step}">Ubah</button></div>`;
}
const summaryEnd = (st) => `
  <div style="margin-top:14px">
    ${optRow("job.enabled", st.job.enabled, "Aktifkan jadwal", "Jadwal yang dijeda tidak berjalan otomatis.")}
    ${optRow("runNow", st.runNow, "Jalankan backup pertama sekarang", "Langsung uji setelah disimpan untuk memastikan semuanya berfungsi.")}
  </div>`;
const retText = (r, unit) => (r.mode === "count" ? `simpan ${r.value} ${unit}` : r.mode === "days" ? `simpan ${r.value} hari` : "simpan semua");

// ====================================================================
// Wizard backup database
