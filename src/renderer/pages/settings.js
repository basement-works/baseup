"use strict";
// Halaman Pengaturan: layanan, keamanan, notifikasi, penyimpanan, tool, tampilan.
/* global api, S, $, esc, I, render, refresh, toast, go, cfg, settings, ACTIONS, CHANGE_FN */

// ====================================================================
// Pengaturan
// ====================================================================
async function loadSettingsExtras() {
  try {
    S.tools = await api.detectTools();
  } catch {}
  try {
    S.service = await api.serviceStatus();
  } catch {}
  render();
}

const opt = (key, t, s, on) => `<div class="opt"><div class="grow"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ""}</div><label class="sw"><input type="checkbox" data-act="set-toggle" data-key="${key}" ${on ? "checked" : ""}/><span></span></label></div>`;

function pageSettings() {
  const s = settings();
  const lock = engineLock();
  const svc = S.service;
  const agentOn = lock && lock.mode === "agent";
  const trayOn = lock && lock.mode === "desktop";
  const tools = S.tools || {};
  // Service dianggap terpasang bila task terdeteksi ATAU agent-nya sedang berjalan.
  const svcInstalled = !!(svc && svc.installed) || !!agentOn;
  const spin = `<span class="muted"><span class="spin" style="width:12px;height:12px;vertical-align:-2px"></span> Memeriksa…</span>`;
  const svcBtns =
    !svc && !agentOn
      ? spin
      : svc && !svc.supported
        ? `<span class="muted">Hanya tersedia di Windows</span>`
        : svcInstalled
          ? `<div class="ig"><button class="btn sm" data-act="svc-restart">${I("refresh", "xs")}Restart</button><button class="btn sm danger" data-act="svc-uninstall">Copot service</button></div>`
          : `<button class="btn sm pri" data-act="svc-install">${I("shield", "xs")}Pasang service</button>`;
  const trayBtn = svcInstalled ? `<button class="btn sm" data-act="svc-uninstall">${I("layers", "xs")}Beralih ke mode tray</button>` : "";

  return (
    head("Pengaturan", "") +
    `<div class="card set"><div class="card-b">
      <h3>Berjalan di latar belakang</h3>
      <div class="modes">
        <div class="mode ${trayOn ? "on" : ""}"><div class="h">${I("layers", "s")}Mode tray${trayOn ? `<span class="badge success">Aktif</span>` : ""}</div>
          <p>Untuk PC dan laptop.</p>${trayBtn}</div>
        <div class="mode ${agentOn ? "on" : ""}"><div class="h">${I("shield", "s")}Service Windows${agentOn ? `<span class="badge success">Aktif</span>` : svcInstalled ? `<span class="badge warning">Tidak berjalan</span>` : ""}</div>
          <p>Untuk server. Berjalan tanpa login.</p>${svcBtns}</div>
      </div>
      ${agentOn ? `<div class="callout info" style="margin-bottom:12px">${I("info", "s")}<div class="grow">Untuk menyimpan ke server lain, tambahkan <b>Network share</b> di Lokasi simpan.</div></div>` : ""}
      ${opt("startWithWindows", "Buka saat login Windows", "", s.startWithWindows)}
      ${opt("closeToTray", "Tetap berjalan saat jendela ditutup", "", s.closeToTray)}
      ${opt("catchUpMissed", "Susulkan backup yang terlewat", "Misalnya karena komputer mati.", s.catchUpMissed)}
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Keamanan</h3>
      <div class="opt"><div class="grow"><div class="t">Password aplikasi</div><div class="s">${S.snap.passwordEnabled ? "Aktif" : "Diminta setiap kali Baseup dibuka."}</div></div>
        ${
          S.snap.passwordEnabled
            ? `<div class="ig"><button class="btn sm" data-act="lock-now">${I("lock", "xs")}Kunci sekarang</button><button class="btn sm" data-act="pw-change">Ganti</button><button class="btn sm danger" data-act="pw-remove">Matikan</button></div>`
            : `<button class="btn sm pri" data-act="pw-set">${I("lock", "xs")}Buat password</button>`
        }</div>
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Notifikasi</h3>
      <div class="opt"><div class="grow"><div class="t">Notifikasi Windows</div></div>
        <div class="seg">${[
          ["all", "Semua"],
          ["failure", "Hanya masalah"],
          ["none", "Mati"],
        ]
          .map(([v, l]) => `<button class="${s.notify === v ? "on" : ""}" data-act="set-val" data-key="notify" data-v="${v}">${l}</button>`)
          .join("")}</div></div>
      <div class="opt"><div class="grow"><div class="t">Periksa koneksi dan folder</div></div>
        <select class="input" style="width:150px" data-act="set-health">${[
          [0, "Mati"],
          [5, "Tiap 5 menit"],
          [10, "Tiap 10 menit"],
          [30, "Tiap 30 menit"],
          [60, "Tiap 1 jam"],
        ]
          .map(([v, l]) => `<option value="${v}" ${Number(s.healthIntervalMin) === v ? "selected" : ""}>${l}</option>`)
          .join("")}</select></div>
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Folder backup bawaan</h3>
      <div class="ig"><input class="input mono" value="${esc(s.defaultDestination)}" data-act="set-dest"/><button class="btn" data-act="pick-default-dest">Pilih…</button><button class="btn icon" title="Buka folder" data-act="open-path" data-path="${esc(s.defaultDestination)}">${I("ext", "s")}</button></div>
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Tool eksternal <span class="muted" style="font-weight:400;font-size:12px">opsional</span></h3>
      <p class="d">Hanya PostgreSQL yang membutuhkan <span class="mono">pg_dump</span>.</p>
      ${toolField("mysqldumpPath", "mysqldump", s.mysqldumpPath, tools.mysqldump)}
      ${toolField("pgDumpPath", "pg_dump", s.pgDumpPath, tools.pg_dump)}
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Tampilan</h3>
      <div class="opt"><div class="grow"><div class="t">Tema</div></div>
        <div class="seg">${[
          ["system", "Sistem"],
          ["light", "Terang"],
          ["dark", "Gelap"],
        ]
          .map(([v, l]) => `<button class="${(s.theme || "system") === v ? "on" : ""}" data-act="set-val" data-key="theme" data-v="${v}">${l}</button>`)
          .join("")}</div></div>
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Pindah komputer</h3>
      <div class="opt"><div class="grow"><div class="t">Simpan pengaturan</div><div class="s">Semua jadwal, koneksi, dan password dalam satu file terkunci.</div></div>
        <button class="btn sm" data-act="settings-export">Simpan…</button></div>
      <div class="opt"><div class="grow"><div class="t">Pulihkan pengaturan</div></div>
        <button class="btn sm" data-act="settings-import">Buka file…</button></div>
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Tentang</h3>
      ${updateRows(s)}
      <div class="opt"><div class="grow"><div class="t">Data aplikasi</div><div class="s"><span class="mono sel">${esc(S.snap.dataDir)}</span></div></div>
        <button class="btn sm" data-act="open-path" data-path="${esc(S.snap.dataDir)}">Buka folder</button></div>
      <div class="opt"><div class="grow"><div class="t">Tur pengenalan</div></div>
        <button class="btn sm" data-act="tour">${I("compass", "xs")}Mulai tur</button></div>
      ${settings().checklistHidden ? `<div class="opt"><div class="grow"><div class="t">Panduan Mulai cepat</div></div><button class="btn sm" data-act="qs-show">Tampilkan</button></div>` : ""}
      <div class="opt"><div class="grow"><div class="t">Keluar sepenuhnya</div><div class="s">Backup terjadwal ikut berhenti, kecuali Service Windows terpasang.</div></div>
        <button class="btn sm danger" data-act="quit-app">${I("power", "xs")}Keluar</button></div>
    </div></div>`
  );
}

