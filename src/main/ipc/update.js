"use strict";
// IPC pembaruan aplikasi: periksa versi baru, unduh, pasang.
// Progress unduhan dikirim ke renderer lewat event "update-progress".
const updater = require("../updater");

module.exports = {
  checkUpdate: () => updater.check(),
  downloadUpdate: () => updater.download(),
  installUpdate: () => updater.install(),
};
