"use strict";
// Lokasi simpan SFTP diuji terhadap server SSH sungguhan di memori (127.0.0.1, port acak).
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { Server, utils } = require("ssh2");
const { isolate, core } = require("./helpers");

isolate("sftp-data");
const { SftpTarget } = require("../src/core/targets/sftp");

const { OPEN_MODE, STATUS_CODE, flagsToString } = utils.sftp;

/** Server SFTP kecil: path "/" dipetakan ke folder root. */
function startServer(root, { hostKeys = [utils.generateKeyPairSync("ed25519").private], port = 0, seen = {} } = {}) {
  const real = (p) => path.join(root, path.posix.resolve("/", p));
  const server = new Server({ hostKeys }, (client) => {
    client.on("error", () => {});
    client.on("authentication", (ctx) => {
      seen.auth = (seen.auth || 0) + 1;
      if (ctx.method === "password" && ctx.username === "backup" && ctx.password === "rahasia") ctx.accept();
      else ctx.reject(["password"]);
    });
    client.on("session", (accept) =>
      accept().on("sftp", (acceptSftp) => {
        const s = acceptSftp();
        const open = new Map();
        let n = 0;
        const handle = (v) => {
          const h = Buffer.alloc(4);
          h.writeUInt32BE(n++);
          open.set(h.toString("hex"), v);
          return h;
        };
        const get = (h) => open.get(h.toString("hex"));
        const attrs = (st) => ({ mode: st.mode, uid: 0, gid: 0, size: st.size, atime: Math.floor(st.atimeMs / 1000), mtime: Math.floor(st.mtimeMs / 1000) });
        // jalankan operasi; error file dipetakan ke kode status SFTP
        const run = (id, fn) => {
          try {
            fn();
          } catch (e) {
            s.status(id, e.code === "ENOENT" ? STATUS_CODE.NO_SUCH_FILE : STATUS_CODE.FAILURE);
          }
        };
        const ok = (id) => s.status(id, STATUS_CODE.OK);
        const stat = (id, p) => run(id, () => s.attrs(id, attrs(fs.statSync(real(p)))));
        s.on("REALPATH", (id, p) => s.name(id, [{ filename: path.posix.resolve("/", p), longname: "", attrs: {} }]));
        s.on("STAT", stat);
        s.on("LSTAT", stat);
        s.on("MKDIR", (id, p) => run(id, () => (fs.mkdirSync(real(p)), ok(id))));
        s.on("REMOVE", (id, p) => run(id, () => (fs.unlinkSync(real(p)), ok(id))));
        s.on("RENAME", (id, a, b) => run(id, () => (fs.renameSync(real(a), real(b)), ok(id))));
        s.on("OPEN", (id, p, flags) => run(id, () => s.handle(id, handle({ fd: fs.openSync(real(p), flagsToString(flags & ~OPEN_MODE.EXCL)) }))));
        s.on("FSTAT", (id, h) => run(id, () => s.attrs(id, attrs(fs.fstatSync(get(h).fd)))));
        s.on("FSETSTAT", ok);
        s.on("SETSTAT", ok);
        s.on("WRITE", (id, h, off, data) => run(id, () => (fs.writeSync(get(h).fd, data, 0, data.length, off), ok(id))));
        s.on("READ", (id, h, off, len) =>
          run(id, () => {
            const buf = Buffer.alloc(len);
            const got = fs.readSync(get(h).fd, buf, 0, len, off);
            if (got) s.data(id, buf.subarray(0, got));
            else s.status(id, STATUS_CODE.EOF);
          }),
        );
        s.on("OPENDIR", (id, p) =>
          run(id, () => {
            const dir = real(p);
            s.handle(id, handle({ items: fs.readdirSync(dir).map((f) => ({ filename: f, longname: f, attrs: attrs(fs.statSync(path.join(dir, f))) })) }));
          }),
        );
        s.on("READDIR", (id, h) => {
          const d = get(h);
          if (!d.items.length) return s.status(id, STATUS_CODE.EOF);
          s.name(id, d.items.splice(0));
        });
        s.on("CLOSE", (id, h) => run(id, () => (get(h).fd !== undefined && fs.closeSync(get(h).fd), open.delete(h.toString("hex")), ok(id))));
      }),
    );
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, port: server.address().port })));
}

