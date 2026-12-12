"use strict";
// Pemindai folder + pola pengecualian ala .gitignore sederhana.
//   node_modules   -> nama file/folder di level mana pun
//   *.log          -> wildcard pada nama
//   cache/tmp      -> path relatif dari folder sumber (mengandung '/')
//   **/build       -> ** = beberapa level folder
const fs = require("fs");
const path = require("path");

const CASE_INSENSITIVE = process.platform === "win32";

function globToRegex(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
        if (glob[i + 1] === "/") i++;
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, CASE_INSENSITIVE ? "i" : "");
}

function compileExcludes(patterns) {
  const rules = (patterns || [])
    .map((p) => String(p).trim().replace(/\\/g, "/"))
    .filter((p) => p && !p.startsWith("#"))
    .map((p) => {
      const dirOnly = p.endsWith("/");
      const clean = p.replace(/^\/+|\/+$/g, "");
      return { re: globToRegex(clean), anchored: clean.includes("/"), dirOnly };
    });
  return (rel, isDir) => {
    const base = rel.slice(rel.lastIndexOf("/") + 1);
    return rules.some((r) => (!r.dirOnly || isDir) && (r.anchored ? r.re.test(rel) : r.re.test(base)));
  };
}

// Memindai satu folder sumber. Hasil: { files:[{abs, rel, size, mtimeMs}], emptyDirs:[rel], totalBytes, warnings:[] }
async function scan(root, excludes, { signal, onProgress, limit = Infinity } = {}) {
  const excluded = compileExcludes(excludes);
  // unreadable: entri yang gagal dibaca. Pemanggil (mis. mirror) tidak boleh menganggapnya terhapus.
  const out = { files: [], emptyDirs: [], totalBytes: 0, warnings: [], unreadable: [], truncated: false };
  const st = await fs.promises.stat(root);
  if (!st.isDirectory()) {
    out.files.push({ abs: root, rel: path.basename(root), size: st.size, mtimeMs: st.mtimeMs });
    out.totalBytes = st.size;
    return out;
  }
  const stack = [""];
  let lastReport = 0;
  while (stack.length) {
    if (signal && signal.aborted) throw new Error("Dibatalkan");
    const relDir = stack.pop();
    const absDir = relDir ? path.join(root, relDir) : root;
    let entries;
    try {
      entries = await fs.promises.readdir(absDir, { withFileTypes: true });
    } catch (e) {
      out.warnings.push(`${relDir || "."}: tidak bisa dibaca (${e.code || e.message})`);
      out.unreadable.push({ rel: relDir, dir: true });
      continue;
    }
    let kept = 0;
    const files = [];
    for (const d of entries) {
      const rel = relDir ? `${relDir}/${d.name}` : d.name;
      if (d.isSymbolicLink()) continue; // hindari loop junction/symlink
      if (d.isDirectory()) {
        if (excluded(rel, true)) continue;
        stack.push(rel);
        kept++;
      } else if (d.isFile()) {
        if (excluded(rel, false)) continue;
        files.push(rel);
        kept++;
      }
    }
    // stat paralel terbatas agar cepat untuk folder berisi ribuan file
    for (let i = 0; i < files.length; i += 64) {
      const part = files.slice(i, i + 64);
      const stats = await Promise.all(part.map((rel) => fs.promises.stat(path.join(root, rel)).catch((e) => e)));
      stats.forEach((s, k) => {
        if (s instanceof Error) {
          out.warnings.push(`${part[k]}: ${s.code || s.message}`);
          out.unreadable.push({ rel: part[k], dir: false });
          return;
        }
        out.files.push({ abs: path.join(root, part[k]), rel: part[k], size: s.size, mtimeMs: s.mtimeMs });
        out.totalBytes += s.size;
      });
    }
    if (!kept && relDir) out.emptyDirs.push(relDir);
    if (out.files.length >= limit) {
      out.truncated = true;
      break;
    }
    if (onProgress && Date.now() - lastReport > 300) {
      lastReport = Date.now();
      onProgress({ files: out.files.length, bytes: out.totalBytes });
    }
  }
  return out;
}

module.exports = { scan, compileExcludes };
