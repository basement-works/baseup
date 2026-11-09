"use strict";
// Mode headless: menjalankan scheduler backup tanpa UI.
// Dipakai oleh Windows Service / Task Scheduler (`Baseup.exe --agent`)
// atau langsung lewat Node: `node src/agent.js`.
const { BackupEngine } = require("./core/engine");
const store = require("./core/store");

function runAgent() {
  const engine = new BackupEngine({ mode: "agent" });
  engine.start();
  const shutdown = async () => {
    store.log("Agent berhenti");
    await engine.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  process.on("uncaughtException", (e) => store.log("uncaughtException", e));
  process.on("unhandledRejection", (e) => store.log("unhandledRejection", e));
  console.log(`Baseup agent berjalan. Folder data: ${store.DATA_DIR}`);
  return engine;
}

module.exports = { runAgent };

if (require.main === module) runAgent();
