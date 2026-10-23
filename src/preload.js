'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = async (name, arg) => {
  const r = await ipcRenderer.invoke(name, arg);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

const names = [
  'snapshot', 'history', 'clearHistory',
  'saveConnection', 'deleteConnection', 'testConnection', 'listDatabases',
  'saveJob', 'deleteJob', 'setJobEnabled', 'runJob', 'cancelJob',
  'saveSettings', 'detectTools', 'pickFolder', 'pickFile', 'openPath', 'showItem', 'fileExists',
  'serviceStatus', 'installService', 'uninstallService', 'restartService', 'quit',
];

const api = {};
for (const n of names) api[n] = (arg) => call(n, arg);
api.onHistoryUpdated = (cb) => ipcRenderer.on('history-updated', cb);

contextBridge.exposeInMainWorld('api', api);
