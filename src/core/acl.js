"use strict";
// Izin folder data (Windows).
//
// Folder data berisi config.json (dibaca agent yang berjalan sebagai SYSTEM),
// secret.key (kunci semua password tersimpan) dan auth.json (kunci aplikasi).
// Bila user lain di komputer yang sama bisa mengubahnya, mereka bisa menjalankan
// program sebagai SYSTEM atau membaca semua password. Karena itu folder ini hanya
// boleh diakses: SYSTEM, Administrators, dan SATU user Windows pemilik Baseup.
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const store = require("./store");

const SID_SYSTEM = "S-1-5-18";
const SID_ADMINS = "S-1-5-32-544";
// Grup luas yang tidak boleh punya akses: Users, Authenticated Users, Everyone, CREATOR OWNER.
const BROAD_SIDS = ["S-1-5-32-545", "S-1-5-11", "S-1-1-0", "S-1-3-0"];
// SID pemilik Baseup, ditulis saat folder diamankan (dipakai agent untuk perbaikan).
const OWNER_FILE = () => path.join(store.DATA_DIR, "owner.sid");

// Path lengkap: jangan sampai terambil whoami/icacls lain dari PATH (mis. Git for Windows).
const SYS32 = path.join(process.env.SystemRoot || "C:\\Windows", "System32");
const WHOAMI = path.join(SYS32, "whoami.exe");
const ICACLS = path.join(SYS32, "icacls.exe");
const POWERSHELL = path.join(SYS32, "WindowsPowerShell", "v1.0", "powershell.exe");

const isSid = (s) => /^S-1-5-21-\d+-\d+-\d+-\d+$/.test(String(s || ""));

function run(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true }, (err, stdout, stderr) =>
      resolve({ ok: !err, stdout: String(stdout || ""), stderr: String(stderr || "") }),
    );
  });
}

// SID user yang menjalankan proses ini (null bila bukan akun user biasa, mis. SYSTEM).
async function currentUserSid() {
  if (process.platform !== "win32") return null;
  const r = await run(WHOAMI, ["/user", "/fo", "csv", "/nh"]);
  const m = /"(S-1-[\d-]+)"\s*$/m.exec(r.stdout.trim());
  return m && isSid(m[1]) ? m[1] : null;
}

// Dua perintah icacls untuk mengunci folder ke SYSTEM, Administrators dan satu user:
//  1. folder itu sendiri: buang warisan dari ProgramData, beri hak eksplisit yang
//     diwariskan ke isinya, dan hapus hak grup luas;
//  2. semua isinya: reset agar hanya mewarisi dari folder (sekaligus membuang hak
//     eksplisit "Users" yang dipasang versi lama ke setiap file).
function lockdownCommands(dir, userSid) {
  if (!isSid(userSid)) throw new Error(`SID user tidak valid: ${userSid}`);
  return [
    [
      dir,
      "/inheritance:r",
      "/grant:r",
      `*${SID_SYSTEM}:(OI)(CI)F`,
      `*${SID_ADMINS}:(OI)(CI)F`,
      `*${userSid}:(OI)(CI)M`,
      "/remove:g",
      ...BROAD_SIDS.map((s) => `*${s}`),
      "/C",
      "/Q",
    ],
    [path.join(dir, "*"), "/reset", "/T", "/C", "/Q"],
  ];
}

// Baris PowerShell yang sama, untuk skrip yang dijalankan dengan hak Administrator.
function lockdownPs(dir, userSid, q) {
  const lines = lockdownCommands(dir, userSid).map((args) => `& ${q(ICACLS)} ${args.map(q).join(" ")} | Out-Null`);
  lines.push(`Set-Content -Path ${q(path.join(dir, "owner.sid"))} -Value ${q(userSid)} -Encoding ASCII`);
  return lines.join("\n");
}

async function applyLockdown(userSid) {
  const [self, children] = lockdownCommands(store.DATA_DIR, userSid);
  const r = await run(ICACLS, self);
  if (!r.ok) return r;
  // Gagal pada sebagian isi (mis. file milik SYSTEM saat dijalankan user biasa) tidak fatal.
  await run(ICACLS, children);
  try {
    fs.writeFileSync(OWNER_FILE(), userSid);
  } catch {}
  return r;
}

// Apakah ACL folder masih memberi akses ke grup luas (instalasi versi lama)?
async function hasBroadAccess() {
  const r = await run(ICACLS, [store.DATA_DIR]);
  if (!r.ok) return false;
  // icacls menampilkan nama (bukan SID); cocokkan nama umum EN/ID dan SID mentah.
  return /BUILTIN\\Users|BUILTIN\\Pengguna|Authenticated Users|Pengguna Terautentikasi|Everyone|Semua Orang|CREATOR OWNER|S-1-5-32-545|S-1-5-11|S-1-1-0/i.test(r.stdout);
}

// Desktop (user biasa): kunci folder data untuk user ini. Hanya berhasil untuk file
// yang dimiliki user ini; file milik SYSTEM sudah diamankan saat service dipasang.
async function secureForCurrentUser() {
  if (process.platform !== "win32" || process.env.BASEUP_DATA_DIR) return { skipped: true };
  const sid = await currentUserSid();
  if (!sid) return { skipped: true };
  let owner = "";
  try {
    owner = fs.readFileSync(OWNER_FILE(), "utf8").trim();
  } catch {}
  if (owner && owner !== sid) return { skipped: true, reason: "owner-lain" };
  if (owner === sid && !(await hasBroadAccess())) return { ok: true, already: true };
  const r = await applyLockdown(sid);
  if (!r.ok) store.log("Gagal mengamankan folder data", r.stderr || r.stdout);
  return { ok: r.ok };
}

// Agent (SYSTEM): perbaiki instalasi lama yang memberi Modify ke semua user.
async function repairFromAgent() {
  if (process.platform !== "win32" || process.env.BASEUP_DATA_DIR) return;
  if (!(await hasBroadAccess())) return;
  let sid = "";
  try {
    sid = fs.readFileSync(OWNER_FILE(), "utf8").trim();
  } catch {}
  if (!isSid(sid)) {
    // Tebak dari pemilik config.json (biasanya user yang memakai aplikasi).
    const r = await run(POWERSHELL, [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `(Get-Acl -LiteralPath '${store.P.config.replace(/'/g, "''")}').GetOwner([System.Security.Principal.SecurityIdentifier]).Value`,
    ]);
    sid = r.stdout.trim();
  }
  if (!isSid(sid)) {
    store.log("Folder data masih bisa diakses semua user, tetapi pemilik Baseup tidak diketahui. Buka Baseup lalu pasang ulang service.");
    return;
  }
  const r = await applyLockdown(sid);
  store.log(r.ok ? `Izin folder data diperketat untuk ${sid}` : `Gagal memperketat izin folder data: ${r.stderr || r.stdout}`);
}

module.exports = { currentUserSid, lockdownCommands, lockdownPs, secureForCurrentUser, repairFromAgent, isSid };
