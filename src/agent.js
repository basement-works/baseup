"use strict";
// Mode headless: menjalankan scheduler backup tanpa UI.
// Dipakai oleh Windows Service / Task Scheduler (`Baseup.exe --agent`)
// atau langsung lewat Node: `node src/agent.js`.
const fs = require("fs");
const { BackupEngine } = require("./core/engine");
const store = require("./core/store");

function runAgent() {
  const engine = new BackupEngine({ mode: "agent" });
  engine.start();
  const shutdown = async (why) => {
    store.log(why ? `Agent berhenti (${why})` : "Agent berhenti");
    await engine.stop();
    process.exit(0);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  // Pembaruan aplikasi: sebelum installer dijalankan, proses utama menandai
  // flag update-pending. Agent berhenti sendiri dengan exit 0 — dianggap sukses
  // oleh Task Scheduler, jadi task tidak di-restart di tengah instalasi (yang
  // akan mengunci file di Program Files). App versi baru mengaktifkan service
  // kembali setelah pembaruan selesai (lihat src/main.js).
  // Flag yang basi (>10 menit, mis. instalasi terhenti atau reboot sebelum
  // aplikasi baru sempat jalan) dibuang — tanpa ini task akan berulang
  // start → exit 0 tiap restart interval-nya.
  let stopping = false;
  setInterval(() => {
    if (stopping) return;
    const flag = store.readJson(store.P.updatePending, null);
    if (!flag) return;
    if (Date.now() - (flag.at || 0) > 10 * 60 * 1000) {
      try {
        fs.unlinkSync(store.P.updatePending);
      } catch {}
      store.log("Flag pembaruan basi dibuang, agent melanjutkan pekerjaan");
      return;
    }
    stopping = true;
    shutdown("pembaruan aplikasi");
  }, 2000);
  process.on("uncaughtException", (e) => store.log("uncaughtException", e));
  process.on("unhandledRejection", (e) => store.log("unhandledRejection", e));
  console.log(`Baseup agent berjalan. Folder data: ${store.DATA_DIR}`);
  return engine;
}

module.exports = { runAgent };

if (require.main === module) runAgent();
