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

// Pembaruan aplikasi (baris di kartu Tentang). Alurnya manual: periksa →
// unduh → pasang. Proses utama mengirim kemajuan lewat event "update-progress";
// render dibatasi 120 ms agar tetap halus (pola yang sama dengan restore-progress).
const upd = { state: "idle", version: null, percent: 0, error: "" };
let updPaint = 0;
api.on("update-progress", (p) => {
  if (p.error) {
    upd.state = "idle";
    upd.error = p.error;
  } else if (p.phase === "ready") {
    upd.state = "ready";
    upd.percent = 100;
    upd.error = "";
  } else {
    upd.state = "downloading";
    upd.percent = Math.max(0, Math.min(100, Number(p.percent) || 0));
    upd.error = "";
  }
  if (S.page !== "settings") return;
  const now = Date.now();
  if (upd.state === "ready" || now - updPaint > 120) {
    updPaint = now;
    render();
  }
});

const opt = (key, t, s, on) => `<div class="opt"><div class="grow"><div class="t">${t}</div><div class="s">${s}</div></div><label class="sw"><input type="checkbox" data-act="set-toggle" data-key="${key}" ${on ? "checked" : ""}/><span></span></label></div>`;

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
    head("Pengaturan", "Atur cara Baseup berjalan, notifikasi, dan tampilan.") +
    `<div class="card set"><div class="card-b">
      <h3>Layanan latar belakang</h3>
      <p class="d">Scheduler berjalan terpisah dari jendela, jadi menutup jendela tidak menghentikan backup. Hanya satu mode yang aktif pada satu waktu.</p>
      <div class="modes">
        <div class="mode ${trayOn ? "on" : ""}"><div class="h">${I("layers", "s")}Mode tray${trayOn ? `<span class="badge success">Aktif</span>` : ""}</div>
          <p>Berjalan di system tray dan otomatis aktif saat login Windows. Cocok untuk PC/laptop.</p>${trayBtn}</div>
        <div class="mode ${agentOn ? "on" : ""}"><div class="h">${I("shield", "s")}Service Windows${agentOn ? `<span class="badge success">Aktif</span>` : svcInstalled ? `<span class="badge warning">Tidak berjalan</span>` : ""}</div>
          <p>Berjalan sejak komputer menyala, tanpa login, walau aplikasi ditutup. Cocok untuk server.</p>${svcBtns}</div>
      </div>
      ${agentOn ? `<div class="callout info" style="margin-bottom:12px">${I("info", "s")}<div class="grow">Service berjalan sebagai akun <b>SYSTEM</b>. Untuk menyimpan ke folder di server lain, gunakan <b>Lokasi simpan</b> tipe Network share dengan username & password server.</div></div>` : ""}
      ${opt("startWithWindows", "Jalankan saat Windows login", "Baseup aktif di system tray setiap kali Anda masuk.", s.startWithWindows)}
      ${opt("closeToTray", "Tombol × menyembunyikan ke tray", "Matikan jika ingin × benar-benar keluar (jadwal berhenti, kecuali service terpasang).", s.closeToTray)}
      ${opt("catchUpMissed", "Jalankan backup yang terlewat", "Jika komputer mati saat jadwal tiba, backup dijalankan begitu Baseup aktif kembali.", s.catchUpMissed)}
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Keamanan</h3>
      <p class="d">Minta password setiap kali Baseup dibuka, termasuk saat dibuka lagi dari tray. Backup terjadwal tetap berjalan selama aplikasi terkunci.</p>
      <div class="opt"><div class="grow"><div class="t">Password aplikasi</div><div class="s">${S.snap.passwordEnabled ? "Aktif. Aplikasi juga terkunci saat Windows dikunci." : "Belum aktif. Siapa pun yang memakai komputer ini bisa membuka Baseup."}</div></div>
        ${
          S.snap.passwordEnabled
            ? `<div class="ig"><button class="btn sm" data-act="lock-now">${I("lock", "xs")}Kunci sekarang</button><button class="btn sm" data-act="pw-change">Ganti</button><button class="btn sm danger" data-act="pw-remove">Matikan</button></div>`
            : `<button class="btn sm pri" data-act="pw-set">${I("lock", "xs")}Buat password</button>`
        }</div>
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Notifikasi</h3>
      <p class="d">Notifikasi Windows saat backup selesai, gagal, atau saat koneksi/folder bermasalah.</p>
      <div class="opt"><div class="grow"><div class="t">Tampilkan notifikasi</div><div class="s">Semua event tetap tercatat di ikon lonceng.</div></div>
        <div class="seg">${[
          ["all", "Semua"],
          ["failure", "Hanya masalah"],
          ["none", "Mati"],
        ]
          .map(([v, l]) => `<button class="${s.notify === v ? "on" : ""}" data-act="set-val" data-key="notify" data-v="${v}">${l}</button>`)
          .join("")}</div></div>
      <div class="opt"><div class="grow"><div class="t">Pemeriksaan koneksi & folder</div><div class="s">Cek berkala apakah database bisa dihubungi dan folder bisa diakses, lalu beri tahu bila bermasalah.</div></div>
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
      <h3>Penyimpanan default</h3>
      <p class="d">Folder tujuan awal untuk jadwal baru.</p>
      <div class="ig"><input class="input mono" value="${esc(s.defaultDestination)}" data-act="set-dest"/><button class="btn" data-act="pick-default-dest">Pilih…</button><button class="btn icon" title="Buka folder" data-act="open-path" data-path="${esc(s.defaultDestination)}">${I("ext", "s")}</button></div>
    </div></div>

    <div class="card set"><div class="card-b">
      <h3>Tool eksternal <span class="muted" style="font-weight:400;font-size:12px">opsional</span></h3>
      <p class="d">MySQL/MariaDB dan SQLite tidak butuh tool tambahan. <span class="mono">mysqldump</span> hanya dipakai bila dipilih di jadwal; PostgreSQL butuh <span class="mono">pg_dump</span>.</p>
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
      <h3>Tentang</h3>
      ${updateRows(s)}
      <div class="opt"><div class="grow"><div class="t">Data aplikasi</div><div class="s">Dibuat oleh <b>basement.</b> · <span class="mono sel">${esc(S.snap.dataDir)}</span></div></div>
        <button class="btn sm" data-act="open-path" data-path="${esc(S.snap.dataDir)}">Buka folder data</button></div>
      ${updateRow()}
      <div class="opt"><div class="grow"><div class="t">Tur pengenalan</div><div class="s">Penjelasan singkat fungsi setiap menu dan langkah pemakaiannya.</div></div>
        <button class="btn sm" data-act="tour">${I("compass", "xs")}Mulai tur</button></div>
      ${settings().checklistHidden ? `<div class="opt"><div class="grow"><div class="t">Checklist Mulai cepat</div><div class="s">Tampilkan lagi panduan langkah awal di Ringkasan.</div></div><button class="btn sm" data-act="qs-show">Tampilkan</button></div>` : ""}
      <div class="opt"><div class="grow"><div class="t">Keluar sepenuhnya</div><div class="s">Menghentikan aplikasi & scheduler di aplikasi ini. Service Windows (bila terpasang) tetap berjalan.</div></div>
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
    ${opt("autoUpdateCheck", "Periksa update otomatis", "Saat Baseup dibuka dan setiap 12 jam. Update hanya dipasang setelah Anda setuju.", s.autoUpdateCheck !== false)}
    <div class="field" style="margin:10px 0 4px"><label>Sumber update</label>
      <input class="input mono" data-act="set-update-source" value="${esc(s.updateSource || "")}" placeholder="${esc(u.source || "github:pemilik/repo")}"/>
      <div class="hint">Kosongkan untuk memakai bawaan. Bisa <span class="mono">github:pemilik/repo</span>, URL folder berisi <span class="mono">latest.yml</span>, atau folder jaringan seperti <span class="mono">\\\\server\\update</span>.</div></div>`;
}

