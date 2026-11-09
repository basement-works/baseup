"use strict";
// Utilitas bersama untuk uji otomatis.
// Setiap file uji berjalan di proses sendiri; panggil isolate() SEBELUM me-require
// modul core agar store memakai folder data sementara, bukan C:\ProgramData\BaseUp.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { after } = require("node:test");

function isolate(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `baseup-${name}-`));
  process.env.BASEUP_DATA_DIR = path.join(dir, "data");
  after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const CORE = path.join(__dirname, "..", "src", "core");
const core = (mod) => require(path.join(CORE, mod));

// Menulis arsip ZIP dari daftar { name, file } memakai ZipWriter aplikasi.
async function writeZip(target, entries, { password } = {}) {
  const { ZipWriter } = core("zip");
  const { DumpWriter } = core("writer");
  const w = new DumpWriter(target);
  const z = new ZipWriter(w, { password });
  for (const e of entries) {
    if (e.dir) await z.addDirectory(e.name);
    else {
      const st = fs.statSync(e.file);
      await z.addFile(e.file, e.name, { size: st.size, mtimeMs: st.mtimeMs });
    }
  }
  await z.finish();
  await w.close();
  return target;
}

module.exports = { isolate, core, writeZip };
