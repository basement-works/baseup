"use strict";
// Update aplikasi: status, cek, unduh, batal, pasang.
const updater = require("../updater");

module.exports = {
  updateStatus() {
    return updater.status();
  },
  checkUpdate() {
    return updater.check();
  },
  downloadUpdate() {
    return updater.download();
  },
  cancelUpdate() {
    updater.cancelDownload();
    return true;
  },
  installUpdate() {
    return updater.install();
  },
};
