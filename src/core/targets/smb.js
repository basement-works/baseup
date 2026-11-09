"use strict";
// Lokasi simpan: folder bersama (share) di komputer/server Windows lain lewat SMB.
// Autentikasi memakai `net use \\host\IPC$` dengan kredensial yang disimpan,
// sehingga juga berfungsi saat dijalankan Service Windows (akun SYSTEM).
// Share admin (C$, D$, ...) ditampilkan sebagai partisi server.
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { LocalTarget, HIDDEN } = require("./local");

function net(args) {
  return new Promise((resolve) => {
    execFile("net.exe", args, { windowsHide: true, timeout: 30000 }, (err, stdout, stderr) =>
      resolve({ ok: !err, code: err && err.code, out: String(stdout || ""), err: String(stderr || "") }),
    );
  });
}

function normHost(h) {
  return String(h || "").trim().replace(/^\\\\+/, "").replace(/[\\/].*$/, "");
}

// Kode error "System error N" dari net.exe -> pesan yang mudah dipahami.
function netError(text, host) {
  const m = /System error (\d+)|Kesalahan sistem (\d+)/i.exec(text);
  const code = m ? Number(m[1] || m[2]) : 0;
  const map = {
    5: "Akses ditolak — akun tidak punya izin di server.",
    53: `Server "${host}" tidak ditemukan di jaringan. Periksa nama/IP dan pastikan File Sharing aktif.`,
    67: "Nama share tidak ditemukan.",
    86: "Password salah.",
    1326: "Username atau password salah.",
    1219: "Windows sudah punya koneksi lain ke server ini dengan akun berbeda (mis. drive yang di-map atau folder yang sedang dibuka di Explorer). Putuskan koneksi itu dulu (di Explorer: klik kanan drive → Disconnect), lalu coba lagi.",
    1909: "Akun terkunci di server.",
    2242: "Password akun sudah kedaluwarsa.",
  };
  return map[code] || text.trim().split(/\r?\n/).filter(Boolean).slice(-2).join(" ") || `Server "${host}" tidak merespons. Pastikan komputer ini terhubung ke jaringan server (LAN/VPN), server menyala, dan File Sharing (port 445) tidak diblokir firewall.`;
}

// Parsing keluaran `net view \\host /all` (kolom: nama share, tipe, ...).
function parseShares(out) {
  const lines = out.split(/\r?\n/);
  const start = lines.findIndex((l) => /^-{5,}/.test(l.trim()));
  if (start < 0) return [];
  const shares = [];
  for (const l of lines.slice(start + 1)) {
    if (!l.trim() || /completed|berhasil|selesai/i.test(l)) continue;
    const cols = l.trim().split(/\s{2,}/);
    const name = cols[0];
    const type = (cols[1] || "").toLowerCase();
    if (!name || /^(IPC\$|print\$|ADMIN\$)$/i.test(name) || /print|ipc|cetak/.test(type)) continue;
    shares.push({ name, remark: cols.slice(2).join(" ") });
  }
  return shares;
}

class SmbTarget extends LocalTarget {
  constructor(t) {
    super();
    this.type = "smb";
    this.t = t;
    this.host = normHost(t.host);
    this.base = `\\\\${this.host}`;
  }

  get account() {
    if (!this.t.user) return null;
    return this.t.domain ? `${this.t.domain}\\${this.t.user}` : this.t.user;
  }

  connect() {
    return net(["use", `${this.base}\\IPC$`, `/user:${this.account}`, this.t.password || "", "/persistent:no"]);
  }

  async prepare() {
    if (!this.host) throw new Error("Nama/IP server belum diisi.");
    if (!this.t.user) return; // pakai akun Windows yang sedang berjalan
    let r = await this.connect();
    if (!r.ok && /1219/.test(r.out + r.err)) {
      // Sesi lama ke server ini (mis. dengan kredensial sebelumnya) dilepas lalu login ulang,
      // agar akun yang diisi di Baseup benar-benar dipakai.
      await disconnect(this.host);
      r = await this.connect();
    }
    if (!r.ok) throw new Error(netError(r.out + r.err, this.host));
  }

  async test() {
    await this.prepare();
    const shares = await this.roots();
    const ok = shares.filter((s) => s.status === "ok").length;
    return { info: `${this.host} · ${ok} dari ${shares.length} share/partisi bisa diakses${this.account ? ` sebagai ${this.account}` : ""}` };
  }

  // Cek akses sebuah share: ok | denied | offline | timeout
  async probe(p) {
    try {
      await Promise.race([fs.promises.readdir(p), new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error("timeout"), { code: "TIMEOUT" })), 8000))]);
      return { status: "ok" };
    } catch (e) {
      if (e.code === "EPERM" || e.code === "EACCES") return { status: "denied", reason: "akses ditolak untuk akun ini" };
      if (e.code === "TIMEOUT") return { status: "timeout", reason: "server tidak merespons" };
      return { status: "offline", reason: "drive di server tidak siap (tidak terpasang/terlepas)" };
    }
  }

  async roots() {
    await this.prepare();
    const r = await net(["view", this.base, "/all"]);
    if (!r.ok) throw new Error(netError(r.out + r.err, this.host));
    const shares = parseShares(r.out);
    const out = await Promise.all(
      shares.map(async (s) => {
        const p = `${this.base}\\${s.name}`;
        const pr = await this.probe(p);
        const sp = pr.status === "ok" ? await this.space(p) : null;
        const admin = /^[A-Z]\$$/i.test(s.name);
        return {
          name: admin ? `${s.name[0].toUpperCase()}:` : s.name,
          path: p,
          kind: admin ? "drive" : "share",
          admin,
          label: admin ? "Partisi (share admin)" : s.remark || "Folder bersama",
          total: sp ? sp.total : null,
          free: sp ? sp.free : null,
          status: pr.status,
          reason: pr.reason || null,
          denied: pr.status !== "ok",
        };
      }),
    );
    return out.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "drive" ? -1 : 1));
  }

  async list(dir) {
    if (!dir.toLowerCase().startsWith(this.base.toLowerCase())) throw new Error(`Path harus di server ${this.base}`);
    let entries;
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (e) {
      if (e.code === "EPERM" || e.code === "EACCES") {
        const admin = /^\\\\[^\\]+\\[A-Za-z]\$/.test(dir);
        throw new Error(
          admin
            ? `Akses ke partisi ${dir} ditolak. Windows membatasi akun administrator lokal yang login lewat jaringan. Gunakan "Siapkan server" untuk membuat folder share khusus Baseup.`
            : `Akses ke ${dir} ditolak untuk akun ${this.account || "Windows saat ini"}.`,
        );
      }
      if (e.code === "UNKNOWN") throw new Error(`Folder ${dir} tidak siap di server (drive terlepas/tidak terpasang) atau tidak ditemukan.`);
      throw e;
    }
    return entries
      .filter((d) => d.isDirectory() && !HIDDEN.test(d.name))
      .map((d) => ({ name: d.name, path: path.join(dir, d.name), kind: "dir" }))
      .sort((a, b) => a.name.localeCompare(b.name, "id", { numeric: true, sensitivity: "base" }));
  }
}

// Lepas sesi IPC$ ke server (dipakai saat kredensial lokasi diubah).
function disconnect(host) {
  return net(["use", `\\\\${normHost(host)}\\IPC$`, "/delete", "/y"]);
}

module.exports = { SmbTarget, parseShares, normHost, disconnect };
