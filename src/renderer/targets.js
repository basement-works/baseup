"use strict";
// Lokasi simpan: tipe, helper nama/path, dan field "Disimpan ke" di wizard.
/* global api, S, $, esc, I, render, refresh, toast, cfg, openModal, closeModal, topModal, confirmBox, head, emptyState, cell, fmtBytes, shortPath, pad, safeName */

const TARGET_TYPES = {
  local: { label: "Komputer ini", icon: "hdd", desc: "Drive lokal, USB, drive jaringan" },
  smb: { label: "Network share", icon: "server", desc: "Server Windows / NAS (SMB)" },
  sftp: { label: "SFTP / SSH", icon: "terminal", desc: "Server Linux, OpenSSH, VPS" },
  s3: { label: "S3 / Cloud", icon: "archive", desc: "AWS, R2, MinIO, Wasabi, B2" },
  gdrive: { label: "Google Drive", icon: "drive", desc: "Login akun Google" },
  onedrive: { label: "OneDrive", icon: "cloud", desc: "Login akun Microsoft" },
};
const CLOUD_TYPES = ["gdrive", "onedrive"];
const S3_PRESETS = [
  ["aws", "AWS S3", "", "ap-southeast-1"],
  ["r2", "Cloudflare R2", "https://<ACCOUNT_ID>.r2.cloudflarestorage.com", "auto"],
  ["minio", "MinIO", "http://192.168.1.10:9000", "us-east-1"],
  ["wasabi", "Wasabi", "https://s3.ap-southeast-1.wasabisys.com", "ap-southeast-1"],
  ["b2", "Backblaze B2", "https://s3.us-west-004.backblazeb2.com", "us-west-004"],
  ["do", "DO Spaces", "https://sgp1.digitaloceanspaces.com", "sgp1"],
];

const targetById = (id) => (cfg().targets || []).find((t) => t.id === id);
const targetType = (id) => (id ? (targetById(id) || {}).type || "missing" : "local");
const targetName = (id) => (id ? (targetById(id) || { name: "lokasi terhapus" }).name : "Komputer ini");
const isRemote = (id) => ["sftp", "s3", ...CLOUD_TYPES].includes(targetType(id));
const targetSep = (id) => (isRemote(id) ? "/" : S.snap.platform === "win32" ? "\\" : "/");
const targetSub = (t) => (CLOUD_TYPES.includes(t.type) ? t.account || "akun belum terhubung" : t.type === "smb" ? `\\\\${String(t.host || "").replace(/^\\+/, "")}` : t.type === "sftp" ? `${t.user || ""}@${t.host}:${t.port || 22}` : t.endpoint || `AWS · ${t.region || "us-east-1"}`);
function destJoin(id, ...parts) {
  const sep = targetSep(id);
  return parts
    .filter(Boolean)
    .map((p, i) => (i ? String(p).replace(/^[\\/]+/, "") : String(p)).replace(/[\\/]+$/, ""))
    .join(sep);
}
// "Server Linux: /backups/db" atau path saja untuk komputer ini
const destLabel = (job) => (job.targetId ? `${targetName(job.targetId)}: ${job.destination}` : job.destination);

// ====================================================================
// Field "Disimpan ke" di wizard
// ====================================================================
function destField(job, { example = "", mirror = false } = {}) {
  const type = targetType(job.targetId);
  const meta = TARGET_TYPES[type] || { label: "Lokasi terhapus", icon: "alert" };
  const bad = mirror && isRemote(job.targetId);
  return `<div class="field"><label>Disimpan ke</label>
    <div class="dest ${bad ? "bad" : ""}">
      <button class="dest-loc" data-act="dest-browse" title="Ganti lokasi">${I(meta.icon, "s")}<span class="trunc"><b>${esc(targetName(job.targetId))}</b><span class="muted">${esc(meta.label === targetName(job.targetId) ? meta.desc : meta.label)}</span></span>${I("down", "xs")}</button>
      <input class="input mono" id="wz-dest" data-bind="job.destination" value="${esc(job.destination)}" placeholder="${isRemote(job.targetId) ? "/backups atau bucket/folder" : "D:\\Backup"}"/>
      <button class="btn pri" data-act="dest-browse">${I("folder", "s")}Jelajahi…</button>
    </div>
    ${example ? `<div class="hint">Hasil: <span class="mono sel">${esc(example)}</span></div>` : ""}
    ${bad ? `<div class="hint err">Mode mirror hanya bisa ke komputer ini atau Network share. Pilih Arsip ZIP untuk SFTP, S3, Google Drive, atau OneDrive.</div>` : ""}
  </div>`;
}

const destActions = (st) => ({
  "dest-browse"() {
    openBrowser({
      targetId: st.job.targetId || null,
      path: st.job.destination,
      onPick: ({ targetId, path }) => {
        st.job.targetId = targetId;
        st.job.destination = path;
        render();
      },
    });
  },
});

// ====================================================================
// Penjelajah folder