test("SFTP: unggah, daftar, unduh, timpa, dan hapus", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "baseup-sftp-"));
  const root = path.join(dir, "root");
  fs.mkdirSync(root);
  const { server, port } = await startServer(root);
  const t = new SftpTarget({ host: "127.0.0.1", port, user: "backup", password: "rahasia" });
  try {
    assert.match((await t.test()).info, /home \/$/);
    await t.writable("/cadangan/harian");
    assert.deepEqual(fs.readdirSync(path.join(root, "cadangan/harian")), [], "berkas uji tulis dibersihkan");

    // lebih besar dari satu jendela SSH (2 MB) agar kontrol alirnya ikut teruji
    const data = crypto.randomBytes(5 * 1024 * 1024 + 7);
    const src = path.join(dir, "a.zip");
    fs.writeFileSync(src, data);
    let sent = 0;
    await t.upload(src, "/cadangan/harian/a.zip", (b) => (sent += b));
    assert.equal(sent, data.length);

    const files = await t.listFiles("/cadangan/harian");
    assert.deepEqual(files.map((f) => [f.name, f.size]), [["a.zip", data.length]], "tidak ada sisa .part");
    assert.deepEqual((await t.list("/cadangan")).map((d) => d.path), ["/cadangan/harian"]);

    const back = path.join(dir, "b.zip");
    await t.download("/cadangan/harian/a.zip", back);
    assert.ok(fs.readFileSync(back).equals(data));

    fs.writeFileSync(src, "baru");
    await t.upload(src, "/cadangan/harian/a.zip");
    assert.equal(fs.readFileSync(path.join(root, "cadangan/harian/a.zip"), "utf8"), "baru");

    await t.remove("/cadangan/harian/a.zip");
    assert.deepEqual(await t.listFiles("/cadangan/harian"), []);
  } finally {
    await t.close();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SFTP: password salah memberi pesan yang jelas", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "baseup-sftp-"));
  const { server, port } = await startServer(dir);
  const t = new SftpTarget({ host: "127.0.0.1", port, user: "backup", password: "salah" });
  try {
    await assert.rejects(t.prepare(), /Username, password, atau private key salah/);
  } finally {
    await t.close();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SFTP: kunci server diingat dari kenalan pertama, dan server yang berbeda ditolak", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "baseup-sftp-"));
  const store = core("store");
  const { targetFor } = core("targets/index");
  const rsa = utils.generateKeyPairSync("rsa", { bits: 2048 }).private;
  const ed = utils.generateKeyPairSync("ed25519").private;
  let { server, port } = await startServer(dir, { hostKeys: [rsa] });
  const cfg = store.loadConfig();
  cfg.targets = [{ id: "t1", type: "sftp", name: "VPS", host: "127.0.0.1", port, user: "backup", password: store.encrypt("rahasia") }];
  store.saveConfig(cfg);
  const connect = async () => {
    const t = targetFor(store.loadConfig(), "t1");
    try {
      return await t.test();
    } finally {
      await t.close();
    }
  };
  const restart = async (hostKeys, seen) => {
    await new Promise((r) => server.close(r));
    ({ server } = await startServer(dir, { hostKeys, port, seen }));
  };
  try {
    const first = await connect();
    assert.match(first.hostKey, /^ssh-rsa SHA256:[\w+/]{43}$/);
    assert.equal(store.loadConfig().targets[0].hostKey, first.hostKey, "tersimpan otomatis");

    // server yang sama menambah jenis kunci baru: bukan perubahan identitas
    await restart([ed, rsa]);
    assert.equal((await connect()).hostKey, first.hostKey);

    for (const impostor of [[utils.generateKeyPairSync("rsa", { bits: 2048 }).private], [ed]]) {
      const seen = {};
      await restart(impostor, seen);
      await assert.rejects(connect(), (e) => e.code === "HOST_KEY_CHANGED" && /Identitas server/.test(e.message));
      assert.equal(seen.auth, undefined, "password tidak pernah dikirim");
    }
    assert.equal(store.loadConfig().targets[0].hostKey, first.hostKey);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
