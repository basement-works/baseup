"use strict";
// Password aplikasi & layar kunci.
const store = require("../../core/store");
const auth = require("../../core/auth");
const lock = require("../lock");

async function assertCurrent(password) {
  if (!(await auth.verify(password)).ok) throw new Error("Password saat ini salah.");
}

module.exports = {
  lockState() {
    return { locked: lock.isLocked(), theme: store.loadConfig().settings.theme || "system" };
  },
  unlock({ password }) {
    return lock.unlock(password);
  },
  lockNow() {
    lock.lock();
  },
  async setPassword({ current, password }) {
    if (auth.isEnabled()) await assertCurrent(current);
    await auth.setPassword(password);
  },
  async removePassword({ current }) {
    await assertCurrent(current);
    auth.clearPassword();
  },
};
