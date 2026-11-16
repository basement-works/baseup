"use strict";
// Jembatan aman renderer <-> proses utama. window.api.<nama>(arg) memanggil handler
// IPC dengan nama yang sama; daftar nama diambil dari proses utama (src/main/ipc).
const { contextBridge, ipcRenderer } = require("electron");

<<<<<<< HEAD
const EVENTS = ["history-updated", "events-updated", "open-event", "lock-changed", "restore-progress", "update-status"];
=======
const EVENTS = ["history-updated", "events-updated", "open-event", "lock-changed", "restore-progress", "update-progress"];
>>>>>>> 066a4d287808e122fae188ccc3eff6885bc9ae55

const call = async (name, arg) => {
  const r = await ipcRenderer.invoke(name, arg);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

const api = {};
for (const name of ipcRenderer.sendSync("baseup:handlers")) api[name] = (arg) => call(name, arg);
api.on = (channel, cb) => {
  if (EVENTS.includes(channel)) ipcRenderer.on(channel, (_e, payload) => cb(payload));
};

contextBridge.exposeInMainWorld("api", api);