// Versi, status update, cek otomatis, dan sumber update (bagian "Tentang").
function updateRows(s) {
  const u = S.update || { phase: "idle" };
  const v = u.info && u.info.version;
  const checked = u.checkedAt ? ` · diperiksa ${rel(u.checkedAt)}` : "";
  const status = {
    idle: `<span class="muted">Belum diperiksa</span>`,
    checking: `<span class="muted"><span class="spin upd-spin"></span>Memeriksa update…</span>`,
    latest: `<span class="upd-ok">${I("ok", "xs")}Versi terbaru${checked}</span>`,
    available: `<span class="upd-new">${I("download", "xs")}Versi v${esc(v)} tersedia${checked}</span>`,
    downloading: `<span class="upd-new">${I("download", "xs")}Mengunduh v${esc(v)}…</span>`,
    ready: `<span class="upd-new">${I("sparkle", "xs")}v${esc(v)} siap dipasang</span>`,
    installing: `<span class="muted"><span class="spin upd-spin"></span>Memasang update…</span>`,
    error: `<span class="upd-err">${I("alert", "xs")}${esc(u.error || "Gagal memeriksa update")}</span>`,
  }[u.phase];
  const hasUpdate = ["available", "downloading", "ready"].includes(u.phase);
  const btn = hasUpdate
    ? `<button class="btn sm pri" data-act="update-open">${I("sparkle", "xs")}Lihat update</button>`
    : `<button class="btn sm" data-act="update-check" ${u.phase === "checking" || u.phase === "installing" ? "disabled" : ""}>${I("refresh", "xs")}Periksa update</button>`;
  return `
    <div class="opt upd-row"><div class="upd-logo"><img src="../../assets/logo.svg" alt=""/></div>
      <div class="grow"><div class="t">Baseup <span class="muted num">v${esc(S.snap.version)}</span></div><div class="s">${status}</div></div>${btn}</div>
    ${opt("autoUpdateCheck", "Periksa update otomatis", "", s.autoUpdateCheck !== false)}
    <div class="field" style="margin:10px 0 4px"><label>Sumber update</label>
      <input class="input mono" data-act="set-update-source" value="${esc(s.updateSource || "")}" placeholder="${esc(u.source || "github:pemilik/repo")}"/>
      <div class="hint">Kosongkan untuk memakai bawaan.</div></div>`;
}

