"use strict";
// Uji asap tampilan: menjalankan aplikasi sungguhan (jendela tersembunyi, folder data
// sementara), membuka setiap halaman, dialog, wizard, tur, restore, dan layar kunci.
// Gagal bila ada langkah yang melempar error atau ada error di konsol renderer.
// Jalankan: pnpm test:ui
const fs = require("fs");
const os = require("os");
const path = require("path");

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "baseup-ui-"));
process.env.BASEUP_DATA_DIR = path.join(DIR, "data");
const { app, BrowserWindow } = require("electron");
app.setPath("userData", path.join(DIR, "userdata"));

// ---------- Data awal: SQLite + folder + satu jadwal terenkripsi ----------
const store = require("../../src/core/store");
const { DatabaseSync } = require("node:sqlite");
const dbf = path.join(DIR, "toko.db");
const db = new DatabaseSync(dbf);
db.exec("CREATE TABLE produk(id INTEGER PRIMARY KEY, nama TEXT); INSERT INTO produk(nama) VALUES ('Kopi'),('Teh');");
db.close();
const web = path.join(DIR, "web");
fs.mkdirSync(web);
fs.writeFileSync(path.join(web, "index.php"), "<?php echo 1;");
const cfg = store.loadConfig();
// sumber update palsu: folder berisi latest.yml versi 99.0.0 + "installer"
const feed = path.join(DIR, "update-feed");
fs.mkdirSync(feed);
const fakeInstaller = Buffer.from("installer palsu untuk uji ".repeat(4000));
fs.writeFileSync(path.join(feed, "Baseup-99.0.0.exe"), fakeInstaller);
const sha = require("crypto").createHash("sha512").update(fakeInstaller).digest("base64");
fs.writeFileSync(path.join(feed, "latest.yml"), `version: 99.0.0
files:
  - url: Baseup-99.0.0.exe
    sha512: ${sha}
    size: ${fakeInstaller.length}
path: Baseup-99.0.0.exe
sha512: ${sha}
releaseDate: '2026-11-12T00:00:00.000Z'
releaseNotes: |
  - Uji catatan rilis
`);
Object.assign(cfg.settings, { tourDone: true, defaultDestination: path.join(DIR, "out"), healthIntervalMin: 0, autoUpdateCheck: false, updateSource: feed });
cfg.connections = [{ id: "c1", type: "sqlite", name: "Toko", path: dbf }];
cfg.jobs = [
  { id: "j1", kind: "database", name: "Toko harian", enabled: false, connectionId: "c1", databases: { mode: "all" }, schedule: { type: "daily", times: ["02:00"] }, destination: path.join(DIR, "out"), options: {}, retention: { mode: "none" }, encryption: { enabled: true, password: store.encrypt("kunci-toko-123") } },
  { id: "j2", kind: "files", name: "Web", enabled: false, sources: [web], excludes: [], mode: "zip", schedule: { type: "daily", times: ["03:00"] }, destination: path.join(DIR, "out"), options: {}, retention: { mode: "count", value: 3 } },
];
store.saveConfig(cfg);

require("../../src/main.js");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const failures = [];
const consoleErrors = [];

