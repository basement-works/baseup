"use strict";
// Lokasi simpan: server lewat SFTP (Linux, Windows OpenSSH, VPS/cloud server).
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { Client } = require("ssh2");

const posix = path.posix;

// Kunci server disimpan sebagai "tipe SHA256:sidikjari", format yang sama dengan `ssh-keygen -lf`.
function hostKeyId(key) {
  const type = key.subarray(4, 4 + key.readUInt32BE(0)).toString("ascii");
  return `${type} SHA256:${crypto.createHash("sha256").update(key).digest("base64").replace(/=+$/, "")}`;
}

// Minta jenis kunci yang sama dengan yang sudah dikenal, agar server yang punya beberapa
// kunci tidak dikira berubah.
function hostKeyAlgorithms(known) {
  const type = known.split(" ")[0];
  return type === "ssh-rsa" ? ["rsa-sha2-512", "rsa-sha2-256", "ssh-rsa"] : [type];
}

function hostKeyError(t, seen) {
  const e = new Error(
    `Identitas server ${t.host} berubah, jadi Baseup berhenti sebelum mengirim password. Ini wajar bila server baru dipasang ulang. Bila tidak, tanyakan dulu ke pengelola server.${seen ? ` Kunci sekarang: ${seen}` : ""}`,
  );
  e.code = "HOST_KEY_CHANGED";
  return e;
}

function sftpError(e, t) {
  const m = e && e.message ? e.message : String(e);
  if (/ECONNREFUSED/.test(m)) return new Error(`Server SFTP tidak bisa dihubungi di ${t.host}:${t.port || 22}. Pastikan layanan SSH aktif.`);
  if (/ENOTFOUND|getaddrinfo/.test(m)) return new Error(`Host "${t.host}" tidak ditemukan.`);
  if (/ETIMEDOUT|Timed out/i.test(m)) return new Error(`Koneksi ke ${t.host} timeout.`);
  if (/authentication methods failed|All configured authentication/i.test(m)) return new Error("Username, password, atau private key salah.");
  if (e && e.code === 3) return new Error("Akses ditolak di server (permission denied).");
  if (e && e.code === 2) return new Error("Folder/file tidak ditemukan di server.");
  return e instanceof Error ? e : new Error(m);
}

class SftpTarget {
  constructor(t) {
    this.type = "sftp";
    this.fs = false;
    this.sep = "/";
    this.t = t;
    this.conn = null;
    this.sftp = null;
  }

  join(...p) {
    return posix.join(...p.map((x) => String(x).replace(/\\/g, "/")));
  }
  dirname(p) {
    return posix.dirname(p);
  }

  prepare() {
    if (this.sftp) return Promise.resolve();
    const t = this.t;
    if (!t.host) return Promise.reject(new Error("Host server belum diisi."));
    return new Promise((resolve, reject) => {
      const conn = new Client();
      let seen = null; // kunci yang ditunjukkan server
      const fail = (e) => {
        conn.end();
        const changed = t.hostKey && ((seen && seen !== t.hostKey) || /no matching host key/i.test(e.message));
        reject(changed ? hostKeyError(t, seen) : sftpError(e, t));
      };
      conn.on("error", fail);
      conn.once("ready", () => {
        conn.sftp((err, sftp) => {
          if (err) return fail(err);
          conn.removeListener("error", fail);
          conn.on("error", () => {});
          this.conn = conn;
          this.sftp = sftp;
          this.hostKey = seen;
          // Kenalan pertama: ingat kunci server, lalu wajib sama di koneksi berikutnya.
          if (!t.hostKey && this.onHostKey) this.onHostKey(seen);
          t.hostKey = seen;
          resolve();
        });
      });
      let privateKey;
      if (t.privateKey) {
        const k = String(t.privateKey).trim();
        privateKey = k.includes("PRIVATE KEY") ? k : fs.readFileSync(k);
      }
      conn.connect({
        host: t.host,
        port: Number(t.port) || 22,
        username: t.user,
        password: t.password || undefined,
        privateKey,
        passphrase: t.passphrase || undefined,
        readyTimeout: 20000,
        keepaliveInterval: 15000,
        algorithms: t.hostKey ? { serverHostKey: hostKeyAlgorithms(t.hostKey) } : undefined,
        // diperiksa sebelum password atau kunci pengguna dikirim
        hostVerifier: (key) => {
          seen = hostKeyId(key);
          return !t.hostKey || seen === t.hostKey;
        },
      });
    });
  }