function toolField(key, name, val, detected) {
  return `<div class="field"><label class="mono">${name}</label>
    <div class="ig"><input class="input mono" placeholder="${detected ? esc(detected) : "Deteksi otomatis"}" value="${esc(val)}" data-act="set-tool" data-key="${key}"/><button class="btn" data-act="tool-browse" data-key="${key}" data-name="${name}">Pilih…</button></div>
    <div class="hint">${detected ? `<span style="color:var(--green)">●</span> Terdeteksi: <span class="mono">${esc(detected)}</span>` : S.tools ? `<span style="color:var(--amber)">●</span> Belum ditemukan di komputer ini.` : "Memeriksa…"}</div></div>`;
}

// Baris "Pembaruan aplikasi" di kartu Tentang; tampilannya mengikuti upd.state.
function updateRow() {
  const spin = `<span class="muted"><span class="spin" style="width:12px;height:12px;vertical-align:-2px"></span> `;
  let sub;
  let bar = "";
  let btn = `<button class="btn sm" data-act="upd-check">${I("refresh", "xs")}Periksa pembaruan</button>`;
  if (upd.state === "checking") {
    sub = `${spin}Memeriksa pembaruan…</span>`;
    btn = "";
  } else if (upd.state === "available") {
    sub = `Versi <b>v${esc(upd.version)}</b> tersedia — yang terpasang v${esc(S.snap.version)}.`;
    btn = `<button class="btn sm pri" data-act="upd-download">${I("download", "xs")}Unduh v${esc(upd.version)}</button>`;
  } else if (upd.state === "downloading") {
    sub = `Mengunduh v${esc(upd.version)} — ${Math.round(upd.percent)}%`;
    bar = `<div class="bar" style="margin-top:8px"><i style="width:${upd.percent}%"></i></div>`;
    btn = "";
  } else if (upd.state === "ready") {
    sub = `v${esc(upd.version)} sudah terunduh. Pasang untuk memperbarui Baseup.`;
    btn = `<button class="btn sm pri" data-act="upd-install">${I("zap", "xs")}Pasang &amp; mulai ulang</button>`;
  } else if (upd.state === "installing") {
    sub = `${spin}Menutup aplikasi & memasang v${esc(upd.version)}…</span>`;
    btn = "";
  } else if (upd.state === "uptodate") {
    sub = `Baseup v${esc(S.snap.version)} adalah versi terbaru.`;
    btn = `<button class="btn sm" data-act="upd-check">${I("refresh", "xs")}Periksa lagi</button>`;
  } else {
    sub = upd.error ? `<span style="color:var(--red)">${esc(upd.error)}</span>` : "Periksa versi baru, unduh, lalu pasang dari sini.";
  }
  return `<div class="opt"><div class="grow"><div class="t">Pembaruan aplikasi</div><div class="s">${sub}</div>${bar}</div>${btn}</div>`;
}

