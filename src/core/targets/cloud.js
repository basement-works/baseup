"use strict";
// Lokasi simpan: Google Drive dan OneDrive, langsung lewat API resminya.
// Path di target ini berbentuk "Folder/Sub" relatif dari root drive ("/" = root).
// Akses memakai refresh token OAuth yang didapat saat akun dihubungkan (oauth.js).
const fs = require("fs");
const { Readable, Transform } = require("stream");
const { pipeline } = require("stream/promises");
const store = require("../store");

const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const MS_TOKEN = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
const DRIVE = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const GRAPH = "https://graph.microsoft.com/v1.0/me/drive";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const CHUNK = 10 * 1024 * 1024; // kelipatan 256 KiB (Google) dan 320 KiB (OneDrive)

const clean = (p) =>
  String(p || "")
    .replace(/\\/g, "/")
    .split("/")
    .filter(Boolean)
    .join("/");
const qstr = (s) => String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
const encPath = (p) => clean(p).split("/").map(encodeURIComponent).join("/");

async function readError(res) {
  const text = await res.text().catch(() => "");
  try {
    const j = JSON.parse(text);
    return (j.error && (j.error.message || j.error_description || j.error)) || j.error_description || text;
  } catch {
    return text || res.statusText;
  }
}

class CloudTarget {
  constructor(t) {
    this.type = t.type; // gdrive | onedrive
    this.google = t.type === "gdrive";
    this.fs = false;
    this.sep = "/";
    this.t = t;
    this.access = null;
    this.ids = new Map([["", "root"]]); // cache path -> id folder (Google)
  }

  join(...p) {
    return "/" + clean(p.join("/"));
  }
  dirname(p) {
    const s = clean(p);
    return "/" + (s.includes("/") ? s.slice(0, s.lastIndexOf("/")) : "");
  }
  async prepare() {}
  async close() {}

