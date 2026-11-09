"use strict";
// Status bersama proses utama: jendela, engine scheduler, dan penanda keluar.
// Modul lain membaca properti ini saat dipakai (bukan saat require), jadi
// nilainya selalu yang terbaru.
const { app } = require("electron");

const state = {
  win: null,
  engine: null,
  quitting: false,
};

// Keluar sepenuhnya: hentikan scheduler (menunggu backup yang berjalan) lalu tutup.
async function quitApp() {
  state.quitting = true;
  if (state.engine) await state.engine.stop();
  app.quit();
}

module.exports = { state, quitApp };
