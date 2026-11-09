"use strict";
// Klien Google Drive & OneDrive diuji terhadap API tiruan (fetch diganti).
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { isolate, core } = require("./helpers");

const dir = isolate("cloud");
const store = core("store");
const { CloudTarget } = core("targets/cloud");
const { remoteRetention } = core("targets");

const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", ...headers } });
const big = path.join(dir, "big.zip");
const DATA = crypto.randomBytes(25 * 1024 * 1024 + 123); // 3 potongan upload @10 MB
fs.writeFileSync(big, DATA);

// Google Drive v3 tiruan: folder & file disimpan di Map, upload resumable per potongan.
function fakeGoogle() {
  const files = new Map([["root", { id: "root", name: "", folder: true, parents: [] }]]);
  const sessions = new Map();
  const st = { files, chunks: [], tokenCalls: 0 };
  let seq = 0;
  st.fetch = async (url, opt = {}) => {
    const u = new URL(url);
    const h = opt.headers || {};
    const method = opt.method || "GET";
    if (u.href.startsWith("https://oauth2.googleapis.com/token")) {
      st.tokenCalls++;
      const b = new URLSearchParams(opt.body);
      if (b.get("refresh_token") !== "RT" || b.get("client_secret") !== "SEC") return json({ error: "invalid_grant" }, 400);
      return json({ access_token: "AT", expires_in: 3600 });
    }
    if (u.hostname === "upload.example") {
      const s = sessions.get(u.pathname);
      const [, a, b, total] = /bytes (\d+)-(\d+)\/(\d+)/.exec(h["Content-Range"]);
      st.chunks.push(+b - +a + 1);
      s.data.push(Buffer.from(opt.body));
      if (+b + 1 < +total) return new Response(null, { status: 308 });
      const data = Buffer.concat(s.data);
      const f = { id: "f" + ++seq, name: s.name, parents: s.parents, size: String(data.length), modifiedTime: new Date().toISOString(), data };
      files.set(f.id, f);
      return json({ id: f.id });
    }
    if (h.Authorization !== "Bearer AT") return json({ error: { message: "unauth" } }, 401);
    if (u.pathname === "/upload/drive/v3/files") {
      const id = "/s" + ++seq;
      sessions.set(id, { ...JSON.parse(opt.body), data: [] });
      return new Response(null, { status: 200, headers: { location: "https://upload.example" + id } });
    }
    if (u.pathname === "/drive/v3/about") return json({ user: { emailAddress: "a@b.c" }, storageQuota: { limit: "1000000000", usage: "999000000" } });
    if (u.pathname === "/drive/v3/files" && method === "GET") {
      const q = u.searchParams.get("q");
      const parent = /'([^']+)' in parents/.exec(q)[1];
      const name = (/name='([^']+)'/.exec(q) || [])[1];
      let list = [...files.values()].filter((f) => f.parents.includes(parent));
      if (name) list = list.filter((f) => f.name === name);
      if (/mimeType='application/.test(q)) list = list.filter((f) => f.folder);
      if (/mimeType!=/.test(q)) list = list.filter((f) => !f.folder);
      return json({ files: list.map((f) => ({ id: f.id, name: f.name, size: f.size, modifiedTime: f.modifiedTime || new Date().toISOString() })) });
    }
    if (u.pathname === "/drive/v3/files" && method === "POST") {
      const b = JSON.parse(opt.body);
      const f = { id: "f" + ++seq, name: b.name, parents: b.parents, folder: !!b.mimeType };
      files.set(f.id, f);
      return json({ id: f.id });
    }
    const one = /^\/drive\/v3\/files\/([^/]+)$/.exec(u.pathname);
    if (one && method === "DELETE") {
      files.delete(one[1]);
      return new Response(null, { status: 204 });
    }
    if (one && u.searchParams.get("alt") === "media") return new Response(files.get(one[1]).data, { status: 200 });
    return json({ error: { message: `tidak ditiru: ${method} ${u.pathname}` } }, 404);
  };
  return st;
}

