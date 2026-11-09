"use strict";
// Wizard jadwal backup folder & file.
/* global api, S, $, esc, I, CHK, clone, morph, fmtBytes, fmtNum, fmtDayTime, rel, toLocalInput, nowRounded, safeName, pad, Sched,
   cfg, settings, connById, render, refresh, toast, go, TYPE_LABEL */

// ====================================================================
const EXCLUDE_PRESETS = ["node_modules", ".git", "vendor", "*.log", "*.tmp", "cache", "tmp", "Thumbs.db", "~$*"];

function openFilesWizard(existing, { duplicate = false } = {}) {
  const job = existing
    ? clone(existing)
    : { kind: "files", name: "", enabled: true, sources: [], excludes: ["node_modules", ".git", "*.log", "*.tmp"], mode: "zip", destination: settings().defaultDestination, options: {}, retention: { mode: "count", value: 7 } };
  if (duplicate) {
    delete job.id;
    job.name = `${job.name} (salinan)`;
  }
  job.kind = "files";
  job.schedule = baseSchedule(job.schedule);
  job.options = { compression: "normal", mirrorDelete: false, ...job.options };
  job.retention = { mode: "count", value: 7, ...job.retention };
  job.retry = { count: 2, delayMin: 5, ...job.retry };
  job.verify = job.verify !== false;
  job.encryption = { enabled: false, password: "", again: "", ...job.encryption };
  const st = { job, isNew: !existing || duplicate, nameTouched: !!existing, scans: {}, newSrc: "", newEx: "", runNow: !existing || duplicate, maxStep: existing && !duplicate ? 3 : 0 };

  const scanTimers = {};
  const scanSource = (p) => {
    clearTimeout(scanTimers[p]);
    scanTimers[p] = setTimeout(async () => {
      st.scans[p] = { loading: true };
      render();
      try {
        st.scans[p] = await api.scanFolder({ path: p, excludes: st.job.excludes });
      } catch (e) {
        st.scans[p] = { error: e.message };
      }
      render();
    }, 250);
  };
  const rescanAll = () => st.job.sources.forEach(scanSource);
  const autoName = () => {
    if (st.nameTouched || !st.job.sources.length) return;
    const base = st.job.sources[0].split(/[\\/]/).filter(Boolean).pop() || "Folder";
    st.job.name = st.job.sources.length > 1 ? `Folder ${base} +${st.job.sources.length - 1}` : `Folder ${base}`;
  };
  const addSources = (paths) => {
    for (const p of paths) {
      const v = String(p).trim().replace(/[\\/]+$/, "");
      if (v && !st.job.sources.some((x) => x.toLowerCase() === v.toLowerCase())) {
        st.job.sources.push(v);
        scanSource(v);
      }
    }
    autoName();
    render();
  };

  const m = makeWizard({
    title: () => (st.isNew ? "Backup folder baru" : "Ubah backup folder"),
    state: st,
    steps: [
      {
        t: "Sumber",
        render(s) {
          const j = s.job;
          const totals = j.sources.reduce((a, p) => {
            const r = s.scans[p];
            if (r && r.files != null) {
              a.files += r.files;
              a.bytes += r.bytes;
            }
            return a;
          }, { files: 0, bytes: 0 });
          return `
            <div class="field"><label>Nama jadwal</label><input class="input" id="wz-name" data-bind="job.name" value="${esc(j.name)}" placeholder="mis. Backup htdocs XAMPP"/></div>
            <div class="field"><label>Folder yang dibackup</label>
              ${
                j.sources.length
                  ? `<div class="srcs">${j.sources
                      .map((p, i) => {
                        const r = s.scans[p];
                        const meta = !r ? "" : r.loading ? `<span class="spin" style="width:11px;height:11px"></span> menghitung…` : r.error ? `<span style="color:var(--red)">${esc(r.error)}</span>` : `${fmtNum(r.files)} file · ${fmtBytes(r.bytes)}${r.truncated ? "+" : ""}`;
                        return `<div class="src" data-key="${esc(p)}">${I("folder", "s")}<div class="grow"><div class="mono trunc" title="${esc(p)}">${esc(p)}</div><div class="m">${meta}</div></div>
                          <button class="btn xs icon ghost" data-act="fs-open" data-i="${i}" title="Buka">${I("ext", "s")}</button>
                          <button class="btn xs icon ghost" data-act="fs-del" data-i="${i}" title="Hapus dari daftar">${I("x", "s")}</button></div>`;
                      })
                      .join("")}</div>
                     <div class="hint" style="margin-top:6px">Total: <b class="num">${fmtNum(totals.files)}</b> file · <b class="num">${fmtBytes(totals.bytes)}</b> (setelah pengecualian)</div>`
                  : `<div class="srcs"><div class="empty sm"><p>Belum ada folder. Tambahkan folder aplikasi, mis. <span class="mono">C:\\xampp\\htdocs\\app</span>.</p></div></div>`
              }
              <div class="ig" style="margin-top:8px">
                <input class="input mono" id="fs-new" placeholder="Ketik/tempel path folder lalu Enter" value="${esc(s.newSrc)}" data-bind="newSrc" data-enter="fs-add-typed"/>
                <button class="btn" data-act="fs-add-typed">Tambah</button>
                <button class="btn pri" data-act="fs-pick">${I("folder", "s")}Pilih folder…</button>
              </div></div>
            <div class="field"><label>Kecualikan</label>
              <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px">${j.excludes.map((x, i) => `<span class="tag x mono" data-key="ex-${esc(x)}">${esc(x)}<button data-act="fs-ex-del" data-i="${i}" title="Hapus">${I("x", "xs")}</button></span>`).join("") || `<span class="muted">Tidak ada, semua file ikut dibackup.</span>`}</div>
              <div class="ig"><input class="input mono" id="fs-ex" style="max-width:260px" placeholder="mis. *.bak atau storage/logs" value="${esc(s.newEx)}" data-bind="newEx" data-enter="fs-ex-add"/><button class="btn" data-act="fs-ex-add">Tambah</button></div>
              <div class="presets" style="margin-top:8px">${EXCLUDE_PRESETS.filter((p) => !j.excludes.includes(p)).map((p) => `<button class="preset mono" data-act="fs-ex-preset" data-v="${esc(p)}">+ ${esc(p)}</button>`).join("")}</div>
              <div class="hint" style="margin-top:6px">Nama (<span class="mono">node_modules</span>), wildcard (<span class="mono">*.log</span>), atau path relatif (<span class="mono">storage/cache</span>).</div></div>`;
        },
        validate(s) {
          if (!s.job.sources.length) return "Tambahkan minimal satu folder.";
          const bad = s.job.sources.find((p) => s.scans[p] && s.scans[p].error);
          if (bad) return `Folder tidak bisa dibaca: ${bad}`;
          autoName();
          if (!s.job.name.trim()) return "Isi nama jadwal.";
          return null;
        },
      },
      { t: "Jadwal", render: (s) => scheduleEditor(s.job.schedule), validate: (s) => validateSchedule(s.job.schedule) },
      {
        t: "Penyimpanan",
        render(s) {
          const j = s.job;
          const o = j.options;
          const zip = j.mode !== "mirror";
          const now = new Date();
          const label = (j.sources[0] || "folder").split(/[\\/]/).filter(Boolean).pop() || "folder";
          const ex = zip ? destJoin(j.targetId, j.destination, `${safeName(j.name || "backup")}_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_02-00-00.zip`) : destJoin(j.targetId, j.destination, label, "…");
          return `
            <div class="field"><label>Metode</label>
              <div class="typecards" style="grid-template-columns:1fr 1fr;margin-bottom:0">
                <button class="typecard ${zip ? "on" : ""}" data-act="fs-mode" data-v="zip">${I("archive", "s")}<div><b>Arsip ZIP bertanggal</b><br/><small>Satu file .zip per backup, bisa disimpan beberapa versi</small></div></button>
                <button class="typecard ${!zip ? "on" : ""}" data-act="fs-mode" data-v="mirror">${I("mirror", "s")}<div><b>Mirror (sinkron)</b><br/><small>Salinan 1:1 terbaru, hanya file berubah yang disalin, cepat</small></div></button>
              </div></div>
            ${destField(j, { example: ex, mirror: !zip })}
            ${
              zip
                ? `<div class="row">${retentionField(j.retention, "arsip terakhir")}
                <div class="field"><label>Kompresi</label><div class="seg full">${[
                  ["fast", "Cepat"],
                  ["normal", "Normal"],
                  ["max", "Maksimal"],
                ]
                  .map(([v, l]) => `<button class="${o.compression === v ? "on" : ""}" data-act="fs-comp" data-v="${v}">${l}</button>`)
                  .join("")}</div>
                  <div class="hint" style="margin-top:6px">File yang sudah terkompres (jpg, zip, mp4…) disimpan apa adanya agar cepat.</div></div></div>`
                : optRow("job.options.mirrorDelete", o.mirrorDelete, "Hapus file yang sudah tidak ada di sumber", "Tujuan menjadi salinan persis. Matikan jika ingin tetap menyimpan file yang terhapus di sumber.")
            }
            ${reliabilityFields(j, { verify: zip })}
            ${zip ? encryptionFields(j, false) : ""}
            <div class="callout info" style="margin:8px 0 0">${I("info", "s")}<div class="grow">File yang sedang dikunci program lain (mis. data MySQL yang sedang berjalan) akan dilewati dan dicatat sebagai peringatan. Untuk database, gunakan menu <b>Backup Database</b>.</div></div>`;
        },
        validate(s) {
          if (!s.job.destination.trim()) return "Tentukan folder tujuan.";
          if (s.job.targetId && !targetById(s.job.targetId)) return "Lokasi simpan sudah dihapus, pilih lokasi lain.";
          if (s.job.mode === "mirror" && isRemote(s.job.targetId)) return "Mode mirror hanya bisa ke komputer ini atau Network share. Pilih Arsip ZIP untuk SFTP, S3, Google Drive, atau OneDrive.";
          const dest = s.job.destination.toLowerCase().replace(/[\\/]+$/, "");
          const inside = s.job.sources.find((p) => dest === p.toLowerCase() || dest.startsWith(p.toLowerCase() + "\\") || dest.startsWith(p.toLowerCase() + "/"));
          if (inside) return "Folder tujuan tidak boleh berada di dalam folder sumber.";
          if (s.job.mode !== "mirror" && s.job.retention.mode !== "none" && !(Number(s.job.retention.value) >= 1)) return "Nilai retensi minimal 1.";
          if (s.job.mode !== "mirror" && encryptionError(s.job)) return encryptionError(s.job);
          return null;
        },
      },
      {
        t: "Ringkasan",
        render(s) {
          const j = s.job;
          const next = Sched.nextRun(j.schedule, new Date());
          const total = j.sources.reduce((a, p) => a + ((s.scans[p] && s.scans[p].bytes) || 0), 0);
          return `<div class="summary">
            ${summaryRow("Nama", esc(j.name), 0)}
            ${summaryRow("Folder", `<div style="display:flex;flex-direction:column;gap:2px">${j.sources.map((p) => `<span class="mono">${esc(p)}</span>`).join("")}</div>${total ? `<div class="muted" style="font-weight:400;font-size:12px">± ${fmtBytes(total)}</div>` : ""}`, 0)}
            ${summaryRow("Kecualikan", j.excludes.length ? `<div style="display:flex;flex-wrap:wrap;gap:4px">${j.excludes.map((x) => `<span class="tag mono">${esc(x)}</span>`).join("")}</div>` : `<span class="muted">—</span>`, 0)}
            ${summaryRow("Jadwal", `${esc(Sched.describe(j.schedule))}<div class="muted" style="font-weight:400;font-size:12px">Berikutnya ${next ? `${fmtDayTime(next.toISOString())} (${rel(next.toISOString())})` : "—"}</div>`, 1)}
            ${summaryRow("Metode", j.mode === "mirror" ? `Mirror${j.options.mirrorDelete ? " · hapus file yang hilang" : ""}` : `Arsip ZIP${j.encryption.enabled ? " · terenkripsi AES-256" : ""} · ${retText(j.retention, "terakhir")}`, 2)}
            ${summaryRow("Tujuan", `${esc(targetName(j.targetId))}<div class="mono muted" style="font-weight:400;font-size:12px">${esc(j.destination)}</div>`, 2)}
          </div>${summaryEnd(s)}`;
        },
      },
    ],
    extraActions: {
      async "fs-pick"() {
        const ps = await api.pickFolders(st.job.sources[0]);
        if (ps.length) addSources(ps);
      },
      "fs-add-typed"() {
        if (!st.newSrc.trim()) return $("#fs-new") && $("#fs-new").focus();
        addSources([st.newSrc]);
        st.newSrc = "";
        render();
      },
      "fs-del"(el) {
        const p = st.job.sources[Number(el.dataset.i)];
        st.job.sources = st.job.sources.filter((x) => x !== p);
        delete st.scans[p];
        render();
      },
      "fs-open": (el) => api.openPath(st.job.sources[Number(el.dataset.i)]),
      "fs-ex-add"() {
        const v = st.newEx.trim();
        if (!v) return;
        if (!st.job.excludes.includes(v)) st.job.excludes.push(v);
        st.newEx = "";
        rescanAll();
        render();
      },
      "fs-ex-preset"(el) {
        if (!st.job.excludes.includes(el.dataset.v)) st.job.excludes.push(el.dataset.v);
        rescanAll();
        render();
      },
      "fs-ex-del"(el) {
        st.job.excludes.splice(Number(el.dataset.i), 1);
        rescanAll();
        render();
      },
      "fs-mode"(el) {
        st.job.mode = el.dataset.v;
        render();
      },
      "fs-comp"(el) {
        st.job.options.compression = el.dataset.v;
        render();
      },
      ...destActions(st),
    },
  });
  m.onBind = (p) => {
    if (p === "job.name") st.nameTouched = true;
  };
  openModal(m);
  rescanAll();
}