function toolField(key, name, val, detected) {
  return `<div class="field"><label class="mono">${name}</label>
    <div class="ig"><input class="input mono" placeholder="${detected ? esc(detected) : "Deteksi otomatis"}" value="${esc(val)}" data-act="set-tool" data-key="${key}"/><button class="btn" data-act="tool-browse" data-key="${key}" data-name="${name}">Pilih…</button></div>
    <div class="hint">${detected ? `<span style="color:var(--green)">●</span> Terdeteksi: <span class="mono">${esc(detected)}</span>` : S.tools ? `<span style="color:var(--amber)">●</span> Belum ditemukan di komputer ini.` : "Memeriksa…"}</div></div>`;
}

Object.assign(ACTIONS, {
  "settings-export": () => openExportModal(),
  "settings-import": () => openImportModal(),
  async "update-check"() {
    const u = await api.checkUpdate();
    if (u.phase === "available" || u.phase === "ready") openUpdateModal();
    else if (u.phase === "latest") toast(`Baseup v${u.current} sudah versi terbaru`);
    else if (u.phase === "error") toast(u.error, "err");
  },
  "update-open": () => openUpdateModal(),
  "lock-now": () => api.lockNow(),
  "pw-set": () => openPasswordModal("set"),
  "pw-change": () => openPasswordModal("change"),
  "pw-remove": () => openPasswordModal("remove"),
  async "qs-show"() {
    await api.saveSettings({ checklistHidden: false });
    refresh();
  },
  async "set-val"(el) {
    await api.saveSettings({ [el.dataset.key]: el.dataset.v });
    refresh();
  },
  async "pick-default-dest"() {
    const p = await api.pickFolder(settings().defaultDestination);
    if (p) {
      await api.saveSettings({ defaultDestination: p });
      toast("Folder default disimpan");
      refresh();
    }
  },
  async "tool-browse"(el) {
    const p = await api.pickFile({ title: `Pilih ${el.dataset.name}`, filters: [{ name: "Program", extensions: ["exe"] }] });
    if (p) {
      await api.saveSettings({ [el.dataset.key]: p });
      loadSettingsExtras();
    }
  },
  async "svc-install"() {
    const ok = await confirmBox({
      title: "Pasang Service Windows?",
      message:
        "Baseup didaftarkan sebagai layanan sistem (akun SYSTEM) yang berjalan sejak komputer menyala. Windows akan meminta izin Administrator.<br><br><span class='muted'>Akun SYSTEM tidak bisa membaca drive jaringan yang di-map (mis. Z:). Gunakan path UNC seperti \\\\server\\folder.</span>",
      okText: "Pasang",
    });
    if (!ok) return;
    toast("Menunggu izin Administrator…", "info");
    const r = await api.installService();
    toast(r.ok ? "Service terpasang & berjalan" : r.error, r.ok ? "ok" : "err");
    loadSettingsExtras();
  },
  async "svc-uninstall"() {
    if (
      !(await confirmBox({
        title: "Kembali ke mode tray?",
        message: "Service Windows dicopot dan proses agent dihentikan. Jadwal langsung diambil alih oleh aplikasi ini di system tray. Windows akan meminta izin Administrator.",
        okText: "Beralih ke tray",
      }))
    )
      return;
    toast("Menunggu izin Administrator…", "info");
    const r = await api.uninstallService();
    toast(r.ok ? "Sekarang berjalan dalam mode tray" : r.error, r.ok ? "ok" : "err");
    await refresh();
    loadSettingsExtras();
  },
  async "svc-restart"() {
    const r = await api.restartService();
    toast(r.ok ? "Service di-restart" : r.error, r.ok ? "ok" : "err");
    loadSettingsExtras();
  },
  async "quit-app"() {
    if (await confirmBox({ title: "Keluar dari Baseup?", message: "Tanpa Service Windows, backup terjadwal berhenti sampai Baseup dibuka lagi.", okText: "Keluar", danger: true })) api.quit();
  },
});

Object.assign(CHANGE_FN, {
  async "set-update-source"(el) {
    await api.saveSettings({ updateSource: el.value.trim() });
    toast("Sumber update disimpan");
    refresh();
  },
  async "set-toggle"(el) {
    await api.saveSettings({ [el.dataset.key]: el.checked });
    toast("Pengaturan disimpan");
    refresh();
  },
  async "set-health"(el) {
    await api.saveSettings({ healthIntervalMin: Number(el.value) });
    toast("Pengaturan disimpan");
    refresh();
  },
  async "set-dest"(el) {
    await api.saveSettings({ defaultDestination: el.value.trim() });
    toast("Folder default disimpan");
    refresh();
  },
  async "set-tool"(el) {
    await api.saveSettings({ [el.dataset.key]: el.value.trim() });
    loadSettingsExtras();
  },
});
