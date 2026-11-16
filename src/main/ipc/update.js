"use strict";
<<<<<<< HEAD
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
=======
// IPC pembaruan aplikasi: periksa versi baru, unduh, pasang.
// Progress unduhan dikirim ke renderer lewat event "update-progress".
const updater = require("../updater");

module.exports = {
  checkUpdate: () => updater.check(),
  downloadUpdate: () => updater.download(),
  installUpdate: () => updater.install(),
>>>>>>> 066a4d287808e122fae188ccc3eff6885bc9ae55
};
