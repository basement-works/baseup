"use strict";
// Pemeriksa update: sumber, latest.yml, versi, GitHub Releases, unduh + verifikasi SHA-512.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { isolate, core } = require("./helpers");

const dir = isolate("update");
const u = core("update");

const INSTALLER = crypto.randomBytes(300000);
const SHA = crypto.createHash("sha512").update(INSTALLER).digest("base64");
const feedYml = (version, extra = "") => `version: ${version}
files:
  - url: Baseup-${version}.exe
    sha512: ${SHA}
    size: ${INSTALLER.length}
path: Baseup-${version}.exe
sha512: ${SHA}
releaseDate: '2026-11-12T07:05:32.396Z'
${extra}`;

test("sumber update: github, URL, folder", () => {
  assert.deepEqual(u.parseSource("github:basement-works/baseup"), { type: "github", owner: "basement-works", repo: "baseup", label: "GitHub basement-works/baseup" });
  assert.equal(u.parseSource("https://github.com/basement-works/baseup.git").type, "github");
  assert.equal(u.parseSource("https://cdn.contoh.id/baseup/").feed, "https://cdn.contoh.id/baseup/latest.yml");
  assert.equal(u.parseSource("https://cdn.contoh.id/x/latest.yml").feed, "https://cdn.contoh.id/x/latest.yml");
  assert.equal(u.parseSource("\\\\server\\update").type, "folder");
  assert.throws(() => u.parseSource(""), /belum diatur/);
});

test("latest.yml electron-builder + catatan rilis", () => {
  const f = u.parseFeed(feedYml("1.8.0", "releaseNotes: |\n  - Restore satu klik\n  - Enkripsi AES-256\n"));
  assert.equal(f.version, "1.8.0");
  assert.equal(f.file.url, "Baseup-1.8.0.exe");
  assert.equal(f.file.size, INSTALLER.length);
  assert.equal(f.file.sha512, SHA);
  assert.equal(f.notes, "- Restore satu klik\n- Enkripsi AES-256");
  assert.throws(() => u.parseFeed("files: []"), /versi tidak ditemukan/);
});

test("perbandingan versi", () => {
  assert.ok(u.compareVersions("1.8.0", "1.7.1") > 0);
  assert.ok(u.compareVersions("1.7.10", "1.7.9") > 0);
  assert.equal(u.compareVersions("v1.7.1", "1.7.1"), 0);
  assert.ok(u.compareVersions("1.8.0", "1.8.0-beta.2") > 0);
  assert.ok(u.compareVersions("1.8.0-beta.10", "1.8.0-beta.2") > 0);
});

test("folder jaringan: ada update, versi terbaru, unduh terverifikasi, file rusak ditolak", async () => {
  const feed = path.join(dir, "feed");
  fs.mkdirSync(feed);
  fs.writeFileSync(path.join(feed, "latest.yml"), feedYml("1.8.0"));
  fs.writeFileSync(path.join(feed, "Baseup-1.8.0.exe"), INSTALLER);

  const info = await u.checkForUpdate(feed, "1.7.1");
  assert.equal(info.available, true);
  assert.equal(info.version, "1.8.0");
  assert.equal((await u.checkForUpdate(feed, "1.8.0")).available, false);

  const seen = [];
  const dest = await u.downloadUpdate(info, path.join(dir, "dl", "Baseup-1.8.0.exe"), { onProgress: (got) => seen.push(got) });
  assert.ok(fs.readFileSync(dest).equals(INSTALLER));
  assert.equal(seen[seen.length - 1], INSTALLER.length);

  const bad = Buffer.from(INSTALLER);
  bad[100] ^= 1;
  fs.writeFileSync(path.join(feed, "Baseup-1.8.0.exe"), bad);
  const target = path.join(dir, "dl2", "Baseup-1.8.0.exe");
  await assert.rejects(u.downloadUpdate(info, target), /checksum SHA-512 tidak cocok/);
  assert.ok(!fs.existsSync(target) && !fs.existsSync(`${target}.part`), "file rusak tidak tertinggal");

  await assert.rejects(u.checkForUpdate(path.join(dir, "kosong"), "1.7.1"), /latest\.yml tidak ditemukan/);
});

test("URL & GitHub Releases (fetch tiruan), termasuk repo privat", async () => {
  const fake = (routes) => async (url) => {
    const r = routes[url];
    if (!r) return new Response("not found", { status: 404 });
    return new Response(typeof r === "string" || Buffer.isBuffer(r) ? r : JSON.stringify(r), { status: 200 });
  };
  const viaUrl = await u.checkForUpdate("https://cdn.contoh.id/baseup", "1.7.1", { fetchImpl: fake({ "https://cdn.contoh.id/baseup/latest.yml": feedYml("1.9.0") }) });
  assert.equal(viaUrl.location, "https://cdn.contoh.id/baseup/Baseup-1.9.0.exe");

  const routes = {
    "https://api.github.com/repos/basement-works/baseup/releases/latest": {
      tag_name: "v1.9.0",
      body: "## Baru\n- Tombol periksa update",
      assets: [
        { name: "latest.yml", browser_download_url: "https://dl/latest.yml" },
        { name: "Baseup-1.9.0.exe", browser_download_url: "https://dl/Baseup-1.9.0.exe" },
      ],
    },
    "https://dl/latest.yml": feedYml("1.9.0"),
    "https://dl/Baseup-1.9.0.exe": INSTALLER,
  };
  const gh = await u.checkForUpdate("github:basement-works/baseup", "1.7.1", { fetchImpl: fake(routes) });
  assert.equal(gh.available, true);
  assert.equal(gh.notes, "## Baru\n- Tombol periksa update");
  assert.equal(gh.location, "https://dl/Baseup-1.9.0.exe");
  const dest = await u.downloadUpdate(gh, path.join(dir, "gh", "Baseup-1.9.0.exe"), { fetchImpl: fake(routes) });
  assert.ok(fs.readFileSync(dest).equals(INSTALLER));

  await assert.rejects(u.checkForUpdate("github:basement-works/privat", "1.7.1", { fetchImpl: fake({}) }), /harus publik/);
});

test("store.readJson membaca JSON ber-BOM (hasil skrip PowerShell 5)", () => {
  const store = core("store");
  const f = path.join(dir, "bom.json");
  fs.writeFileSync(f, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"ok":true,"version":"1.8.1"}')]));
  assert.deepEqual(store.readJson(f, null), { ok: true, version: "1.8.1" });
});
