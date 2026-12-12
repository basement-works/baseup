"use strict";
// Pemeriksa & pengunduh update. Sumber update memakai format standar electron-builder
// (latest.yml berisi versi, nama installer, SHA-512, ukuran), dari salah satu:
//   github:pemilik/repo        -> rilis terbaru di GitHub Releases (repo publik)
//   https://host/folder         -> latest.yml & installer di URL tersebut (website, S3, R2, ...)
//   \\server\share\folder       -> folder lokal / jaringan (praktis untuk kantor)
// Installer yang diunduh selalu dicocokkan SHA-512 & ukurannya sebelum boleh dipasang.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Readable, Transform } = require("stream");
const { pipeline } = require("stream/promises");

const FEED = "latest.yml";
const USER_AGENT = "Baseup-Updater";

// ---------- Sumber ----------
// Installer dijalankan sebagai Administrator, dan hash-nya berasal dari feed yang sama:
// lewat HTTP biasa, siapa pun di jaringan bisa mengganti keduanya. Wajib HTTPS
// (kecuali localhost, untuk pengujian).
function assertSecureUrl(url) {
  const u = new URL(url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local))
    throw new Error("Sumber update harus memakai HTTPS agar file update tidak bisa diganti di jaringan.");
}

function parseSource(raw) {
  const s = String(raw || "").trim();
  if (!s) throw new Error("Sumber update belum diatur.");
  const gh = /^(?:github:|https?:\/\/github\.com\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(s);
  if (gh) return { type: "github", owner: gh[1], repo: gh[2], label: `GitHub ${gh[1]}/${gh[2]}` };
  if (/^https?:\/\//i.test(s)) {
    assertSecureUrl(s);
    const feed = /\.ya?ml$/i.test(s) ? s : `${s.replace(/\/+$/, "")}/${FEED}`;
    return { type: "url", feed, label: new URL(feed).host };
  }
  const feed = /\.ya?ml$/i.test(s) ? s : path.join(s, FEED);
  return { type: "folder", feed, label: path.dirname(feed) };
}

// ---------- latest.yml ----------
// Pembaca YAML kecil untuk struktur latest.yml dari electron-builder:
// kunci tingkat atas, daftar "files" berisi map, dan blok teks "releaseNotes: |".
function parseFeed(text) {
  const out = { files: [] };
  const unquote = (v) => v.trim().replace(/^(['"])([\s\S]*)\1$/, "$2");
  const lines = String(text).replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const top = /^([A-Za-z]\w*):\s*(.*)$/.exec(line);
    if (!top) continue;
    const [, key, value] = top;
    if (key === "files") {
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) {
        const m = /^\s+(-\s+)?(\w+):\s*(.*)$/.exec(lines[++i]);
        if (!m) continue;
        if (m[1] || !out.files.length) out.files.push({});
        out.files[out.files.length - 1][m[2]] = unquote(m[3]);
      }
    } else if (value.trim() === "|" || value.trim() === ">") {
      const block = [];
      while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]) || lines[i + 1] === "")) block.push(lines[++i].replace(/^ {2}/, ""));
      out[key] = block.join("\n").trim();
    } else out[key] = unquote(value);
  }
  for (const f of out.files) if (f.size) f.size = Number(f.size);
  if (!out.version) throw new Error("latest.yml tidak valid: versi tidak ditemukan.");
  const main = out.files.find((f) => /\.exe$/i.test(f.url || "")) || out.files[0] || { url: out.path, sha512: out.sha512 };
  if (!main || !main.url || !main.sha512) throw new Error("latest.yml tidak valid: data installer tidak lengkap.");
  return { version: out.version, releaseDate: out.releaseDate || null, notes: out.releaseNotes || "", file: main };
}

// ---------- Versi ----------
// Membandingkan versi semver sederhana (1.8.0, 1.8.0-beta.2). Hasil: <0, 0, >0.
function compareVersions(a, b) {
  const parse = (v) => {
    const [main, pre] = String(v).replace(/^v/i, "").split("-", 2);
    return { nums: main.split(".").map((n) => Number(n) || 0), pre: pre || null };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) if ((x.nums[i] || 0) !== (y.nums[i] || 0)) return (x.nums[i] || 0) - (y.nums[i] || 0);
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1; // rilis final lebih baru dari pra-rilis
  if (!y.pre) return -1;
  return x.pre.localeCompare(y.pre, "en", { numeric: true });
}

