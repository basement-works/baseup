'use strict';
// Output writer dengan dukungan gzip dan backpressure.
const fs = require('fs');
const zlib = require('zlib');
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
      await this._drain();
      if (this.error) throw this.error;
    }
  }

  // Tunggu 'drain' dari stream keluaran. Pada mode gzip, error file tujuan (disk penuh,
  // share terputus) tidak diteruskan ke stream gzip, sehingga 'drain' tidak akan pernah
  // datang: error/close dari file juga harus menghentikan penantian.
  _drain() {
    return new Promise((resolve, reject) => {
      const streams = this.out === this.file ? [this.file] : [this.out, this.file];
      const cleanup = () => {
        this.out.off('drain', onDrain);
        for (const st of streams) {
          st.off('error', onError);
          st.off('close', onClose);
        }
      };
      const onDrain = () => { cleanup(); resolve(); };
      const onError = (e) => { cleanup(); reject(e); };
      const onClose = () => { cleanup(); reject(this.error || new Error('Stream tujuan tertutup sebelum dump selesai')); };
      this.out.on('drain', onDrain);
      for (const st of streams) {
        st.on('error', onError);
        st.on('close', onClose);
      }
    });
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
