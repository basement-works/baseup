"use strict";
// Penulis arsip ZIP streaming (tanpa dependency).
// - Kompresi deflate per file, CRC dihitung sambil membaca (pakai data descriptor)
// - Otomatis ZIP64 untuk file/arsip > 4 GB atau > 65535 entri
// - Nama file UTF-8; file yang tidak bisa dibuka (terkunci) dilewati, bukan menggagalkan arsip
const fs = require("fs");
const zlib = require("zlib");
const { once } = require("events");

const MAX32 = 0xffffffff;
const ZIP64_THRESHOLD = 0xffff0000;

function dosDateTime(ms) {
  const d = new Date(ms);
  const year = Math.max(1980, d.getFullYear());
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

function u64(n) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
}

class ZipWriter {
  // out: objek dengan async write(buffer) (mis. DumpWriter)
  constructor(out) {
    this.out = out;
    this.offset = 0;
    this.entries = [];
  }

  async _write(buf) {
    this.offset += buf.length;
    await this.out.write(buf);
  }

  _localHeader(nameBuf, dt, zip64, method, flags) {
    const extra = zip64 ? Buffer.concat([Buffer.from([0x01, 0x00, 0x10, 0x00]), u64(0), u64(0)]) : Buffer.alloc(0);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(zip64 ? 45 : 20, 4);
    h.writeUInt16LE(flags, 6);
    h.writeUInt16LE(method, 8);
    h.writeUInt16LE(dt.time, 10);
    h.writeUInt16LE(dt.date, 12);
    h.writeUInt32LE(0, 14); // crc (di data descriptor)
    h.writeUInt32LE(zip64 ? MAX32 : 0, 18);
    h.writeUInt32LE(zip64 ? MAX32 : 0, 22);
    h.writeUInt16LE(nameBuf.length, 26);
    h.writeUInt16LE(extra.length, 28);
    return Buffer.concat([h, nameBuf, extra]);
  }

  async addDirectory(name, mtimeMs = Date.now()) {
    const nameBuf = Buffer.from(name.replace(/\/?$/, "/"), "utf8");
    const dt = dosDateTime(mtimeMs);
    const offset = this.offset;
    await this._write(this._localHeader(nameBuf, dt, false, 0, 0x0800));
    this.entries.push({ nameBuf, dt, crc: 0, csize: 0, usize: 0, offset, method: 0, flags: 0x0800, dir: true });
  }

  // Mengembalikan { ok, bytes } atau { ok:false, error } bila file tidak bisa dibaca.
  async addFile(absPath, name, { size = 0, mtimeMs = Date.now(), level = 6, signal, onBytes } = {}) {
    let fh;
    try {
      fh = await fs.promises.open(absPath, "r");
    } catch (e) {
      return { ok: false, error: e.code === "EBUSY" || e.code === "EPERM" ? "file sedang dipakai/terkunci" : e.message };
    }
    const nameBuf = Buffer.from(name, "utf8");
    const dt = dosDateTime(mtimeMs);
    const zip64 = size >= ZIP64_THRESHOLD || this.offset >= ZIP64_THRESHOLD;
    const flags = 0x0008 | 0x0800; // data descriptor + UTF-8
    const offset = this.offset;
    let crc = 0;
    let usize = 0;
    let csize = 0;
    let readError = null;
    try {
      await this._write(this._localHeader(nameBuf, dt, zip64, 8, flags));
      const deflate = zlib.createDeflateRaw({ level });
      const pump = (async () => {
        for await (const chunk of deflate) {
          csize += chunk.length;
          await this._write(chunk);
        }
      })();
      try {
        const stream = fh.createReadStream({ highWaterMark: 256 * 1024, autoClose: false });
        for await (const chunk of stream) {
          if (signal && signal.aborted) throw new Error("Dibatalkan");
          crc = zlib.crc32(chunk, crc);
          usize += chunk.length;
          if (onBytes) onBytes(chunk.length);
          if (!deflate.write(chunk)) await once(deflate, "drain");
        }
      } catch (e) {
        if (signal && signal.aborted) throw e;
        // Gagal baca di tengah file: entri ditutup dengan isi yang sudah terbaca
        // (CRC tetap konsisten) agar arsip lain tidak ikut rusak.
        readError = e;
      }
      deflate.end();
      await pump;
    } finally {
      await fh.close().catch(() => {});
    }
    const useZip64 = zip64 || usize >= MAX32 || csize >= MAX32;
    const dd = useZip64 ? Buffer.alloc(24) : Buffer.alloc(16);
    dd.writeUInt32LE(0x08074b50, 0);
    dd.writeUInt32LE(crc >>> 0, 4);
    if (useZip64) {
      dd.writeBigUInt64LE(BigInt(csize), 8);
      dd.writeBigUInt64LE(BigInt(usize), 16);
    } else {
      dd.writeUInt32LE(csize, 8);
      dd.writeUInt32LE(usize, 12);
    }
    await this._write(dd);
    this.entries.push({ nameBuf, dt, crc: crc >>> 0, csize, usize, offset, method: 8, flags, zip64: useZip64 });
    if (readError) return { ok: true, partial: true, bytes: usize, error: `terbaca sebagian: ${readError.message}` };
    return { ok: true, bytes: usize };
  }

