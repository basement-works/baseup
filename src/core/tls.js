"use strict";
// Koneksi SSL ke database: satu tempat untuk mysql2, pg, mysqldump, pg_dump, dan psql.
//   ssl = false                  : tanpa SSL
//   ssl = true, sslVerify = false: terenkripsi, tetapi keaslian server tidak diperiksa
//   ssl = true, sslVerify = true : sertifikat dan nama server diperiksa; sslCa (PEM) menambah
//                                  CA sendiri, mis. milik RDS, Cloud SQL, atau server kantor
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const tls = require("tls");
const { execFileSync } = require("child_process");
const store = require("./store");

// CA publik bawaan + CA yang dipercaya Windows + CA milik koneksi.
function caList(c) {
  const list = [...tls.rootCertificates];
  try {
    list.push(...tls.getCACertificates("system"));
  } catch {} // runtime lama: cukup CA bawaan
  if (c.sslCa) list.push(c.sslCa);
  return list;
}

function sslOptions(c) {
  if (!c.ssl) return undefined;
  if (!c.sslVerify) return { rejectUnauthorized: false };
  // verifyIdentity: mysql2 hanya mencocokkan nama server bila diminta
  return { rejectUnauthorized: true, verifyIdentity: true, ca: caList(c) };
}

// Untuk koneksi mysql2 lewat alamat IP: cocokkan IP dengan sertifikat setelah jabat tangan
// TLS, sebelum nama pengguna dan password dikirim.
function verifyServerName(conn, host) {
  const startTLS = conn.startTLS;
  if (typeof startTLS !== "function") throw new Error("Pemeriksaan sertifikat tidak didukung versi mysql2 ini.");
  conn.startTLS = function (done) {
    startTLS.call(this, (err) => done(err || tls.checkServerIdentity(host, this.stream.getPeerCertificate())));
  };
}

// Tool eksternal membaca CA dari file; isinya sama dengan yang dipakai koneksi langsung.
function caFile(c) {
  const pem = [...new Set(caList(c).map((x) => x.trim()))].join("\n") + "\n";
  const file = path.join(store.DATA_DIR, "certs", `ca-${crypto.createHash("sha256").update(pem).digest("hex").slice(0, 16)}.pem`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, pem);
  }
  return file;
}

function pgSslEnv(c) {
  if (!c.ssl) return { PGSSLMODE: "prefer" };
  if (!c.sslVerify) return { PGSSLMODE: "require" };
  return { PGSSLMODE: "verify-full", PGSSLROOTCERT: caFile(c) };
}

// Nama opsi SSL berbeda antara mysqldump milik MySQL dan MariaDB.
function mysqldumpSslArgs(c, exe) {
  if (!c.ssl) return [];
  let mariadb = false;
  try {
    mariadb = /mariadb/i.test(execFileSync(exe, ["--version"], { encoding: "utf8", windowsHide: true, timeout: 10000 }));
  } catch {}
  if (mariadb) return c.sslVerify ? ["--ssl", "--ssl-verify-server-cert", `--ssl-ca=${caFile(c)}`] : ["--ssl", "--skip-ssl-verify-server-cert"];
  return c.sslVerify ? ["--ssl-mode=VERIFY_IDENTITY", `--ssl-ca=${caFile(c)}`] : ["--ssl-mode=REQUIRED"];
}

// Isian form (path file atau isi PEM) -> isi PEM. Disimpan isinya, bukan path-nya, agar tetap
// terbaca oleh Service Windows dan ikut pindah saat pengaturan diekspor.
function readCa(value) {
  const v = String(value || "").trim();
  if (!v) return "";
  let raw = v;
  if (!v.includes("BEGIN CERTIFICATE")) {
    try {
      raw = fs.readFileSync(v);
    } catch {
      throw new Error(`File sertifikat tidak bisa dibaca: ${v}`);
    }
  }
  try {
    const cert = new crypto.X509Certificate(raw);
    const text = raw.toString("utf8");
    return text.includes("BEGIN CERTIFICATE") ? text.trim() : cert.toString().trim(); // file .cer biner
  } catch {
    throw new Error("File ini bukan sertifikat yang valid (.pem, .crt, atau .cer).");
  }
}

module.exports = { verifyServerName, sslOptions, pgSslEnv, mysqldumpSslArgs, readCa };
