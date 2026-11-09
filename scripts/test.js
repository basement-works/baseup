"use strict";
// Menjalankan uji otomatis dengan Node bawaan Electron, agar versi Node (dan
// modul seperti node:sqlite) sama persis dengan yang dipakai aplikasi.
//   pnpm test        -> uji unit & integrasi (test/*.test.js)
//   pnpm test:ui     -> uji asap tampilan di jendela Electron tersembunyi
const { spawnSync } = require("child_process");
const path = require("path");
const electron = require("electron"); // dari Node biasa, berisi path electron.exe

const root = path.join(__dirname, "..");
const ui = process.argv.includes("--ui");
const args = ui ? [path.join(root, "test", "ui", "smoke.js")] : ["--test", "--test-reporter=spec", "test/*.test.js"];
const env = { ...process.env };
if (ui) delete env.ELECTRON_RUN_AS_NODE;
else env.ELECTRON_RUN_AS_NODE = "1";

const r = spawnSync(electron, args, { cwd: root, env, stdio: "inherit" });
process.exit(r.status === null ? 1 : r.status);