Object.assign(ACTIONS, {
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
  async "upd-check"() {
    if (upd.state === "checking" || upd.state === "downloading") return;
    upd.state = "checking";
    upd.error = "";
    render();
    try {
      const r = await api.checkUpdate();
      upd.version = r.version;
      if (r.available) {
        upd.state = "available";
        toast(`Versi baru tersedia: v${r.version}`);
      } else {
        upd.state = "uptodate";
      }
    } catch (e) {
      upd.state = "idle";
      upd.error = e.message;
    }
    render();
  },
  async "upd-download"() {
    if (upd.state !== "available") return;
    upd.state = "downloading";
    upd.percent = 0;
    render();
    try {
      await api.downloadUpdate(); // transisi ke "ready" datang lewat update-progress
    } catch (e) {
      upd.state = "idle";
      upd.error = e.message;
      render();
    }
  },
  async "upd-install"() {
    if (upd.state !== "ready") return;
    if (
      !(
        await confirmBox({
          title: "Pasang pembaruan?",
          message: `Baseup ditutup, lalu v${esc(upd.version)} dipasang dan aplikasi dibuka kembali otomatis. Service Windows (bila terpasang) dijeda sebentar dan diaktifkan lagi setelah selesai. Windows mungkin meminta izin Administrator.`,
          okText: "Pasang & mulai ulang",
        })
      )
    )
      return;
    upd.state = "installing";
    render();
    try {
      await api.installUpdate(); // aplikasi ditutup oleh installer; balasan tak selalu datang
    } catch (e) {
      upd.state = "ready";
      toast(e.message, "err");
      render();
    }
  },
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
    if (await confirmBox({ title: "Keluar dari Baseup?", message: "Scheduler di aplikasi ini berhenti. Tanpa Service Windows, backup terjadwal tidak berjalan sampai Baseup dibuka lagi.", okText: "Keluar", danger: true })) api.quit();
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