app.whenReady().then(async () => {
  await wait(2500);
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.on("console-message", (e) => {
    if (e.level === "error") consoleErrors.push(e.message);
  });
  const js = (code) => win.webContents.executeJavaScript(code);
  const until = async (code, ms = 15000) => {
    for (const end = Date.now() + ms; Date.now() < end; await wait(200)) if (await js(code)) return true;
    throw new Error(`tidak terpenuhi: ${code}`);
  };
  const step = async (name, fn) => {
    try {
      await fn();
      console.log(`✔ ${name}`);
    } catch (e) {
      failures.push(`${name}: ${e.message}`);
      console.log(`✖ ${name}: ${e.message}`);
    }
  };
  const click = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error("tidak ada: "+${JSON.stringify(sel)});e.click()})()`);
  const closeModals = () => js(`while (topModal()) closeModal(); render()`);

  await step("aplikasi terbuka dengan data", () => until(`!!S.snap && cfg().jobs.length === 2`));

  for (const page of ["overview", "db", "files", "connections", "targets", "history", "settings"]) {
    await step(`halaman ${page}`, async () => {
      await js(`go(${JSON.stringify(page)})`);
      await until(`document.querySelector("#content .page") && document.querySelector("#content .page").dataset.key === ${JSON.stringify(page)}`);
      // setiap tombol/kontrol di halaman harus punya handler (ACTIONS atau CHANGE_FN)
      const orphan = await js(`[...document.querySelectorAll(".app [data-act]")].map((e) => e.dataset.act).filter((a) => !ACTIONS[a] && !CHANGE_FN[a])`);
      if (orphan.length) throw new Error(`aksi tanpa handler: ${[...new Set(orphan)].join(", ")}`);
    });
  }

  await step("dialog koneksi (3 tipe)", async () => {
    await js(`openConnModal(null)`);
    for (const t of ["postgres", "sqlite", "mysql"]) await click(`[data-act="cn-type"][data-v="${t}"]`);
    await closeModals();
  });

  await step("dialog lokasi simpan (5 tipe)", async () => {
    await js(`go("targets")`);
    await click(`[data-act="new-target"]`);
    for (const t of ["sftp", "s3", "gdrive", "onedrive", "smb"]) await click(`[data-act="tg-type"][data-v="${t}"]`);
    await closeModals();
  });

  await step("wizard database: semua langkah, enkripsi tampil", async () => {
    await js(`openDbWizard(cfg().jobs[0])`);
    await js(`(()=>{const m=topModal();m.state.maxStep=3;for(const s of [0,1,2,3]){m.state.step=s;render();}m.state.step=2;render()})()`);
    await until(`!!document.getElementById("wz-encpw")`);
    await closeModals();
  });

  await step("wizard folder: semua langkah", async () => {
    await js(`openFilesWizard(cfg().jobs[1])`);
    await js(`(()=>{const m=topModal();m.state.maxStep=3;for(const s of [0,1,2,3]){m.state.step=s;render();}})()`);
    await closeModals();
  });

  await step("backup terenkripsi lewat aplikasi", async () => {
    await js(`api.runJob("j1")`);
    await until(`S.history.some((h) => h.jobId === "j1" && h.status === "success")`, 30000);
  });

  await step("restore dari Riwayat ke file baru", async () => {
    await js(`go("history")`);
    await click(`[data-act="hist-row"]`);
    await click(`[data-act="restore"]`);
    await until(`!!document.querySelector('[data-act="rs-go"]')`);
    await click(`[data-act="rs-mode"][data-v="overwrite"]`);
    if (!(await js(`document.querySelector('[data-act="rs-go"]').disabled`))) throw new Error("tombol timpa harus terkunci sebelum konfirmasi");
    await click(`[data-act="rs-mode"][data-v="new"]`);
    await click(`[data-act="rs-go"]`);
    await until(`!!(topModal() && topModal().state.result)`, 30000);
    await closeModals();
  });

  // Dialog file bawaan Windows diganti jawaban tetap; sisanya berjalan sungguhan.
  const { dialog } = require("electron");
  const settingsFile = path.join(DIR, "pindah.baseup");
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: settingsFile });
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [settingsFile] });
  const type = (sel, v) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error("tidak ada: "+${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event("input",{bubbles:true}))})()`);
  const shot = async (name) => {
    if (!process.env.SHOTS) return;
    win.webContents.invalidate();
    await wait(700);
    fs.writeFileSync(path.join(process.env.SHOTS, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };

  await step("restore dari file pilihan tanpa riwayat", async () => {
    await js(`api.clearHistory().then(loadHistory)`);
    await js(`go("history")`);
    await shot("riwayat-kosong");
    await click(`[data-act="restore-file"]`);
    await type("#br-path", path.join(DIR, "out", "toko"));
    await js(`topModal().actions["br-go"]()`);
    await until(`!!document.querySelector('[data-act="br-file"]')`);
    await shot("pilih-file");
    await click(`[data-act="br-file"]`);
    await until(`!!document.querySelector('[data-act="rs-go"]')`);
    // password jadwal cocok, jadi tidak ditanya lagi; jenis SQLite dikenali
    if (await js(`!!document.getElementById("rs-pw")`)) throw new Error("password tidak perlu ditanyakan");
    await shot("restore-file");
    await click(`[data-act="rs-go"]`);
    await until(`!!(topModal() && topModal().state.result)`, 30000);
    await closeModals();
    const r = new DatabaseSync(path.join(DIR, "out", "toko.db"), { readOnly: true });
    const n = r.prepare("SELECT COUNT(*) n FROM produk").get().n;
    r.close();
    if (n !== 2) throw new Error(`isi hasil restore salah: ${n}`);
  });

  await step("restore MySQL di PC tanpa koneksi: diminta menghubungkan server", async () => {
    fs.writeFileSync(path.join(DIR, "out", "gudang.sql"), "-- MySQL dump 10.13\n");
    await js(`api.inspectBackup({ targetId: null, path: ${JSON.stringify(path.join(DIR, "out", "gudang.sql"))} }).then((r) => openRestoreDialog(r.info, { source: { targetId: null, path: r.info.path } }))`);
    if (!(await js(`document.querySelector('[data-act="rs-go"]').disabled`))) throw new Error("restore harus menunggu koneksi");
    await shot("restore-tanpa-koneksi");
    await click(`[data-act="rs-conn"]`);
    await until(`topModal().state.d && topModal().state.d.type === "mysql"`);
    await click(`[data-bind="d.ssl"]`);
    await shot("koneksi-ssl");
    await closeModals();
  });

  await step("pindah komputer: simpan pengaturan lalu pulihkan", async () => {
    await js(`go("settings")`);
    await click(`[data-act="settings-export"]`);
    await type("#tr-pw", "kunci-pindah-1");
    await type("#tr-again", "kunci-pindah-1");
    await shot("simpan-pengaturan");
    await click(`[data-act="tr-save"]`);
    await until(`!topModal()`);
    await js(`api.deleteJob("j2").then(refresh)`);
    await until(`cfg().jobs.length === 1`);
    await click(`[data-act="settings-import"]`);
    await until(`!!document.getElementById("tr-pw")`);
    await type("#tr-pw", "salah-salah");
    await click(`[data-act="tr-open"]`);
    await until(`/Password salah/.test(topModal().state.error)`);
    await type("#tr-pw", "kunci-pindah-1");
    await click(`[data-act="tr-open"]`);
    await until(`!!topModal().state.info`);
    await shot("pulihkan-pengaturan");
    await click(`[data-act="tr-apply"]`);
    await until(`!topModal() && cfg().jobs.length === 2`);
  });

  if (process.env.SHOTS) {
    for (const theme of ["dark", "light"]) {
      await js(`api.saveSettings({ theme: "${theme}" }).then(refresh)`);
      for (const p of ["overview", "db", "connections", "targets", "history", "settings"]) {
        await js(`go("${p}")`);
        await shot(`${theme}-${p}`);
      }
    }
    await js(`api.saveSettings({ theme: "dark" }).then(refresh)`);
    await js(`(()=>{openDbWizard(cfg().jobs[0]);const m=topModal();m.state.maxStep=3;m.state.step=2;render()})()`);
    await shot("wizard-simpan");
    await closeModals();
    await js(`(()=>{const e=[...document.querySelectorAll(".set h3")].find((x)=>x.textContent==="Pindah komputer");e.scrollIntoView()})()`);
    await shot("kartu-pindah");
    await js(`openTargetModal({ id: "x", type: "sftp", name: "VPS", host: "vps.toko.id", port: 22, user: "backup" }, null, { ok: false, hostKeyChanged: true, error: "Identitas server vps.toko.id berubah, jadi Baseup berhenti sebelum mengirim password. Ini wajar bila server baru dipasang ulang. Bila tidak, tanyakan dulu ke pengelola server." })`);
    await shot("server-berubah");
    await closeModals();
  }

  await step("tur pengenalan: maju sampai selesai", async () => {
    await js(`Tour.start()`);
    for (let i = 0; i < 9; i++) await click(`[data-tour="next"]`); // sambutan + 8 menu
    await click(`[data-tour="end"]`); // kartu penutup ditutup manual
    await until(`!document.querySelector(".tour")`);
  });

  await step("update: periksa, unduh terverifikasi, pil sidebar, pasang dinonaktifkan di development", async () => {
    await js(`go("settings")`);
    await click(`[data-act="update-check"]`);
    await until(`S.update && S.update.phase === "available" && !!document.querySelector('[data-act="upd-download"]')`);
    if (!(await js(`document.querySelector(".upd-notes").textContent.includes("Uji catatan rilis")`))) throw new Error("catatan rilis tidak tampil");
    if (!(await js(`!!document.querySelector(".upd-pill")`))) throw new Error("pil update tidak tampil");
    await click(`[data-act="upd-download"]`);
    await until(`S.update.phase === "ready"`);
    if (!(await js(`document.querySelector('[data-act="upd-install"]').disabled`))) throw new Error("tombol pasang harus nonaktif di mode development");
    await closeModals();
  });

  await step("password: buat, terkunci saat disembunyikan, buka, matikan", async () => {
    await js(`go("settings")`);
    await js(`openPasswordModal("set")`);
    await js(`(()=>{const m=topModal();m.state.next="rahasia-uji-1";m.state.again="rahasia-uji-1"})()`);
    await click(`[data-act="pw-save"]`);
    await until(`!topModal() && S.snap.passwordEnabled`);
    win.hide();
    await wait(1800);
    if ((await js(`api.snapshot().then(() => "terbaca").catch((e) => e.message)`)) !== "Aplikasi terkunci.") throw new Error("data masih bisa dibaca saat terkunci");
    win.show();
    await js(`(()=>{const i=document.getElementById("lock-pw");i.value="rahasia-uji-1";document.getElementById("lock-form").requestSubmit()})()`);
    await until(`document.getElementById("lock").hidden && !!S.snap`);
    await js(`openPasswordModal("remove")`);
    await js(`topModal().state.current="rahasia-uji-1"`);
    await click(`[data-act="pw-save"]`);
    await until(`!topModal() && !S.snap.passwordEnabled`);
  });

  if (consoleErrors.length) failures.push(...consoleErrors.map((m) => `console.error: ${m}`));
  console.log(failures.length ? `\n${failures.length} masalah:\n- ${failures.join("\n- ")}` : "\nSemua uji tampilan lolos.");
  try {
    fs.rmSync(DIR, { recursive: true, force: true });
  } catch {} // sebagian file masih dipegang aplikasi; sisa di folder temp tidak masalah
  app.exit(failures.length ? 1 : 0);
});
