"use strict";
// Kunci aplikasi (password untuk membuka Baseup).
// Selama terkunci, proses utama hanya melayani handler IPC di OPEN_WHILE_LOCKED,
// jadi data tidak bisa dibaca walau tampilan renderer dimanipulasi.
const auth = require("../core/auth");

const OPEN_WHILE_LOCKED = new Set(["lockState", "unlock", "setTitleBar"]);

let locked = false;
const listeners = [];

// Dipanggil saat aplikasi siap (folder data sudah tersedia).
function init() {
  locked = auth.isEnabled();
}

const isLocked = () => locked;

function setLocked(value) {
  if (locked === value) return;
  locked = value;
  for (const fn of listeners) fn(locked);
}

// Kunci sekarang; tidak berbuat apa-apa bila password belum diaktifkan.
function lock() {
  if (auth.isEnabled()) setLocked(true);
}

async function unlock(password) {
  const r = await auth.verify(password);
  if (r.ok) setLocked(false);
  return r;
}

const onChange = (fn) => listeners.push(fn);

module.exports = { OPEN_WHILE_LOCKED, init, isLocked, lock, unlock, onChange };
