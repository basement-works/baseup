"use strict";
// Pengaturan aplikasi & deteksi tool eksternal.
const { nativeTheme } = require("electron");
const store = require("../../core/store");
const { findTool } = require("../../core/tools");
const { applyLoginItem } = require("../autostart");

function saveSettings(partial) {
  const cfg = store.loadConfig();
  cfg.settings = { ...cfg.settings, ...partial };
  store.saveConfig(cfg);
  if ("startWithWindows" in partial) applyLoginItem(partial.startWithWindows);
  if ("theme" in partial) nativeTheme.themeSource = partial.theme;
  return cfg.settings;
}

module.exports = {
  saveSettings,
  detectTools() {
    const s = store.loadConfig().settings;
    return { mysqldump: findTool("mysqldump", s.mysqldumpPath), pg_dump: findTool("pg_dump", s.pgDumpPath) };
  },
};
