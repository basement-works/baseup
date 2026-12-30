"use strict";
/* Utilitas UI bersama: format, dan DOM morph.
 *
 * morph(): alih-alih mengganti innerHTML (yang membuat UI berkedip, animasi
 * terulang, dan fokus/scroll hilang), HTML baru dibandingkan dengan DOM yang
 * ada lalu hanya bagian yang berubah yang di-patch. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clone = (o) => JSON.parse(JSON.stringify(o));
const pad = (n) => String(n).padStart(2, "0");

const CHK = `<span class="chk">${I("check", "xs")}</span>`;

// ---------------- Format ----------------
function fmtBytes(n) {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
}
function fmtNum(n) {
  return Number(n || 0).toLocaleString("id-ID");
}
function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
function fmtDayTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  const now = new Date();
  const tom = new Date(now);
  tom.setDate(now.getDate() + 1);
  const yes = new Date(now);
  yes.setDate(now.getDate() - 1);
  const same = (a, b) => a.toDateString() === b.toDateString();
  const t = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (same(d, now)) return `Hari ini ${t}`;
  if (same(d, tom)) return `Besok ${t}`;
  if (same(d, yes)) return `Kemarin ${t}`;
  return `${d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" })} ${t}`;
}
function rel(iso) {
  if (!iso) return "";
  const diff = new Date(iso).getTime() - Date.now();
  const a = Math.abs(diff);
  let s;
  if (a < 45e3) return diff >= 0 ? "sebentar lagi" : "baru saja";
  if (a < 3600e3) s = `${Math.round(a / 60e3)} mnt`;
  else if (a < 86400e3) {
    const h = Math.floor(a / 3600e3);
    const m = Math.round((a % 3600e3) / 60e3);
    s = m && h < 6 ? `${h} j ${m} mnt` : `${h} jam`;
  } else if (a < 30 * 86400e3) s = `${Math.round(a / 86400e3)} hari`;
  else s = `${Math.round(a / (30 * 86400e3))} bln`;
  return diff >= 0 ? `dalam ${s}` : `${s} lalu`;
}
function fmtDur(ms) {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} dtk`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}d`;
  return `${Math.floor(m / 60)}j ${m % 60}m`;
}
function toLocalInput(iso) {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromLocalInput(v) {
  const d = new Date(v);
  return isNaN(d) ? new Date().toISOString() : d.toISOString();
}
function nowRounded(addMin = 0) {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + addMin);
  return d.toISOString();
}
const safeName = (s) => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim() || "backup";

// ---------------- Akses path objek "a.b.c" ----------------
function getPath(obj, p) {
  return p.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
}
function setPath(obj, p, v) {
  const ks = p.split(".");
  const last = ks.pop();
  const target = ks.reduce((o, k) => (o[k] == null ? (o[k] = {}) : o[k]), obj);
  target[last] = v;
}

// ---------------- DOM morph ----------------
const TPL = document.createElement("template");

function morph(el, html) {
  TPL.innerHTML = html;
  morphChildren(el, TPL.content);
}

function keyOf(n) {
  return n.nodeType === 1 ? n.getAttribute("data-key") : null;
}

function sameKind(a, b) {
  return a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyOf(a) === keyOf(b);
}

function morphChildren(parent, next) {
  const nextKids = [...next.childNodes];
  let cur = parent.firstChild;
  for (const nk of nextKids) {
    if (!cur) {
      parent.appendChild(nk);
      continue;
    }
    if (sameKind(cur, nk)) {
      morphNode(cur, nk);
      cur = cur.nextSibling;
      continue;
    }
    // Cari node ber-key sama di depan (daftar yang berubah urutan/bertambah)
    const k = keyOf(nk);
    let found = null;
    if (k !== null) {
      for (let s = cur.nextSibling; s; s = s.nextSibling) {
        if (keyOf(s) === k && s.nodeName === nk.nodeName) {
          found = s;
          break;
        }
      }
    }
    if (found) {
      parent.insertBefore(found, cur);
      morphNode(found, nk);
    } else if (k !== null || keyOf(cur) !== null) {
      parent.insertBefore(nk, cur);
    } else {
      parent.replaceChild(nk, cur);
      cur = nk.nextSibling;
      continue;
    }
  }
  while (cur) {
    const n = cur.nextSibling;
    parent.removeChild(cur);
    cur = n;
  }
}

function morphNode(a, b) {
  if (a.nodeType === 3 || a.nodeType === 8) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  if (a.nodeType !== 1) return;
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);

  const tag = a.nodeName;
  if (tag === "INPUT") {
    if (a.type === "checkbox" || a.type === "radio") a.checked = b.hasAttribute("checked");
    else if (a !== document.activeElement) {
      const v = b.getAttribute("value") ?? "";
      if (a.value !== v) a.value = v;
    }
    return;
  }
  if (tag === "TEXTAREA") {
    if (a !== document.activeElement && a.value !== b.textContent) a.value = b.textContent;
    return;
  }
  morphChildren(a, b);
  if (tag === "SELECT") {
    const sel = [...b.children].find((o) => o.hasAttribute("selected"));
    const v = sel ? sel.getAttribute("value") ?? sel.textContent : a.options[0] && a.options[0].value;
    if (v != null && a.value !== v) a.value = v;
  }
}
