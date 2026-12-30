"use strict";
// Pembaca arsip ZIP (termasuk ZIP64 dan WinZip AES-256) untuk verifikasi dan restore.
//   const z = await openZip(file);
//   for (const e of z.entries) { const s = await z.stream(e, { password }); ... }
//   await z.close();
// Isi setiap entri dicek: CRC32 (ZIP biasa) atau kode autentikasi HMAC (AES), plus ukurannya.
const fs = require("fs");
const zlib = require("zlib");
const { Transform } = require("stream");
const { decryptor, SALT_LEN, AUTH_LEN } = require("./zipcrypto");

async function readAt(fh, pos, len) {
  const b = Buffer.alloc(len);
  const { bytesRead } = await fh.read(b, 0, len, pos);
  return b.subarray(0, bytesRead);
}

async function openZip(file) {
  const fh = await fs.promises.open(file, "r");
  try {
    const size = (await fh.stat()).size;
    const tailLen = Math.min(size, 65557);
    const tail = await readAt(fh, size - tailLen, tailLen);
    const e = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (e < 0) throw new Error("ZIP rusak: penutup arsip tidak ditemukan");
    let count = tail.readUInt16LE(e + 10);
    let cdSize = tail.readUInt32LE(e + 12);
    let cdOff = tail.readUInt32LE(e + 16);
    if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) {
      const loc = e - 20;
      if (loc < 0 || tail.readUInt32LE(loc) !== 0x07064b50) throw new Error("ZIP rusak: penanda ZIP64 tidak ditemukan");
      const z = await readAt(fh, Number(tail.readBigUInt64LE(loc + 8)), 56);
      if (z.readUInt32LE(0) !== 0x06064b50) throw new Error("ZIP rusak: header ZIP64 tidak valid");
      count = Number(z.readBigUInt64LE(32));
      cdSize = Number(z.readBigUInt64LE(40));
      cdOff = Number(z.readBigUInt64LE(48));
    }
    const cd = await readAt(fh, cdOff, cdSize);
    const entries = [];
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) throw new Error(`ZIP rusak: daftar isi terpotong di entri ${i + 1}`);
      const flags = cd.readUInt16LE(p + 8);
      let method = cd.readUInt16LE(p + 10);
      const crc = cd.readUInt32LE(p + 16);
      let csize = cd.readUInt32LE(p + 20);
      let usize = cd.readUInt32LE(p + 24);
      const nlen = cd.readUInt16LE(p + 28);
      const xlen = cd.readUInt16LE(p + 30);
      const clen = cd.readUInt16LE(p + 32);
      let offset = cd.readUInt32LE(p + 42);
      const name = cd.subarray(p + 46, p + 46 + nlen).toString("utf8");
      const t = cd.readUInt16LE(p + 12);
      const d = cd.readUInt16LE(p + 14);
      const mtime = new Date(1980 + (d >> 9), ((d >> 5) & 15) - 1, d & 31, t >> 11, (t >> 5) & 63, (t & 31) * 2).getTime();
      let aes = false;
      let x = p + 46 + nlen;
      const xend = x + xlen;
      while (x + 4 <= xend) {
        const id = cd.readUInt16LE(x);
        const len = cd.readUInt16LE(x + 2);
        if (id === 0x0001) {
          // Nilai 0xffffffff diganti dari ZIP64 (urutan: usize, csize, offset)
          let q = x + 4;
          if (usize === 0xffffffff) (usize = Number(cd.readBigUInt64LE(q))), (q += 8);
          if (csize === 0xffffffff) (csize = Number(cd.readBigUInt64LE(q))), (q += 8);
          if (offset === 0xffffffff) offset = Number(cd.readBigUInt64LE(q));
        }
        if (id === 0x9901 && method === 99) {
          aes = true;
          method = cd.readUInt16LE(x + 9);
        }
        x += 4 + len;
      }
      p = xend + clen;
      entries.push({ name, dir: name.endsWith("/"), mtime, method, crc, csize, usize, offset, encrypted: !!(flags & 1), aes });
    }
    return {
      entries,
      encrypted: entries.some((x) => x.encrypted),
      stream: (entry, opts) => entryStream(fh, entry, opts),
      // Cek cepat password sebuah entri tanpa membaca isinya.
      accepts: async (entry, password) => {
        try {
          await openAes(fh, entry, await dataStart(fh, entry), password);
          return true;
        } catch (e) {
          if (e.code === "BAD_PASSWORD") return false;
          throw e;
        }
      },
      close: () => fh.close(),
    };
  } catch (e) {
    await fh.close().catch(() => {});
    throw e;
  }
}

// Pemeriksa ukuran & CRC hasil dekompresi.
function checker(entry) {
  let got = 0;
  let sum = 0;
  return new Transform({
    transform(chunk, _e, cb) {
      got += chunk.length;
      if (!entry.aes) sum = zlib.crc32(chunk, sum);
      cb(null, chunk);
    },
    flush(cb) {
      if (got !== entry.usize) return cb(new Error(`isi "${entry.name}" tidak lengkap (${got} dari ${entry.usize} byte)`));
      if (!entry.aes && sum >>> 0 !== entry.crc) return cb(new Error(`isi "${entry.name}" tidak cocok dengan checksum`));
      cb();
    },
  });
}

// Posisi awal isi entri (setelah header lokalnya).
async function dataStart(fh, entry) {
  const lh = await readAt(fh, entry.offset, 30);
  if (lh.length < 30 || lh.readUInt32LE(0) !== 0x04034b50) throw new Error(`header file "${entry.name}" tidak valid`);
  return entry.offset + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
}

async function openAes(fh, entry, start, password) {
  const head = await readAt(fh, start, SALT_LEN + 2);
  const auth = await readAt(fh, start + entry.csize - AUTH_LEN, AUTH_LEN);
  return decryptor(password, head, auth);
}

// -> array stream untuk dipakai dengan stream.pipeline(...steps, tujuan)
async function entryStream(fh, entry, { password } = {}) {
  if (entry.encrypted && !entry.aes) throw new Error(`"${entry.name}" memakai enkripsi ZIP lama yang tidak didukung`);
  if (entry.method !== 0 && entry.method !== 8) throw new Error(`metode kompresi ${entry.method} pada "${entry.name}" tidak dikenal`);
  let start = await dataStart(fh, entry);
  let len = entry.csize;
  const steps = [];
  if (entry.aes) {
    if (!password) {
      const e = new Error("arsip terenkripsi, password diperlukan");
      e.code = "NEED_PASSWORD";
      throw e;
    }
    const dec = await openAes(fh, entry, start, password);
    start += SALT_LEN + 2;
    len -= SALT_LEN + 2 + AUTH_LEN;
    steps.push(len > 0 ? fs.createReadStream(null, { fd: fh.fd, start, end: start + len - 1, autoClose: false }) : emptyStream(), dec);
  } else {
    steps.push(len > 0 ? fs.createReadStream(null, { fd: fh.fd, start, end: start + len - 1, autoClose: false }) : emptyStream());
  }
  if (entry.method === 8) steps.push(zlib.createInflateRaw());
  steps.push(checker(entry));
  return steps;
}

function emptyStream() {
  const { Readable } = require("stream");
  return Readable.from([]);
}

module.exports = { openZip };
