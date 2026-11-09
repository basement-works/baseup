"use strict";
// Editor jadwal (sekali, interval, harian, mingguan, bulanan) + validasinya.
/* global api, S, $, esc, I, CHK, clone, morph, fmtBytes, fmtNum, fmtDayTime, rel, toLocalInput, nowRounded, safeName, pad, Sched,
   cfg, settings, connById, render, refresh, toast, go, TYPE_LABEL */

// ====================================================================
const SCHED_TYPES = [
  ["once", "Sekali"],
  ["interval", "Interval"],
  ["daily", "Harian"],
  ["weekly", "Mingguan"],
  ["monthly", "Bulanan"],
];
const DAY_SHORT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function scheduleEditor(s) {
  const t = s.type;
  const times = `<div class="field"><label>Jam backup</label>
      <div class="times">
        ${(s.times || [])
          .map(
            (tm, i) => `<span class="tslot" data-key="t${i}">${I("clock", "xs")}<input type="time" id="sc-time-${i}" data-bind="job.schedule.times.${i}" data-t="time" value="${esc(tm)}" title="Klik untuk mengubah jam"/>${
              s.times.length > 1 ? `<button data-act="sc-time-del" data-i="${i}" title="Hapus jam ini">${I("x", "xs")}</button>` : ""
            }</span>`,
          )
          .join("")}
        <button class="btn sm ghost" data-act="sc-time-add">${I("plus", "xs")}Tambah jam</button>
      </div>
      <div class="hint">Klik jam untuk mengubah. Bisa lebih dari satu jam per hari.</div></div>`;
  const startField = (label, hint) =>
    `<div class="field"><label>${label}</label><input type="datetime-local" class="input" style="max-width:240px" data-bind="job.schedule.startAt" data-t="dt" value="${toLocalInput(s.startAt)}"/><div class="hint">${hint}</div></div>`;
  let detail = "";
  if (t === "once") detail = startField("Waktu backup", "Backup dijalankan satu kali pada waktu ini.");
  else if (t === "interval") {
    detail = `<div class="field"><label>Ulangi setiap</label>
        <div class="ig" style="max-width:260px"><input type="number" min="1" class="input" id="sc-every" data-bind="job.schedule.every" data-t="num" value="${esc(s.every)}"/>
        <select class="input" data-bind="job.schedule.unit">${[
          ["minutes", "Menit"],
          ["hours", "Jam"],
          ["days", "Hari"],
        ]
          .map(([v, l]) => `<option value="${v}" ${s.unit === v ? "selected" : ""}>${l}</option>`)
          .join("")}</select></div></div>${startField("Mulai pada", "Backup pertama pada waktu ini, lalu berulang sesuai interval.")}`;
  } else {
    if (t === "weekly") detail += `<div class="field"><label>Hari</label><div class="days">${DAY_ORDER.map((d) => `<button class="${(s.days || []).map(Number).includes(d) ? "on" : ""}" data-act="sc-day" data-d="${d}">${DAY_SHORT[d]}</button>`).join("")}</div></div>`;
    if (t === "monthly")
      detail += `<div class="field"><label>Tanggal</label><select class="input" style="max-width:200px" data-bind="job.schedule.dayOfMonth">
          ${Array.from({ length: 31 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${String(s.dayOfMonth) === String(n) ? "selected" : ""}>Tanggal ${n}</option>`).join("")}
          <option value="last" ${s.dayOfMonth === "last" ? "selected" : ""}>Hari terakhir bulan</option></select>
          <div class="hint">Bila bulan tidak punya tanggal tsb (mis. 31), dijalankan di hari terakhir bulan itu.</div></div>`;
    detail += times + startField("Mulai berlaku sejak", "Jadwal tidak berjalan sebelum waktu ini.");
  }
  const runs = Sched.upcoming(s, 5);
  return `
    <div class="field"><label>Pilihan cepat</label><div class="presets">
      <button class="preset" data-act="sc-preset" data-p="daily">Tiap hari 02:00</button>
      <button class="preset" data-act="sc-preset" data-p="twice">2× sehari</button>
      <button class="preset" data-act="sc-preset" data-p="h6">Tiap 6 jam</button>
      <button class="preset" data-act="sc-preset" data-p="weekly">Mingguan</button>
      <button class="preset" data-act="sc-preset" data-p="monthly">Bulanan</button>
    </div></div>
    <div class="sched">
      <div>
        <div class="field"><label>Frekuensi</label><div class="seg">${SCHED_TYPES.map(([v, l]) => `<button class="${t === v ? "on" : ""}" data-act="sc-type" data-v="${v}">${l}</button>`).join("")}</div></div>
        ${detail}
      </div>
      <div class="preview"><div class="h">Pratinjau</div><div class="d">${esc(Sched.describe(s))}</div>
        ${runs.length ? `<ol>${runs.map((d) => `<li><span>${fmtDayTime(d.toISOString())}</span><span>${rel(d.toISOString())}</span></li>`).join("")}</ol>` : `<div class="hint err">Tidak ada jadwal mendatang${s.type === "once" ? ", pilih waktu di masa depan" : ""}.</div>`}
      </div>
    </div>`;
}

function scheduleActions(st) {
  const s = () => st.job.schedule;
  return {
    "sc-type"(el) {
      const sc = s();
      sc.type = el.dataset.v;
      if (sc.type === "once" && new Date(sc.startAt) <= new Date()) sc.startAt = nowRounded(30);
      if (!(sc.times || []).length) sc.times = ["02:00"];
      render();
    },
    "sc-preset"(el) {
      const sc = s();
      const p = el.dataset.p;
      sc.startAt = nowRounded();
      if (p === "daily") Object.assign(sc, { type: "daily", times: ["02:00"] });
      if (p === "twice") Object.assign(sc, { type: "daily", times: ["00:00", "12:00"] });
      if (p === "h6") Object.assign(sc, { type: "interval", every: 6, unit: "hours", startAt: nowRounded(5) });
      if (p === "weekly") Object.assign(sc, { type: "weekly", days: [0], times: ["01:00"] });
      if (p === "monthly") Object.assign(sc, { type: "monthly", dayOfMonth: 1, times: ["01:00"] });
      render();
    },
    "sc-day"(el) {
      const sc = s();
      const d = Number(el.dataset.d);
      const days = (sc.days || []).map(Number);
      sc.days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
      render();
    },
    "sc-time-add"() {
      const sc = s();
      const last = sc.times.length ? sc.times[sc.times.length - 1] : "01:00";
      let h = parseInt(last, 10) || 0;
      let v = last;
      for (let k = 0; k < 24; k++) {
        h = (h + 1) % 24;
        v = `${pad(h)}:${last.split(":")[1] || "00"}`;
        if (!sc.times.includes(v)) break;
      }
      sc.times = [...sc.times, v];
      render();
      const el = $(`#sc-time-${sc.times.length - 1}`);
      if (el) el.focus();
    },
    "sc-time-del"(el) {
      const sc = s();
      sc.times = sc.times.filter((_, i) => i !== Number(el.dataset.i));
      render();
    },
  };
}

function validateSchedule(sc) {
  sc.times = [...new Set((sc.times || []).filter(Boolean))].sort();
  if (["daily", "weekly", "monthly"].includes(sc.type) && !sc.times.length) return "Tambahkan minimal satu jam backup.";
  if (sc.type === "weekly" && !(sc.days || []).length) return "Pilih minimal satu hari.";
  if (!Sched.nextRun(sc, new Date())) return sc.type === "once" ? "Waktu backup harus di masa depan." : "Jadwal tidak valid.";
  return null;
}
