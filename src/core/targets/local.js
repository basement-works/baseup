"use strict";
// Lokasi simpan: komputer ini (drive lokal, USB, drive jaringan yang di-map).
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const { mkdirp, assertWritable } = require("../util");

const HIDDEN = /^(\$|System Volume Information$|\$Recycle\.Bin$|Recovery$|Config\.Msi$|pagefile\.sys|hiberfil\.sys|swapfile\.sys)/i;
const DRIVE_TYPE = { 2: "removable", 3: "local", 4: "network", 5: "cdrom" };

let driveCache = null;
function listDrivesWin() {
  if (driveCache && Date.now() - driveCache.at < 15000) return Promise.resolve(driveCache.list);
  const script = "Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID,VolumeName,DriveType,Size,FreeSpace,ProviderName | ConvertTo-Json -Compress";
  return new Promise((resolve) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 15000 }, (err, stdout) => {
      let rows = [];
      try {
        rows = JSON.parse(String(stdout || "[]"));
        if (!Array.isArray(rows)) rows = [rows];
      } catch {}
      if (!rows.length) {
        // cadangan: cek huruf drive satu per satu
        rows = "CDEFGHIJKLMNOPQRSTUVWXYZ".split("").filter((l) => fs.existsSync(`${l}:\\`)).map((l) => ({ DeviceID: `${l}:`, DriveType: 3 }));
      }
      const list = rows
        .filter((r) => r.DriveType !== 5)
        .map((r) => ({
          name: r.DeviceID,
          path: `${r.DeviceID}\\`,
          kind: "drive",
          driveType: DRIVE_TYPE[r.DriveType] || "local",
          label: r.VolumeName || (r.DriveType === 4 ? r.ProviderName : r.DriveType === 2 ? "Removable" : "Local Disk"),
          total: Number(r.Size) || null,
          free: Number(r.FreeSpace) || null,
        }));
      driveCache = { at: Date.now(), list };
      resolve(list);
    });
  });
}

class LocalTarget {
  constructor() {
    this.type = "local";
    this.fs = true;
    this.sep = path.sep;
  }
  async prepare() {}
  async close() {}
  join(...p) {
    return path.join(...p);
  }
  dirname(p) {
    return path.dirname(p);
  }
  async test() {
    return { info: `${os.hostname()} · komputer ini` };
  }
  async roots() {
    const home = os.homedir();
    const quick = [
      { name: "Dokumen", path: path.join(home, "Documents"), kind: "dir", label: "Folder pengguna" },
      { name: "Desktop", path: path.join(home, "Desktop"), kind: "dir", label: "Folder pengguna" },
    ].filter((q) => fs.existsSync(q.path));
    if (process.platform !== "win32") return [{ name: "/", path: "/", kind: "drive", label: "Root" }, ...quick];
    return [...(await listDrivesWin()), ...quick];
  }
  async list(dir) {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    return entries
      .filter((d) => (d.isDirectory() || d.isSymbolicLink()) && !HIDDEN.test(d.name))
      .map((d) => ({ name: d.name, path: path.join(dir, d.name), kind: "dir" }))
      .sort((a, b) => a.name.localeCompare(b.name, "id", { numeric: true, sensitivity: "base" }));
  }
  // File di sebuah folder (dipakai saat memilih file backup untuk restore).
  async listFiles(dir) {
    const entries = (await fs.promises.readdir(dir, { withFileTypes: true })).filter((d) => d.isFile());
    const out = await Promise.all(
      entries.map(async (d) => {
        const st = await fs.promises.stat(path.join(dir, d.name)).catch(() => null);
        return st && { name: d.name, size: st.size, mtimeMs: st.mtimeMs };
      }),
    );
    return out.filter(Boolean);
  }
  async space(dir) {
    try {
      const s = await fs.promises.statfs(dir);
      return { total: s.blocks * s.bsize, free: s.bavail * s.bsize };
    } catch {
      return null;
    }
  }
  async mkdir(dir) {
    await fs.promises.mkdir(dir);
  }
  mkdirp(dir) {
    return mkdirp(dir);
  }
  writable(dir) {
    return assertWritable(dir);
  }
}

function resetDriveCache() {
  driveCache = null;
}

module.exports = { LocalTarget, HIDDEN, resetDriveCache };
