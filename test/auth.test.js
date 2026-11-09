"use strict";
// Password aplikasi: hash scrypt, verifikasi, jeda setelah salah berkali-kali.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const { isolate, core } = require("./helpers");

isolate("auth");
const store = core("store");
const auth = core("auth");

test("hanya hash yang disimpan; password benar/salah", async () => {
  assert.equal(auth.isEnabled(), false);
  await assert.rejects(auth.setPassword("123"), /minimal 6/);
  await auth.setPassword("rahasia-uji-1");
  assert.equal(auth.isEnabled(), true);
  const raw = fs.readFileSync(store.P.auth, "utf8");
  assert.ok(!raw.includes("rahasia-uji-1"));
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(), ["N", "hash", "p", "r", "salt", "v"]);
  assert.equal((await auth.verify("rahasia-uji-1")).ok, true);
  assert.equal((await auth.verify("salah")).ok, false);
});

test("5x salah -> harus menunggu, password benar pun ditahan", async () => {
  await auth.setPassword("rahasia-uji-2");
  let r;
  for (let i = 0; i < 5; i++) r = await auth.verify("salah");
  assert.ok(r.waitMs > 0);
  const held = await auth.verify("rahasia-uji-2");
  assert.equal(held.ok, false);
  assert.ok(held.waitMs > 0);
});

test("menghapus password", () => {
  auth.clearPassword();
  assert.equal(auth.isEnabled(), false);
});