// Microsoft Graph (OneDrive) tiruan: item disimpan per path, refresh token berputar.
function fakeGraph() {
  const items = new Map([["", { folder: {} }]]);
  const sessions = new Map();
  const st = { items, rt: "RT1" };
  let seq = 0;
  const pathOf = (u) => {
    const p = decodeURIComponent(u.pathname);
    const m = /\/root:\/(.*?):(\/.*)?$/.exec(p);
    return m ? { p: m[1], rest: m[2] || "" } : { p: "", rest: p.replace(/.*\/root/, "") };
  };
  st.fetch = async (url, opt = {}) => {
    const u = new URL(url);
    const method = opt.method || "GET";
    const h = opt.headers || {};
    if (u.hostname === "login.microsoftonline.com") {
      const b = new URLSearchParams(opt.body);
      if (b.get("refresh_token") !== st.rt) return json({ error: "invalid_grant" }, 400);
      st.rt = "RT" + (Number(st.rt.slice(2)) + 1);
      return json({ access_token: "AT", refresh_token: st.rt, expires_in: 3600 });
    }
    if (u.hostname === "up.example") {
      const s = sessions.get(u.pathname);
      const [, , b, total] = /bytes (\d+)-(\d+)\/(\d+)/.exec(h["Content-Range"]);
      s.data.push(Buffer.from(opt.body));
      if (+b + 1 < +total) return json({}, 202);
      const data = Buffer.concat(s.data);
      items.set(s.p, { file: {}, size: data.length, data, lastModifiedDateTime: new Date().toISOString() });
      return json({ id: "x" }, 201);
    }
    if (h.Authorization !== "Bearer AT") return json({ error: { message: "unauth" } }, 401);
    if (u.pathname === "/v1.0/me/drive") return json({ owner: { user: { displayName: "Andi" } }, quota: { total: 5e9, remaining: 4e9 } });
    const { p, rest } = pathOf(u);
    if (rest === "/children" && method === "GET") {
      if (!items.has(p)) return json({ error: { message: "notfound" } }, 404);
      const pre = p ? p + "/" : "";
      const kids = [...items.entries()].filter(([k]) => k && k.startsWith(pre) && !k.slice(pre.length).includes("/"));
      return json({ value: kids.map(([k, v]) => ({ name: k.slice(pre.length), folder: v.folder, file: v.file, size: v.size, lastModifiedDateTime: v.lastModifiedDateTime })) });
    }
    if (rest === "/children" && method === "POST") {
      const k = (p ? p + "/" : "") + JSON.parse(opt.body).name;
      if (items.has(k)) return json({ error: { message: "exists" } }, 409);
      if (!items.has(p)) return json({ error: { message: "parent" } }, 404);
      items.set(k, { folder: {} });
      return json({}, 201);
    }
    if (rest === "/createUploadSession") {
      const id = "/u" + ++seq;
      sessions.set(id, { p, data: [] });
      return json({ uploadUrl: "https://up.example" + id });
    }
    if (rest === "/content" && method === "PUT") {
      items.set(p, { file: {}, size: 0 });
      return json({}, 201);
    }
    if (rest === "/content" && method === "GET") return new Response(items.get(p).data, { status: 200 });
    if (method === "DELETE") {
      items.delete(p);
      return new Response(null, { status: 204 });
    }
    return json({ error: { message: `tidak ditiru ${method} ${u.pathname}` } }, 404);
  };
  return st;
}

test("Google Drive: folder, upload per potongan, retensi, unduh, kuota, token", async () => {
  const g = fakeGoogle();
  global.fetch = g.fetch;
  const gd = new CloudTarget({ type: "gdrive", refreshToken: "RT", clientId: "CID", clientSecret: "SEC" });
  assert.equal((await gd.test()).info, "Google Drive · a@b.c");

  await gd.writable("/Backups/Kantor");
  const folders = [...g.files.values()].filter((f) => f.folder && f.id !== "root").map((f) => f.name);
  assert.deepEqual(folders, ["Backups", "Kantor"]);
  assert.ok(![...g.files.values()].some((f) => /probe/.test(f.name)), "file uji tulis dihapus");

  let sent = 0;
  await gd.upload(big, "/Backups/Kantor/db_2026-11-01_02-00-00.zip", (n) => (sent += n));
  assert.deepEqual(g.chunks, [10485760, 10485760, 5243003]);
  assert.equal(sent, DATA.length);
  assert.equal((await gd.listFiles("/Backups/Kantor"))[0].size, DATA.length);

  const back = path.join(dir, "unduh-google.zip");
  await gd.download("/Backups/Kantor/db_2026-11-01_02-00-00.zip", back);
  assert.ok(fs.readFileSync(back).equals(DATA), "hasil unduh identik");

  fs.writeFileSync(path.join(dir, "s.zip"), "x");
  for (const d of ["2026-10-30", "2026-10-31"]) await gd.upload(path.join(dir, "s.zip"), `/Backups/Kantor/db_${d}_02-00-00.zip`);
  const removed = await remoteRetention(gd, "/Backups/Kantor", "db", "\\.zip", { mode: "count", value: 2 });
  assert.deepEqual(removed, ["db_2026-10-30_02-00-00.zip"]);

  assert.deepEqual(await gd.space(), { total: 1e9, free: 1e6 });
  assert.equal(g.tokenCalls, 1, "access token dipakai ulang");
  const revoked = new CloudTarget({ type: "gdrive", refreshToken: "SALAH", clientId: "CID", clientSecret: "SEC" });
  await assert.rejects(revoked.test(), /hubungkan ulang/);
});

test("OneDrive: refresh token baru disimpan, upload sesi, unduh, hapus, kuota", async () => {
  const ms = fakeGraph();
  global.fetch = ms.fetch;
  const cfg = store.loadConfig();
  cfg.targets = [{ id: "tg1", type: "onedrive", refreshToken: store.encrypt("RT1"), clientId: "CID" }];
  store.saveConfig(cfg);
  const od = new CloudTarget({ id: "tg1", type: "onedrive", refreshToken: "RT1", clientId: "CID" });

  assert.equal((await od.test()).info, "OneDrive · Andi");
  assert.equal(store.decrypt(store.loadConfig().targets[0].refreshToken), "RT2", "token berputar tersimpan terenkripsi");

  await od.writable("/Baseup/DB");
  assert.ok(ms.items.has("Baseup/DB") && ![...ms.items.keys()].some((k) => /probe/.test(k)));
  const remote = "/Baseup/DB/db_2026-11-01_02-00-00.zip";
  await od.upload(big, remote);
  assert.ok(ms.items.get(remote.slice(1)).data.equals(DATA));
  assert.equal((await od.listFiles("/Baseup/DB"))[0].size, DATA.length);
  assert.deepEqual((await od.list("/Baseup")).map((x) => x.name), ["DB"]);

  const back = path.join(dir, "unduh-onedrive.zip");
  await od.download(remote, back);
  assert.ok(fs.readFileSync(back).equals(DATA));

  await od.remove(remote);
  assert.ok(!ms.items.has(remote.slice(1)));
  assert.equal((await od.space()).free, 4e9);
});
