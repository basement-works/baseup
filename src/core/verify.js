"use strict";
// Verifikasi file backup dengan membacanya ulang dari lokasi simpan.
//   .zip     : setiap entri didekompresi; CRC32 (atau HMAC untuk AES-256) dan ukurannya dicocokkan
//   .sql.zip : seperti .zip, lalu dump di dalamnya harus lengkap sampai penanda akhir
//   .sql.gz  : seluruh isi didekompresi (gzip rusak langsung ketahuan)
//   .sql     : dump harus diakhiri penanda selesai dari driver / pg_dump / mysqldump
// Hasil: { ok, error, size, entries?, encrypted?, checkedAt }
const fs = require("fs");
const zlib = require("zlib");
const { pipeline } = require("stream/promises");
const { Writable } = require("stream");
const { openZip } = require("./unzip");

const DUMP_END = [
  /-- Dump selesai:/,
  /-- PostgreSQL database dump complete/,
  /-- Dump completed/,
];

// Menampung N byte terakhir dari aliran data.
class Tail extends Writable {
  constructor(n = 4096) {
    super();
    this.n = n;
    this.buf = Buffer.alloc(0);
  }
  _write(chunk, _enc, cb) {
    this.buf = Buffer.concat([this.buf, chunk]);
    if (this.buf.length > this.n)
      this.buf = this.buf.subarray(this.buf.length - this.n);
    cb();
  }
}

const assertDumpEnd = (tail) => {
  if (!DUMP_END.some((re) => re.test(tail.buf.toString("utf8"))))
    throw new Error(
      "dump SQL tidak lengkap (penanda akhir dump tidak ditemukan)",
    );
};

async function verifySql(file, gz, signal) {
  const tail = new Tail();
  const steps = [fs.createReadStream(file)];
  if (gz) steps.push(zlib.createGunzip());
  await pipeline(...steps, tail, signal ? { signal } : {});
  assertDumpEnd(tail);
  return {};
}

async function verifyZip(file, { signal, password, sqlInside = false } = {}) {
  const z = await openZip(file);
  try {
    for (const e of z.entries) {
      if (signal && signal.aborted) throw new Error("Dibatalkan");
      if (e.dir) continue;
      const sink =
        sqlInside && /\.sql$/i.test(e.name)
          ? new Tail()
          : new Writable({ write: (_c, _e, cb) => cb() });
      try {
        await pipeline(
          ...(await z.stream(e, { password })),
          sink,
          signal ? { signal } : {},
        );
      } catch (err) {
        if (signal && signal.aborted) throw new Error("Dibatalkan");
        if (err.code === "BAD_PASSWORD" || err.code === "NEED_PASSWORD")
          throw err;
        throw new Error(
          `ZIP rusak: isi "${e.name}" tidak bisa dibaca (${err.message})`,
        );
      }
      if (sink instanceof Tail) assertDumpEnd(sink);
    }
    return { entries: z.entries.length, encrypted: z.encrypted };
  } finally {
    await z.close();
  }
}

async function verifyFile(file, signal, { password } = {}) {
  const checkedAt = new Date().toISOString();
  try {
    const size = (await fs.promises.stat(file)).size;
    if (!size) throw new Error("file kosong");
    const name = file.toLowerCase().replace(/\.part$/, "");
    let extra = {};
    if (name.endsWith(".zip"))
      extra = await verifyZip(file, {
        signal,
        password,
        sqlInside: name.endsWith(".sql.zip"),
      });
    else if (name.endsWith(".sql.gz"))
      extra = await verifySql(file, true, signal);
    else if (name.endsWith(".sql"))
      extra = await verifySql(file, false, signal);
    return { ok: true, error: null, size, checkedAt, ...extra };
  } catch (e) {
    if (signal && signal.aborted) throw new Error("Dibatalkan");
    return {
      ok: false,
      error: e.code === "ENOENT" ? "file tidak ditemukan" : e.message,
      checkedAt,
    };
  }
}

module.exports = { verifyFile, Tail, DUMP_END };
