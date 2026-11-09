"use strict";
// Enkripsi ZIP standar WinZip AES-256 (AE-2), bisa dibuka 7-Zip / WinRAR / WinZip.
//   kunci  : PBKDF2-HMAC-SHA1(password, salt 16 byte, 1000 iterasi) -> 32 + 32 + 2 byte
//   isi    : AES-256-CTR dengan counter little-endian mulai dari 1
//   integritas: HMAC-SHA1 atas ciphertext, 10 byte pertama disimpan di akhir data
// Data entri = salt(16) | verifikasi password(2) | ciphertext | kode autentikasi(10)
const crypto = require("crypto");
const { Transform } = require("stream");

const SALT_LEN = 16;
const AUTH_LEN = 10;
const OVERHEAD = SALT_LEN + 2 + AUTH_LEN;

function deriveKeys(password, salt) {
  const k = crypto.pbkdf2Sync(Buffer.from(String(password), "utf8"), salt, 1000, 66, "sha1");
  return { enc: k.subarray(0, 32), mac: k.subarray(32, 64), check: k.subarray(64, 66) };
}

// Keystream AES-CTR gaya WinZip (counter little-endian, beda dari CTR standar Node).
class Keystream {
  constructor(key) {
    this.ecb = crypto.createCipheriv("aes-256-ecb", key, null);
    this.ecb.setAutoPadding(false);
    this.counter = 1;
    this.rest = Buffer.alloc(0);
  }
  xor(data) {
    const out = Buffer.allocUnsafe(data.length);
    let pos = 0;
    while (pos < data.length) {
      if (!this.rest.length) {
        const blocks = Math.max(1, Math.min(4096, Math.ceil((data.length - pos) / 16)));
        const ctr = Buffer.alloc(blocks * 16);
        for (let b = 0; b < blocks; b++, this.counter++) {
          ctr.writeUInt32LE(this.counter % 0x100000000, b * 16);
          ctr.writeUInt32LE(Math.floor(this.counter / 0x100000000), b * 16 + 4);
        }
        this.rest = this.ecb.update(ctr);
      }
      const n = Math.min(this.rest.length, data.length - pos);
      for (let i = 0; i < n; i++) out[pos + i] = data[pos + i] ^ this.rest[i];
      this.rest = this.rest.subarray(n);
      pos += n;
    }
    return out;
  }
}

// -> { header: Buffer(salt|check), encrypt(buf) => Buffer, authCode() => Buffer(10) }
function encryptor(password) {
  const salt = crypto.randomBytes(SALT_LEN);
  const k = deriveKeys(password, salt);
  const ks = new Keystream(k.enc);
  const hmac = crypto.createHmac("sha1", k.mac);
  return {
    header: Buffer.concat([salt, k.check]),
    encrypt(buf) {
      const c = ks.xor(buf);
      hmac.update(c);
      return c;
    },
    authCode: () => hmac.digest().subarray(0, AUTH_LEN),
  };
}

// Transform dekripsi; memeriksa kode autentikasi di akhir (data diubah/rusak -> error).
function decryptor(password, header, authCode) {
  const salt = header.subarray(0, SALT_LEN);
  const k = deriveKeys(password, salt);
  if (!k.check.equals(header.subarray(SALT_LEN, SALT_LEN + 2))) {
    const e = new Error("password salah");
    e.code = "BAD_PASSWORD";
    throw e;
  }
  const ks = new Keystream(k.enc);
  const hmac = crypto.createHmac("sha1", k.mac);
  return new Transform({
    transform(chunk, _enc, cb) {
      hmac.update(chunk);
      cb(null, ks.xor(chunk));
    },
    flush(cb) {
      const got = hmac.digest().subarray(0, AUTH_LEN);
      if (!crypto.timingSafeEqual(got, authCode)) return cb(new Error("kode autentikasi tidak cocok (data rusak atau diubah)"));
      cb();
    },
  });
}

// Extra field 0x9901 untuk entri AES (vendor AE-2, kekuatan 256-bit, metode asli).
function aesExtra(method) {
  const b = Buffer.alloc(11);
  b.writeUInt16LE(0x9901, 0);
  b.writeUInt16LE(7, 2);
  b.writeUInt16LE(2, 4); // AE-2
  b.write("AE", 6, "ascii");
  b.writeUInt8(3, 8); // AES-256
  b.writeUInt16LE(method, 9);
  return b;
}

module.exports = { encryptor, decryptor, aesExtra, SALT_LEN, AUTH_LEN, OVERHEAD };
