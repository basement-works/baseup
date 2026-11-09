"use strict";
// Password untuk membuka aplikasi. Yang disimpan hanya hash scrypt, di file terpisah
// dari config.json agar tidak pernah ikut terkirim ke renderer.
const crypto = require("crypto");
const fs = require("fs");
const { promisify } = require("util");
const store = require("./store");

const scrypt = promisify(crypto.scrypt);
const PARAMS = { N: 2 ** 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const KEYLEN = 32;
const MIN_LENGTH = 6;

// Setelah beberapa kali salah, percobaan berikutnya harus menunggu.
const FREE_TRIES = 5;
const WAIT_MS = 30000;
let failures = 0;
let waitUntil = 0;

const load = () => store.readJson(store.P.auth, null);
const isEnabled = () => {
  const a = load();
  return !!(a && a.hash && a.salt);
};

async function derive(password, salt, params) {
  return scrypt(String(password).normalize("NFKC"), salt, KEYLEN, params);
}

async function matches(password) {
  const a = load();
  if (!a) return false;
  const { N, r, p } = a;
  const got = await derive(password, Buffer.from(a.salt, "base64"), { N, r, p, maxmem: PARAMS.maxmem });
  return crypto.timingSafeEqual(got, Buffer.from(a.hash, "base64"));
}

// Hasil: { ok: true } atau { ok: false, waitMs? }
async function verify(password) {
  const left = waitUntil - Date.now();
  if (left > 0) return { ok: false, waitMs: left };
  if (await matches(password)) {
    failures = 0;
    return { ok: true };
  }
  failures += 1;
  if (failures >= FREE_TRIES) {
    failures = 0;
    waitUntil = Date.now() + WAIT_MS;
    return { ok: false, waitMs: WAIT_MS };
  }
  return { ok: false };
}

async function setPassword(password) {
  if (String(password || "").length < MIN_LENGTH) throw new Error(`Password minimal ${MIN_LENGTH} karakter.`);
  const salt = crypto.randomBytes(16);
  const hash = await derive(password, salt, PARAMS);
  store.writeJson(store.P.auth, { v: 1, N: PARAMS.N, r: PARAMS.r, p: PARAMS.p, salt: salt.toString("base64"), hash: hash.toString("base64") });
}

function clearPassword() {
  fs.rmSync(store.P.auth, { force: true });
}

module.exports = { MIN_LENGTH, isEnabled, verify, setPassword, clearPassword };
