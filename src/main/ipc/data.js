"use strict";
// Data untuk tampilan: snapshot status, riwayat, event, pemeriksaan kesehatan.
const os = require("os");
const store = require("../../core/store");
const auth = require("../../core/auth");
const { state } = require("../state");
const { publicConfig } = require("../sanitize");
const pkg = require("../../../package.json");

module.exports = {
  snapshot() {
    return {
      config: publicConfig(store.loadConfig()),
      state: store.readJson(store.P.state, {}),
      status: store.readJson(store.P.status, {}),
      health: store.readJson(store.P.health, { items: {} }),
      lock: store.readJson(store.P.lock, null),
      passwordEnabled: auth.isEnabled(),
      isOwner: state.engine.isOwner(),
      dataDir: store.DATA_DIR,
      version: pkg.version,
      platform: process.platform,
      hostname: os.hostname(),
    };
  },
  history({ limit = 500 } = {}) {
    return store.readHistory(limit);
  },
  clearHistory() {
    store.clearHistory();
    return true;
  },
  events({ limit = 50 } = {}) {
    return store.readEvents(limit);
  },
  clearEvents() {
    store.clearEvents();
    return true;
  },
  checkHealth() {
    state.engine.requestHealth();
    return true;
  },
};
