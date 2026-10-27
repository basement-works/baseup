"use strict";
const { contextBridge, ipcRenderer } = require("electron");

const call = async (name, arg) => {
  const r = await ipcRenderer.invoke(name, arg);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

const names = [
  "snapshot", "history", "clearHistory", "events", "clearEvents", "checkHealth",
  "saveConnection", "deleteConnection", "testConnection", "listDatabases",
  "saveJob", "deleteJob", "setJobEnabled", "runJob", "cancelJob", "scanFolder",
  "saveTarget", "deleteTarget", "testTarget", "browse", "makeFolder", "copyText", "saveTextFile", "clearCaches",
  "saveSettings", "setTitleBar", "detectTools", "pickFolder", "pickFolders", "pickFile", "openPath", "showItem",
  "serviceStatus", "installService", "uninstallService", "restartService", "quit",
];

const api = {};
for (const n of names) api[n] = (arg) => call(n, arg);
api.on = (channel, cb) => {
  if (["history-updated", "events-updated", "open-event"].includes(channel)) ipcRenderer.on(channel, (_e, payload) => cb(payload));
};

contextBridge.exposeInMainWorld("api", api);