  // ---------- Token ----------
  async token() {
    if (this.access && Date.now() < this.access.until) return this.access.value;
    if (!this.t.refreshToken) throw new Error("Akun belum dihubungkan. Buka lokasi simpan ini lalu klik Hubungkan akun.");
    const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: this.t.refreshToken, client_id: this.t.clientId || "" });
    if (this.google) body.set("client_secret", this.t.clientSecret || "");
    else body.set("scope", "offline_access Files.ReadWrite User.Read");
    const res = await fetch(this.google ? GOOGLE_TOKEN : MS_TOKEN, { method: "POST", body });
    if (!res.ok) {
      const msg = await readError(res);
      if (/invalid_grant|expired|revoked/i.test(msg)) throw new Error("Izin akses akun sudah kedaluwarsa atau dicabut. Buka lokasi simpan ini lalu hubungkan ulang akun.");
      throw new Error(`Gagal memperbarui token: ${msg}`);
    }
    const j = await res.json();
    this.access = { value: j.access_token, until: Date.now() + (Number(j.expires_in) || 3600) * 1000 - 60e3 };
    // OneDrive memberi refresh token baru setiap kali; simpan agar tidak kedaluwarsa.
    if (j.refresh_token && j.refresh_token !== this.t.refreshToken) {
      this.t.refreshToken = j.refresh_token;
      if (this.t.id) saveRefreshToken(this.t.id, j.refresh_token);
    }
    return this.access.value;
  }

  async api(url, { method = "GET", json, headers = {}, raw = false } = {}) {
    for (let attempt = 1; ; attempt++) {
      const h = { Authorization: `Bearer ${await this.token()}`, ...headers };
      let body;
      if (json !== undefined) {
        h["Content-Type"] = "application/json";
        body = JSON.stringify(json);
      }
      const res = await fetch(url, { method, headers: h, body });
      if (res.status === 401 && attempt === 1) {
        this.access = null;
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 4) {
        await new Promise((r) => setTimeout(r, 1500 * attempt));
        continue;
      }
      if (raw) return res;
      if (!res.ok) {
        const e = new Error(await readError(res));
        e.status = res.status;
        throw e;
      }
      return res.status === 204 ? null : res.json();
    }
  }

  // ---------- Google: path -> id ----------
  async gChildren(parentId, { folders = null } = {}) {
    const out = [];
    let pageToken;
    let q = `'${qstr(parentId)}' in parents and trashed=false`;
    if (folders === true) q += ` and mimeType='${FOLDER_MIME}'`;
    if (folders === false) q += ` and mimeType!='${FOLDER_MIME}'`;
    do {
      const u = new URL(`${DRIVE}/files`);
      u.search = new URLSearchParams({ q, fields: "nextPageToken,files(id,name,size,modifiedTime,mimeType)", pageSize: "1000", ...(pageToken ? { pageToken } : {}) });
      const r = await this.api(u.href);
      out.push(...r.files);
      pageToken = r.nextPageToken;
    } while (pageToken);
    return out;
  }

  async gFolderId(p, create = false) {
    const path = clean(p);
    if (this.ids.has(path)) return this.ids.get(path);
    const parts = path.split("/");
    let id = "root";
    let cur = "";
    for (const name of parts) {
      cur = cur ? `${cur}/${name}` : name;
      if (this.ids.has(cur)) {
        id = this.ids.get(cur);
        continue;
      }
      const u = new URL(`${DRIVE}/files`);
      u.search = new URLSearchParams({ q: `'${qstr(id)}' in parents and name='${qstr(name)}' and mimeType='${FOLDER_MIME}' and trashed=false`, fields: "files(id)", pageSize: "1" });
      const hit = (await this.api(u.href)).files[0];
      if (hit) id = hit.id;
      else if (create) id = (await this.api(`${DRIVE}/files?fields=id`, { method: "POST", json: { name, mimeType: FOLDER_MIME, parents: [id] } })).id;
      else throw new Error(`Folder "/${cur}" tidak ditemukan di Google Drive.`);
      this.ids.set(cur, id);
    }
    return id;
  }

  // ---------- Info & jelajah ----------
  async test() {
    if (this.google) {
      const r = await this.api(`${DRIVE}/about?fields=user(emailAddress)`);
      return { info: `Google Drive · ${r.user.emailAddress}` };
    }
    const r = await this.api(`${GRAPH}?$select=owner,driveType`);
    const who = (r.owner && r.owner.user && (r.owner.user.email || r.owner.user.displayName)) || "akun Microsoft";
    return { info: `OneDrive · ${who}` };
  }

  async roots() {
    return [{ name: this.google ? "My Drive" : "OneDrive", path: "/", kind: "drive", label: this.t.account || "", ...((await this.space().catch(() => null)) || {}) }];
  }

  async list(dir) {
    if (this.google) {
      const id = await this.gFolderId(dir);
      return (await this.gChildren(id, { folders: true }))
        .map((f) => ({ name: f.name, path: this.join(dir, f.name), kind: "dir" }))
        .sort((a, b) => a.name.localeCompare(b.name, "id", { numeric: true, sensitivity: "base" }));
    }
    return (await this.msChildren(dir)).filter((x) => x.folder).map((x) => ({ name: x.name, path: this.join(dir, x.name), kind: "dir" }));
  }

  async space() {
    if (this.google) {
      const q = (await this.api(`${DRIVE}/about?fields=storageQuota`)).storageQuota;
      if (!q.limit) return null; // penyimpanan tanpa batas (Workspace tertentu)
      return { total: Number(q.limit), free: Number(q.limit) - Number(q.usage) };
    }
    const q = (await this.api(`${GRAPH}?$select=quota`)).quota;
    return q && q.total ? { total: q.total, free: q.remaining } : null;
  }

  // ---------- OneDrive ----------
  msItem(p) {
    const s = clean(p);
    return s ? `${GRAPH}/root:/${encPath(s)}:` : `${GRAPH}/root`;
  }
  async msChildren(dir) {
    const out = [];
    let url = `${this.msItem(dir)}/children?$select=name,size,folder,file,lastModifiedDateTime&$top=999`;
    while (url) {
      const r = await this.api(url);
      out.push(...r.value);
      url = r["@odata.nextLink"];
    }
    return out;
  }

  // ---------- Folder ----------
  async mkdir(dir) {
    if (this.google) return this.gFolderId(dir, true);
    const parent = this.dirname(dir);
    const name = clean(dir).split("/").pop();
    await this.api(`${this.msItem(parent)}/children`, { method: "POST", json: { name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" } }).catch((e) => {
      if (e.status !== 409) throw e; // sudah ada
    });
  }
  async mkdirp(dir) {
    if (this.google) return this.gFolderId(dir, true);
    let cur = "";
    for (const name of clean(dir).split("/").filter(Boolean)) {
      cur = `${cur}/${name}`;
      await this.mkdir(cur);
    }
  }

  async writable(dir) {
    await this.mkdirp(dir);
    const probe = `.baseup-probe-${Date.now()}`;
    if (this.google) {
      const f = await this.api(`${DRIVE}/files?fields=id`, { method: "POST", json: { name: probe, parents: [await this.gFolderId(dir)] } });
      await this.api(`${DRIVE}/files/${f.id}`, { method: "DELETE" }).catch(() => {});
      return;
    }
    const res = await this.api(`${this.msItem(this.join(dir, probe))}/content`, { method: "PUT", headers: { "Content-Type": "text/plain" }, raw: true, json: undefined });
    if (!res.ok) throw new Error(await readError(res));
    await this.api(this.msItem(this.join(dir, probe)), { method: "DELETE" }).catch(() => {});
  }

  // ---------- Upload resumable, per potongan ----------
  async upload(local, remote, onBytes) {
    const size = fs.statSync(local).size;
    const dir = this.dirname(remote);
    const name = clean(remote).split("/").pop();
    await this.mkdirp(dir);
    let session;
    if (this.google) {
      const res = await this.api(`${DRIVE_UPLOAD}?uploadType=resumable&fields=id,size`, {
        method: "POST",
        json: { name, parents: [await this.gFolderId(dir)] },
        headers: { "X-Upload-Content-Length": String(size) },
        raw: true,
      });
      if (!res.ok) throw new Error(`Gagal memulai upload: ${await readError(res)}`);
      session = res.headers.get("location");
    } else {
      const r = await this.api(`${this.msItem(remote)}/createUploadSession`, { method: "POST", json: { item: { "@microsoft.graph.conflictBehavior": "replace" } } });
      session = r.uploadUrl;
    }
    const fd = fs.openSync(local, "r");
    try {
      let pos = 0;
      if (!size) {
        await this.putChunk(session, Buffer.alloc(0), 0, 0);
        return;
      }
      while (pos < size) {
        const len = Math.min(CHUNK, size - pos);
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, pos);
        await this.putChunk(session, buf, pos, size);
        pos += len;
        if (onBytes) onBytes(len);
      }
    } catch (e) {
      if (!this.google) await fetch(session, { method: "DELETE" }).catch(() => {});
      throw e;
    } finally {
      fs.closeSync(fd);
    }
  }

  async putChunk(session, buf, pos, size) {
    const range = size ? `bytes ${pos}-${pos + buf.length - 1}/${size}` : "bytes */0";
    for (let attempt = 1; ; attempt++) {
      // URL sesi upload OneDrive sudah berisi otorisasi; Google tetap butuh token.
      const headers = { "Content-Length": String(buf.length), "Content-Range": range };
      if (this.google) headers.Authorization = `Bearer ${await this.token()}`;
      let res;
      try {
        res = await fetch(session, { method: "PUT", headers, body: buf });
      } catch (e) {
        if (attempt >= 4) throw new Error(`Upload terputus: ${e.message}`);
        await new Promise((r) => setTimeout(r, 2000 * attempt));
        continue;
      }
      if (res.ok || res.status === 308 || res.status === 202) return;
      if ((res.status === 429 || res.status >= 500 || res.status === 401) && attempt < 4) {
        if (res.status === 401) this.access = null;
        await new Promise((r) => setTimeout(r, 2000 * attempt));
        continue;
      }
      throw new Error(`Upload gagal (${res.status}): ${await readError(res)}`);
    }
  }

  // Unduh file (dipakai restore).
  async download(remote, local, onBytes) {
    let url;
    if (this.google) {
      const name = clean(remote).split("/").pop();
      const f = (await this.listFiles(this.dirname(remote))).find((x) => x.name === name);
      if (!f) throw new Error(`File "${remote}" tidak ditemukan di Google Drive.`);
      url = `${DRIVE}/files/${f.id}?alt=media`;
    } else url = `${this.msItem(remote)}/content`;
    const res = await this.api(url, { raw: true });
    if (!res.ok) throw new Error(`Gagal mengunduh: ${await readError(res)}`);
    const count = new Transform({
      transform(chunk, _e, cb) {
        if (onBytes) onBytes(chunk.length);
        cb(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(res.body), count, fs.createWriteStream(local));
  }

  // ---------- File (retensi & verifikasi) ----------
  async listFiles(dir) {
    if (this.google) {
      let id;
      try {
        id = await this.gFolderId(dir);
      } catch {
        return [];
      }
      return (await this.gChildren(id, { folders: false })).map((f) => ({ name: f.name, size: Number(f.size), mtimeMs: new Date(f.modifiedTime).getTime(), id: f.id }));
    }
    const items = await this.msChildren(dir).catch((e) => {
      if (e.status === 404) return [];
      throw e;
    });
    return items.filter((x) => x.file).map((x) => ({ name: x.name, size: x.size, mtimeMs: new Date(x.lastModifiedDateTime).getTime() }));
  }

  async remove(file) {
    if (this.google) {
      const name = clean(file).split("/").pop();
      const f = (await this.listFiles(this.dirname(file))).find((x) => x.name === name);
      if (f) await this.api(`${DRIVE}/files/${f.id}`, { method: "DELETE" });
      return;
    }
    await this.api(this.msItem(file), { method: "DELETE" });
  }
}

// Menyimpan refresh token yang diperbarui ke config (terenkripsi).
function saveRefreshToken(targetId, token) {
  try {
    const cfg = store.loadConfig();
    const t = (cfg.targets || []).find((x) => x.id === targetId);
    if (!t) return;
    t.refreshToken = store.encrypt(token);
    store.saveConfig(cfg);
  } catch (e) {
    store.log("saveRefreshToken", e);
  }
}

module.exports = { CloudTarget };