  async close() {
    try {
      if (this.conn) this.conn.end();
    } catch {}
    this.conn = null;
    this.sftp = null;
  }

  call(fn, ...args) {
    return new Promise((resolve, reject) => this.sftp[fn](...args, (err, res) => (err ? reject(sftpError(err, this.t)) : resolve(res))));
  }

  async test() {
    await this.prepare();
    const home = await this.call("realpath", ".");
    return { info: `${this.t.user}@${this.t.host} · home ${home}`, hostKey: this.hostKey };
  }

  async roots() {
    await this.prepare();
    const home = await this.call("realpath", ".").catch(() => "/");
    const out = [{ name: "Home", path: home, kind: "dir", label: home }];
    if (home !== "/") out.push({ name: "/", path: "/", kind: "drive", label: "Root server" });
    return out;
  }

  async list(dir) {
    await this.prepare();
    const items = await this.call("readdir", dir);
    return items
      .filter((x) => x.attrs.isDirectory() && !x.filename.startsWith("."))
      .map((x) => ({ name: x.filename, path: this.join(dir, x.filename), kind: "dir" }))
      .sort((a, b) => a.name.localeCompare(b.name, "id", { numeric: true, sensitivity: "base" }));
  }

  async space() {
    return null;
  }

  async mkdir(dir) {
    await this.prepare();
    await this.call("mkdir", dir);
  }

  async mkdirp(dir) {
    await this.prepare();
    const parts = dir.replace(/\\/g, "/").split("/").filter(Boolean);
    let cur = dir.startsWith("/") ? "/" : "";
    for (const seg of parts) {
      cur = cur ? posix.join(cur, seg) : seg;
      try {
        const st = await this.call("stat", cur);
        if (!st.isDirectory()) throw new Error(`Bukan folder di server: ${cur}`);
      } catch (e) {
        if (/Bukan folder/.test(e.message)) throw e;
        try {
          await this.call("mkdir", cur);
        } catch (e2) {
          throw new Error(`Tidak bisa membuat folder "${cur}" di server: ${e2.message}`);
        }
      }
    }
  }

  async writable(dir) {
    await this.mkdirp(dir);
    const probe = this.join(dir, `.baseup-probe-${Date.now()}`);
    await new Promise((resolve, reject) => {
      const ws = this.sftp.createWriteStream(probe);
      ws.on("error", (e) => reject(sftpError(e, this.t)));
      ws.on("close", resolve);
      ws.end("ok");
    });
    await this.call("unlink", probe).catch(() => {});
  }

  // Unduh file (dipakai restore).
  async download(remote, local, onBytes) {
    await this.prepare();
    let last = 0;
    await this.call("fastGet", remote, local, {
      step: (done) => {
        if (onBytes) onBytes(done - last);
        last = done;
      },
    });
  }

  async upload(local, remote, onBytes) {
    await this.prepare();
    await this.mkdirp(this.dirname(remote));
    const part = remote + ".part";
    let last = 0;
    await this.call("fastPut", local, part, {
      step: (done) => {
        if (onBytes) onBytes(done - last);
        last = done;
      },
    });
    await this.call("unlink", remote).catch(() => {});
    await this.call("rename", part, remote);
  }

  async listFiles(dir) {
    await this.prepare();
    let items = [];
    try {
      items = await this.call("readdir", dir);
    } catch {
      return [];
    }
    return items.filter((x) => x.attrs.isFile()).map((x) => ({ name: x.filename, size: x.attrs.size, mtimeMs: x.attrs.mtime * 1000 }));
  }

  async remove(file) {
    await this.prepare();
    await this.call("unlink", file);
  }
}

module.exports = { SftpTarget };
