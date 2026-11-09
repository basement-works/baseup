"use strict";
// Menghubungkan akun Google Drive / OneDrive: login di browser (OAuth 2.0 + PKCE),
// kode otorisasi diterima lewat server sementara di 127.0.0.1, lalu ditukar
// dengan refresh token. Password akun tidak pernah melewati Baseup.
const http = require("http");
const crypto = require("crypto");

const PROVIDERS = {
  gdrive: {
    auth: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "https://www.googleapis.com/auth/drive",
    host: "127.0.0.1",
    extra: { access_type: "offline", prompt: "consent" },
  },
  onedrive: {
    auth: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scope: "offline_access Files.ReadWrite User.Read",
    host: "localhost", // Microsoft hanya menerima "http://localhost" untuk aplikasi desktop
    extra: { prompt: "select_account" },
  },
};

const b64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const PAGE = (ok, msg) => `<!doctype html><meta charset="utf-8"><title>Baseup</title>
<body style="font:15px system-ui;background:#faf7f2;color:#26221d;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><h2 style="margin:0 0 8px">${ok ? "Akun terhubung" : "Gagal menghubungkan akun"}</h2>
<p style="color:#766d62;margin:0">${msg}</p></div></body>`;

// -> Promise<{ refreshToken, account }>
// openUrl: fungsi untuk membuka browser (shell.openExternal).
function connect(provider, { clientId, clientSecret }, openUrl, { timeoutMs = 5 * 60e3 } = {}) {
  const p = PROVIDERS[provider];
  if (!p) return Promise.reject(new Error("Provider tidak dikenal."));
  if (!clientId) return Promise.reject(new Error("Client ID belum diisi."));
  if (provider === "gdrive" && !clientSecret) return Promise.reject(new Error("Client secret Google belum diisi."));
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());
  const state = b64url(crypto.randomBytes(16));

  return new Promise((resolve, reject) => {
    let redirect;
    let done = false;
    const finish = (err, val) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      server.close();
      err ? reject(err) : resolve(val);
    };
    const server = http.createServer(async (req, res) => {
      const u = new URL(req.url, redirect);
      if (u.pathname !== "/") {
        res.writeHead(404).end();
        return;
      }
      const err = u.searchParams.get("error");
      const code = u.searchParams.get("code");
      if (u.searchParams.get("state") !== state || (!code && !err)) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" }).end(PAGE(false, "Permintaan tidak valid."));
        return;
      }
      if (err) {
        const msg = err === "access_denied" ? "Izin ditolak." : u.searchParams.get("error_description") || err;
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(PAGE(false, `${msg} Silakan kembali ke Baseup.`));
        return finish(new Error(msg));
      }
      try {
        const body = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: clientId, code_verifier: verifier });
        if (clientSecret) body.set("client_secret", clientSecret);
        if (provider === "onedrive") body.set("scope", p.scope);
        const r = await fetch(p.token, { method: "POST", body });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.refresh_token) throw new Error(j.error_description || j.error || "Server tidak memberikan refresh token.");
        const account = await whoAmI(provider, j.access_token).catch(() => "");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(PAGE(true, `${account ? `${account} · ` : ""}Silakan kembali ke Baseup.`));
        finish(null, { refreshToken: j.refresh_token, account });
      } catch (e) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(PAGE(false, `${e.message} Silakan kembali ke Baseup.`));
        finish(e);
      }
    });
    const timer = setTimeout(() => finish(new Error("Waktu login habis (5 menit). Coba hubungkan lagi.")), timeoutMs);
    server.on("error", (e) => finish(e));
    server.listen(0, "127.0.0.1", () => {
      redirect = `http://${p.host}:${server.address().port}/`;
      const u = new URL(p.auth);
      u.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirect,
        response_type: "code",
        scope: p.scope,
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
        ...p.extra,
      });
      Promise.resolve(openUrl(u.href)).catch((e) => finish(e));
    });
  });
}

async function whoAmI(provider, token) {
  const h = { Authorization: `Bearer ${token}` };
  if (provider === "gdrive") {
    const r = await (await fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", { headers: h })).json();
    return r.user.emailAddress;
  }
  const r = await (await fetch("https://graph.microsoft.com/v1.0/me?$select=userPrincipalName,mail", { headers: h })).json();
  return r.mail || r.userPrincipalName;
}

module.exports = { connect, PROVIDERS };
