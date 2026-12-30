"use strict";
// Pemeriksaan sertifikat server database. Sertifikat uji di test/fixtures hanya untuk
// "localhost" dan ditandatangani sendiri (tidak dipercaya kecuali dipilih sebagai CA).
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const net = require("net");
const path = require("path");
const tls = require("tls");
const { isolate, core } = require("./helpers");

const dir = isolate("tls");
const { pgSslEnv, readCa, sslOptions } = core("tls");
const { friendlyError } = core("util");
const fixture = (f) => path.join(__dirname, "fixtures", f);
const CA = readCa(fixture("localhost.crt"));

// Server PostgreSQL palsu: menyetujui SSL lalu menolak login. Bila pesan penolakannya
// sampai, berarti jabat tangan TLS diterima klien dan nama pengguna sudah terkirim.
async function fakePostgres(fn) {
  const seen = { startup: 0 };
  const opts = { key: fs.readFileSync(fixture("localhost.key")), cert: fs.readFileSync(fixture("localhost.crt")) };
  const server = net.createServer((sock) => {
    sock.on("error", () => {});
    sock.once("data", () => {
      sock.write("S");
      const s = new tls.TLSSocket(sock, { isServer: true, ...opts });
      s.on("error", () => {});
      s.once("data", () => {
        seen.startup++;
        const body = Buffer.from("SFATAL\0C28000\0Mditolak server uji\0\0");
        const head = Buffer.alloc(5);
        head.write("E");
        head.writeInt32BE(body.length + 4, 1);
        s.end(Buffer.concat([head, body]));
      });
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const attempt = (over) => core("drivers/postgres").testConnection({ host: "127.0.0.1", port: server.address().port, user: "u", ssl: true, ...over }).then(() => assert.fail("harus gagal"), (e) => e);
    await fn(attempt, seen);
  } finally {
    server.close();
  }
}

test("sertifikat tidak dikenal, nama tidak cocok, dan CA pilihan", () =>
  fakePostgres(async (attempt, seen) => {
    const unknown = await attempt({ host: "localhost", sslVerify: true });
    assert.match(friendlyError(unknown, { host: "localhost", port: 1 }), /^Sertifikat server localhost:1 tidak bisa dipercaya/);
    const wrongName = await attempt({ sslVerify: true, sslCa: CA }); // sertifikat untuk localhost, alamat 127.0.0.1
    assert.match(friendlyError(wrongName, {}), /^Sertifikat server/);
    assert.equal(seen.startup, 0, "tidak ada data login yang terkirim ke server yang belum terbukti asli");

    assert.match((await attempt({ host: "localhost", sslVerify: true, sslCa: CA })).message, /ditolak server uji/);
    assert.match((await attempt({})).message, /ditolak server uji/, "koneksi lama tanpa sslVerify tetap jalan");
  }));

test("opsi SSL untuk driver dan tool eksternal", () => {
  assert.equal(sslOptions({ ssl: false, sslVerify: true }), undefined);
  assert.deepEqual(sslOptions({ ssl: true }), { rejectUnauthorized: false });
  assert.equal(sslOptions({ ssl: true, sslVerify: true }).verifyIdentity, true);
  assert.deepEqual(pgSslEnv({ ssl: true }), { PGSSLMODE: "require" });
  const env = pgSslEnv({ ssl: true, sslVerify: true, sslCa: CA });
  assert.equal(env.PGSSLMODE, "verify-full");
  assert.ok(fs.readFileSync(env.PGSSLROOTCERT, "utf8").includes(CA));
});

test("readCa menyimpan isi sertifikat dan menolak file lain", () => {
  assert.match(CA, /^-----BEGIN CERTIFICATE-----/);
  const der = path.join(dir, "ca.cer");
  fs.writeFileSync(der, new (require("crypto").X509Certificate)(CA).raw);
  assert.equal(readCa(der).replace(/\s/g, ""), CA.replace(/\s/g, ""));
  assert.equal(readCa(CA), CA);
  assert.equal(readCa(""), "");
  assert.throws(() => readCa(__filename), /bukan sertifikat/);
  assert.throws(() => readCa(path.join(dir, "tidak-ada.pem")), /tidak bisa dibaca/);
});