// ---------- Akses jaringan / file ----------
async function httpGet(url, fetchImpl, accept) {
  const res = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT, Accept: accept || "*/*" } });
  if (res.status === 404) {
    const e = new Error("tidak ditemukan (404)");
    e.status = 404;
    throw e;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

async function readText(location, kind, fetchImpl) {
  if (kind === "folder") return fs.promises.readFile(location, "utf8");
  return (await httpGet(location, fetchImpl)).text();
}

// GitHub Releases: rilis terbaru + aset latest.yml & installer-nya.
async function githubRelease(src, fetchImpl) {
  let rel;
  try {
    rel = await (await httpGet(`https://api.github.com/repos/${src.owner}/${src.repo}/releases/latest`, fetchImpl, "application/vnd.github+json")).json();
  } catch (e) {
    if (e.status === 404) throw new Error(`Rilis tidak ditemukan di ${src.owner}/${src.repo}. Repository harus publik dan punya rilis yang memuat ${FEED}.`);
    throw e;
  }
  const asset = (name) => (rel.assets || []).find((a) => a.name === name);
  const feedAsset = asset(FEED);
  if (!feedAsset) throw new Error(`Rilis ${rel.tag_name} tidak memuat ${FEED}. Unggah file itu dari folder hasil build.`);
  const feed = parseFeed(await readText(feedAsset.browser_download_url, "url", fetchImpl));
  const exe = asset(feed.file.url) || asset(feed.file.url.replace(/ /g, "-"));
  if (!exe) throw new Error(`Rilis ${rel.tag_name} tidak memuat installer ${feed.file.url}.`);
  return { ...feed, notes: rel.body || feed.notes, location: exe.browser_download_url, kind: "url" };
}

// -> { available, current, version, releaseDate, notes, size, sha512, location, kind, source }
async function checkForUpdate(rawSource, currentVersion, { fetchImpl = fetch } = {}) {
  const src = parseSource(rawSource);
  let info;
  if (src.type === "github") info = await githubRelease(src, fetchImpl);
  else {
    let text;
    try {
      text = await readText(src.feed, src.type, fetchImpl);
    } catch (e) {
      if (e.code === "ENOENT" || e.status === 404) throw new Error(`${FEED} tidak ditemukan di ${src.label}.`);
      throw new Error(`Sumber update tidak bisa diakses (${src.label}): ${e.message}`);
    }
    const feed = parseFeed(text);
    const location = src.type === "url" ? new URL(feed.file.url, src.feed).href : path.join(path.dirname(src.feed), feed.file.url);
    if (src.type === "url") assertSecureUrl(location);
    info = { ...feed, location, kind: src.type };
  }
  return {
    available: compareVersions(info.version, currentVersion) > 0,
    current: currentVersion,
    version: info.version,
    releaseDate: info.releaseDate,
    notes: info.notes,
    size: info.file.size || null,
    sha512: info.file.sha512,
    fileName: path.basename(info.file.url),
    location: info.location,
    kind: info.kind,
    source: src.label,
  };
}

// ---------- Unduh & verifikasi ----------
// Menyalin installer ke `dest` sambil menghitung SHA-512; file dihapus bila tidak cocok.
async function downloadUpdate(info, dest, { signal, onProgress, fetchImpl = fetch } = {}) {
  const hash = crypto.createHash("sha512");
  let got = 0;
  const meter = new Transform({
    transform(chunk, _e, cb) {
      hash.update(chunk);
      got += chunk.length;
      if (onProgress) onProgress(got, info.size);
      cb(null, chunk);
    },
  });
  const tmp = `${dest}.part`;
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  try {
    const source =
      info.kind === "folder" ? fs.createReadStream(info.location) : Readable.fromWeb((await fetchImpl(info.location, { headers: { "User-Agent": USER_AGENT }, signal })).body);
    await pipeline(source, meter, fs.createWriteStream(tmp), signal ? { signal } : {});
    if (info.size && got !== info.size) throw new Error(`ukuran tidak cocok (${got} dari ${info.size} byte)`);
    if (hash.digest("base64") !== info.sha512) throw new Error("checksum SHA-512 tidak cocok");
    await fs.promises.rm(dest, { force: true });
    await fs.promises.rename(tmp, dest);
    return dest;
  } catch (e) {
    await fs.promises.rm(tmp, { force: true }).catch(() => {});
    if (signal && signal.aborted) throw new Error("Unduhan dibatalkan.");
    throw new Error(`File update tidak valid, tidak dipasang: ${e.message}`);
  }
}

module.exports = { parseSource, parseFeed, compareVersions, checkForUpdate, downloadUpdate };
