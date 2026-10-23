'use strict';
// Output writer dengan dukungan gzip dan backpressure.
const fs = require('fs');
const zlib = require('zlib');
const { once } = require('events');
const { finished } = require('stream/promises');

class DumpWriter {
  constructor(file, { gzip = false } = {}) {
    this.file = fs.createWriteStream(file);
    this.bytes = 0;
    if (gzip) {
      this.out = zlib.createGzip({ level: 6 });
      this.out.pipe(this.file);
    } else {
      this.out = this.file;
    }
    this.error = null;
    const onErr = (e) => { this.error = this.error || e; };
    this.file.on('error', onErr);
    this.out.on('error', onErr);
  }

  async write(chunk) {
    if (this.error) throw this.error;
    this.bytes += Buffer.byteLength(chunk);
    if (!this.out.write(chunk)) {
      // once() menolak promise bila stream memancarkan 'error'.
      await once(this.out, 'drain');
      if (this.error) throw this.error;
    }
  }

  async close() {
    this.out.end();
    await finished(this.file);
    if (this.error) throw this.error;
  }

  destroy() {
    try { this.out.destroy(); } catch {}
    try { this.file.destroy(); } catch {}
  }
}

module.exports = { DumpWriter };
