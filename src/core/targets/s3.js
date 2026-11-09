"use strict";
// Lokasi simpan: object storage S3-compatible (AWS S3, Cloudflare R2, MinIO,
// Wasabi, Backblaze B2, DigitalOcean Spaces, ...). Klien ringan dengan AWS
// Signature V4 + multipart upload, tanpa SDK.
// Path di target ini berbentuk "bucket/prefix/folder".
const fs = require("fs");
const http = require("http");
const https = require("https");
const crypto = require("crypto");
const { URL } = require("url");

const PART_MIN = 16 * 1024 * 1024;
const SINGLE_MAX = 32 * 1024 * 1024;

const sha256 = (data) => crypto.createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => crypto.createHmac("sha256", key).update(data).digest();
const rfc3986 = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
const encodeKey = (k) => k.split("/").map(rfc3986).join("/");
const xmlAll = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => m[1]);
const xmlOne = (xml, tag) => xmlAll(xml, tag)[0];
const unxml = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

function splitPath(p) {
  const clean = String(p || "").replace(/\\/g, "/").replace(/^\/+/, "");
  const i = clean.indexOf("/");
  if (i < 0) return { bucket: clean, key: "" };
  return { bucket: clean.slice(0, i), key: clean.slice(i + 1) };
}

class S3Target {
  constructor(t) {
    this.type = "s3";
    this.fs = false;
    this.sep = "/";
    this.t = t;
    this.region = String(t.region || "").trim() || "us-east-1";
    let ep = String(t.endpoint || "").trim();
    if (!ep) ep = this.region === "us-east-1" ? "https://s3.amazonaws.com" : `https://s3.${this.region}.amazonaws.com`;
    if (!/^https?:\/\//i.test(ep)) ep = "https://" + ep;
    this.endpoint = new URL(ep);
    this.aws = /amazonaws\.com$/i.test(this.endpoint.hostname);
    this.pathStyle = t.pathStyle !== undefined ? !!t.pathStyle : !this.aws;
  }

  join(...p) {
    return p
      .map((x) => String(x).replace(/\\/g, "/"))
      .join("/")
      .replace(/\/{2,}/g, "/")
      .replace(/\/$/, "");
  }
  dirname(p) {
    const s = String(p).replace(/\/$/, "");
    return s.includes("/") ? s.slice(0, s.lastIndexOf("/")) : "";
  }
  async prepare() {}
  async close() {}

  url(bucket, key = "", query = {}) {
    const u = new URL(this.endpoint.href);
    const basePath = u.pathname.replace(/\/$/, "");
    if (!bucket) u.pathname = basePath + "/";
    else if (this.pathStyle) u.pathname = `${basePath}/${bucket}/${encodeKey(key)}`;
    else {
      u.hostname = `${bucket}.${u.hostname}`;
      u.pathname = `${basePath}/${encodeKey(key)}`;
    }
    const qs = Object.keys(query)
      .sort()
      .map((k) => `${rfc3986(k)}=${rfc3986(String(query[k]))}`)
      .join("&");
    u.search = qs ? "?" + qs : "";
    return u;
  }

  sign(method, u, headers, payloadHash) {
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const date = amzDate.slice(0, 8);
    headers.host = u.host;
    headers["x-amz-date"] = amzDate;
    headers["x-amz-content-sha256"] = payloadHash;
    const names = Object.keys(headers).map((h) => h.toLowerCase()).sort();
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    const canonicalHeaders = names.map((n) => `${n}:${String(lower[n]).trim()}\n`).join("");
    const signed = names.join(";");
    const canonicalQuery = u.search.slice(1);
    const creq = [method, u.pathname || "/", canonicalQuery, canonicalHeaders, signed, payloadHash].join("\n");
    const scope = `${date}/${this.region}/s3/aws4_request`;
    const sts = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(creq)].join("\n");
    const kSign = hmac(hmac(hmac(hmac("AWS4" + this.t.secretKey, date), this.region), "s3"), "aws4_request");
    const sig = crypto.createHmac("sha256", kSign).update(sts).digest("hex");
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${this.t.accessKey}/${scope}, SignedHeaders=${signed}, Signature=${sig}`;
  }

  request(method, bucket, key, { query = {}, body = null, headers = {} } = {}) {
    const u = this.url(bucket, key, query);
    const payload = body || Buffer.alloc(0);
    const h = { ...headers };
    if (payload.length || method === "PUT" || method === "POST") h["content-length"] = payload.length;
    this.sign(method, u, h, sha256(payload));
    const mod = u.protocol === "http:" ? http : https;
    return new Promise((resolve, reject) => {
      const req = mod.request(u, { method, headers: h, timeout: 60000 }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const buf = Buffer.concat(chunks);
          if (res.statusCode >= 300) {
            const xml = buf.toString("utf8");
            const code = xmlOne(xml, "Code");
            const msg = xmlOne(xml, "Message");
            const human = {
              AccessDenied: "Akses ditolak — periksa izin access key.",
              InvalidAccessKeyId: "Access key tidak dikenal.",
              SignatureDoesNotMatch: "Secret key salah (signature tidak cocok).",
              NoSuchBucket: `Bucket "${bucket}" tidak ditemukan.`,
              AuthorizationHeaderMalformed: "Region tidak sesuai dengan bucket.",
            }[code];
            const err = new Error(human || `${code || "HTTP " + res.statusCode}${msg ? ": " + unxml(msg) : ""}`);
            err.status = res.statusCode;
            err.code = code;
            return reject(err);
          }
          resolve({ status: res.statusCode, headers: res.headers, body: buf });
        });
      });
      req.on("timeout", () => req.destroy(new Error("Koneksi ke storage timeout")));
      req.on("error", (e) => {
        if (/ENOTFOUND/.test(e.message)) return reject(new Error(`Endpoint "${u.hostname}" tidak ditemukan.`));
        if (/ECONNREFUSED/.test(e.message)) return reject(new Error(`Endpoint ${u.host} menolak koneksi.`));
        reject(e);
      });
      req.end(payload);
    });
  }

  async buckets() {
    try {
      const r = await this.request("GET", "", "");
      return xmlAll(r.body.toString("utf8"), "Name").map(unxml);
    } catch (e) {
      if (this.t.bucket) return [this.t.bucket];
      throw e;
    }
  }

  async test() {
    if (this.t.bucket) {
      await this.request("GET", this.t.bucket, "", { query: { "list-type": 2, "max-keys": 1 } });
      return { info: `Bucket "${this.t.bucket}" bisa diakses · ${this.endpoint.host}` };
    }
    const b = await this.buckets();
    return { info: `${b.length} bucket · ${this.endpoint.host}` };
  }

  async roots() {
    const b = await this.buckets();
    return b.map((name) => ({ name, path: name, kind: "bucket", label: "Bucket" }));
  }

  async listPrefix(bucket, prefix, delimiter = "/") {
    const out = { dirs: [], files: [] };
    let token;
    do {
      const query = { "list-type": 2, prefix, delimiter, "max-keys": 1000 };
      if (token) query["continuation-token"] = token;
      const xml = (await this.request("GET", bucket, "", { query })).body.toString("utf8");
      for (const p of xmlAll(xml, "CommonPrefixes")) out.dirs.push(unxml(xmlOne(p, "Prefix")));
      for (const c of xmlAll(xml, "Contents")) {
        out.files.push({ key: unxml(xmlOne(c, "Key")), size: Number(xmlOne(c, "Size")) || 0, mtimeMs: new Date(xmlOne(c, "LastModified")).getTime() });
      }
      token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? unxml(xmlOne(xml, "NextContinuationToken")) : null;
    } while (token);
    return out;
  }

  async list(dir) {
    const { bucket, key } = splitPath(dir);
    const prefix = key ? key.replace(/\/?$/, "/") : "";
    const r = await this.listPrefix(bucket, prefix);
    return r.dirs
      .map((p) => {
        const name = p.slice(prefix.length).replace(/\/$/, "");
        return { name, path: this.join(bucket, p), kind: "dir" };
      })
      .filter((x) => x.name)
      .sort((a, b) => a.name.localeCompare(b.name, "id", { numeric: true, sensitivity: "base" }));
  }

  async space() {
    return null;
  }

  // "Folder" di S3 = objek kosong berakhiran "/".
  async mkdir(dir) {
    const { bucket, key } = splitPath(dir);
    if (!key) throw new Error("Buat folder di dalam bucket.");
    await this.request("PUT", bucket, key.replace(/\/?$/, "/"), { body: Buffer.alloc(0) });
  }
  async mkdirp() {}

  async writable(dir) {
    const { bucket, key } = splitPath(dir);
    if (!bucket) throw new Error("Pilih bucket tujuan.");
    const probe = this.join(key, `.baseup-probe-${Date.now()}`);
    await this.request("PUT", bucket, probe, { body: Buffer.from("ok") });
    await this.request("DELETE", bucket, probe).catch(() => {});
  }

  async upload(local, remote, onBytes) {
    const { bucket, key } = splitPath(remote);
    if (!bucket || !key) throw new Error(`Path tujuan S3 tidak valid: ${remote}`);
    const size = fs.statSync(local).size;
    if (size <= SINGLE_MAX) {
      const body = fs.readFileSync(local);
      await this.request("PUT", bucket, key, { body });
      if (onBytes) onBytes(size);
      return;
    }
    const partSize = Math.max(PART_MIN, Math.ceil(size / 9000));
    const init = await this.request("POST", bucket, key, { query: { uploads: "" } });
    const uploadId = unxml(xmlOne(init.body.toString("utf8"), "UploadId"));
    const parts = [];
    const fd = fs.openSync(local, "r");
    try {
      for (let n = 1, pos = 0; pos < size; n++, pos += partSize) {
        const len = Math.min(partSize, size - pos);
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, pos);
        let etag;
        for (let attempt = 1; ; attempt++) {
          try {
            const r = await this.request("PUT", bucket, key, { query: { partNumber: n, uploadId }, body: buf });
            etag = r.headers.etag;
            break;
          } catch (e) {
            if (attempt >= 3) throw e;
            await new Promise((res) => setTimeout(res, 1000 * attempt));
          }
        }
        parts.push(`<Part><PartNumber>${n}</PartNumber><ETag>${etag}</ETag></Part>`);
        if (onBytes) onBytes(len);
      }
      const xml = `<CompleteMultipartUpload>${parts.join("")}</CompleteMultipartUpload>`;
      await this.request("POST", bucket, key, { query: { uploadId }, body: Buffer.from(xml) });
    } catch (e) {
      await this.request("DELETE", bucket, key, { query: { uploadId } }).catch(() => {});
      throw e;
    } finally {
      fs.closeSync(fd);
    }
  }

  // Unduh objek (dipakai restore). Isi ditampung di memori sebelum ditulis.
  async download(remote, local, onBytes) {
    const { bucket, key } = splitPath(remote);
    const r = await this.request("GET", bucket, key);
    await fs.promises.writeFile(local, r.body);
    if (onBytes) onBytes(r.body.length);
  }

  async listFiles(dir) {
    const { bucket, key } = splitPath(dir);
    const prefix = key ? key.replace(/\/?$/, "/") : "";
    const r = await this.listPrefix(bucket, prefix);
    return r.files.filter((f) => f.key !== prefix).map((f) => ({ name: f.key.slice(prefix.length), size: f.size, mtimeMs: f.mtimeMs }));
  }

  async remove(file) {
    const { bucket, key } = splitPath(file);
    await this.request("DELETE", bucket, key);
  }
}

module.exports = { S3Target, splitPath };