  async finish() {
    const cdStart = this.offset;
    for (const e of this.entries) {
      const big = e.zip64 || e.offset >= MAX32 || e.usize >= MAX32 || e.csize >= MAX32;
      const extraFields = [];
      if (big) {
        if (e.usize >= MAX32 || e.zip64) extraFields.push(u64(e.usize));
        if (e.csize >= MAX32 || e.zip64) extraFields.push(u64(e.csize));
        if (e.offset >= MAX32 || e.zip64) extraFields.push(u64(e.offset));
      }
      const body = Buffer.concat(extraFields);
      const extra = body.length ? Buffer.concat([Buffer.from([0x01, 0x00]), Buffer.from([body.length & 0xff, body.length >> 8]), body]) : Buffer.alloc(0);
      const useBig = (cond) => (big && (cond || e.zip64) ? MAX32 : null);
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0);
      h.writeUInt16LE(big ? 45 : 20, 4); // version made by (MS-DOS)
      h.writeUInt16LE(big ? 45 : 20, 6);
      h.writeUInt16LE(e.flags, 8);
      h.writeUInt16LE(e.method, 10);
      h.writeUInt16LE(e.dt.time, 12);
      h.writeUInt16LE(e.dt.date, 14);
      h.writeUInt32LE(e.crc, 16);
      h.writeUInt32LE(useBig(e.csize >= MAX32) ?? e.csize, 20);
      h.writeUInt32LE(useBig(e.usize >= MAX32) ?? e.usize, 24);
      h.writeUInt16LE(e.nameBuf.length, 28);
      h.writeUInt16LE(extra.length, 30);
      h.writeUInt16LE(0, 32); // comment
      h.writeUInt16LE(0, 34); // disk
      h.writeUInt16LE(0, 36); // internal attr
      h.writeUInt32LE(e.dir ? 0x10 : 0x20, 38); // external attr (DOS dir / archive)
      h.writeUInt32LE(useBig(e.offset >= MAX32) ?? e.offset, 42);
      await this._write(Buffer.concat([h, e.nameBuf, extra]));
    }
    const cdSize = this.offset - cdStart;
    const count = this.entries.length;
    const needZip64 = count >= 0xffff || cdStart >= MAX32 || cdSize >= MAX32 || this.entries.some((e) => e.zip64);
    if (needZip64) {
      const eocd64Offset = this.offset;
      const r = Buffer.alloc(56);
      r.writeUInt32LE(0x06064b50, 0);
      r.writeBigUInt64LE(44n, 4);
      r.writeUInt16LE(45, 12);
      r.writeUInt16LE(45, 14);
      r.writeUInt32LE(0, 16);
      r.writeUInt32LE(0, 20);
      r.writeBigUInt64LE(BigInt(count), 24);
      r.writeBigUInt64LE(BigInt(count), 32);
      r.writeBigUInt64LE(BigInt(cdSize), 40);
      r.writeBigUInt64LE(BigInt(cdStart), 48);
      const loc = Buffer.alloc(20);
      loc.writeUInt32LE(0x07064b50, 0);
      loc.writeUInt32LE(0, 4);
      loc.writeBigUInt64LE(BigInt(eocd64Offset), 8);
      loc.writeUInt32LE(1, 16);
      await this._write(Buffer.concat([r, loc]));
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(0, 4);
    end.writeUInt16LE(0, 6);
    end.writeUInt16LE(needZip64 ? 0xffff : count, 8);
    end.writeUInt16LE(needZip64 ? 0xffff : count, 10);
    end.writeUInt32LE(needZip64 ? MAX32 : cdSize, 12);
    end.writeUInt32LE(needZip64 ? MAX32 : cdStart, 16);
    end.writeUInt16LE(0, 20);
    await this._write(end);
  }
}

module.exports = { ZipWriter };
