import type { Locale } from "@/lib/i18n/config"

/*
  Riwayat rilis Baseup. Tambahkan rilis baru di PALING ATAS.
  version: null = sudah selesai di repo tapi belum dirilis.
*/
export type ChangeKind = "new" | "improved" | "fixed" | "security"
type Text = Record<Locale, string>
export type Release = {
  version: string | null
  date: string | null // YYYY-MM-DD
  title: Text
  changes: { kind: ChangeKind; text: Text }[]
}

export const releases: Release[] = [
  {
    version: null,
    date: null,
    title: { en: "New PC, same data", id: "PC baru, data tetap kembali" },
    changes: [
      { kind: "new", text: { en: "Restore any backup file from a folder, NAS, server or cloud, even on a PC that has never run Baseup.", id: "Restore file backup apa pun dari folder, NAS, server, atau cloud, bahkan di PC yang baru dipasangi Baseup." } },
      { kind: "new", text: { en: "Move to another PC: save schedules, connections and passwords to one locked file, then open it there.", id: "Pindah komputer: simpan jadwal, koneksi, dan password ke satu file terkunci, lalu buka di PC baru." } },
      { kind: "security", text: { en: "SFTP servers are recognised by their key. If the key changes, Baseup stops before sending a password.", id: "Server SFTP dikenali dari kuncinya. Bila kuncinya berubah, Baseup berhenti sebelum mengirim password." } },
      { kind: "security", text: { en: "New SSL database connections check the server's certificate.", id: "Koneksi database SSL yang baru memeriksa sertifikat server." } },
      { kind: "improved", text: { en: "A calmer interface: less text, clearer icons and a softer dark theme.", id: "Tampilan lebih tenang: teks lebih sedikit, ikon lebih jelas, dan tema gelap lebih lembut." } },
      { kind: "fixed", text: { en: "MySQL backups with views, triggers, procedures or events restore correctly, including older backups, and never touch the original database.", id: "Backup MySQL yang berisi view, trigger, procedure, atau event kini bisa dipulihkan dengan benar, termasuk backup lama, tanpa menyentuh database asal." } },
    ],
  },
  {
    version: "1.8.3",
    date: "2026-12-29",
    title: { en: "Safer data, stricter permissions", id: "Data lebih aman, izin lebih ketat" },
    changes: [
      { kind: "security", text: { en: "The data folder is now readable only by SYSTEM, Administrators and the owner's Windows account.", id: "Folder data kini hanya bisa dibaca SYSTEM, Administrators, dan akun Windows pemiliknya." } },
      { kind: "security", text: { en: "Updates are downloaded over HTTPS only.", id: "Update hanya diunduh lewat HTTPS." } },
      { kind: "security", text: { en: "Electron 45 and patched database and SFTP libraries.", id: "Electron 45, serta library database dan SFTP yang sudah ditambal." } },
      { kind: "improved", text: { en: "New logo and a cleaner look that matches the website.", id: "Logo baru dan tampilan lebih rapi, senada dengan situs." } },
      { kind: "fixed", text: { en: "Mirror mode no longer deletes target files when a source folder can't be read.", id: "Mode mirror tidak lagi menghapus file di tujuan saat folder sumber tidak bisa dibaca." } },
      { kind: "fixed", text: { en: "An encrypted database backup now fails loudly instead of saving an incomplete archive.", id: "Backup database terenkripsi kini gagal dengan jelas, bukan menyimpan arsip yang tidak lengkap." } },
      { kind: "fixed", text: { en: "A full disk during a compressed backup no longer leaves the run hanging.", id: "Disk penuh saat backup terkompresi tidak lagi membuat proses menggantung." } },
      { kind: "fixed", text: { en: "PostgreSQL restores keep non-ASCII text intact.", id: "Restore PostgreSQL menjaga teks non-ASCII tetap utuh." } },
      { kind: "fixed", text: { en: "Uploads with a size mismatch are removed from the target instead of left behind.", id: "Unggahan dengan ukuran tidak cocok dihapus dari tujuan, tidak ditinggalkan." } },
    ],
  },
  {
    version: "1.8.2",
    date: "2026-11-16",
    title: { en: "Updates from inside the app", id: "Update langsung dari aplikasi" },
    changes: [
      { kind: "new", text: { en: "Check for and install new versions from Settings.", id: "Cek dan pasang versi baru dari Pengaturan." } },
      { kind: "improved", text: { en: "Redesigned installer and uninstaller.", id: "Tampilan installer dan uninstaller baru." } },
      { kind: "improved", text: { en: "The background service picks up the new version after an update.", id: "Service latar belakang ikut memakai versi baru setelah update." } },
    ],
  },
  {
    version: "1.7.1",
    date: "2026-11-09",
    title: { en: "Restore, verification and the cloud", id: "Restore, verifikasi, dan cloud" },
    changes: [
      { kind: "new", text: { en: "One-click restore to a new database or over the original.", id: "Restore sekali klik ke database baru atau menimpa yang asli." } },
      { kind: "new", text: { en: "Every backup is verified on the target after it is written.", id: "Setiap backup diverifikasi di tujuan setelah ditulis." } },
      { kind: "new", text: { en: "AES-256 encrypted archives that open in 7-Zip or WinRAR.", id: "Arsip terenkripsi AES-256 yang bisa dibuka di 7-Zip atau WinRAR." } },
      { kind: "new", text: { en: "Google Drive and OneDrive targets.", id: "Tujuan Google Drive dan OneDrive." } },
      { kind: "new", text: { en: "SQLite backups, an app lock and a guided tour for first-time users.", id: "Backup SQLite, kunci aplikasi, dan tur panduan untuk pengguna baru." } },
    ],
  },
  {
    version: "1.2.3",
    date: "2026-10-27",
    title: { en: "Backups that leave the machine", id: "Backup keluar dari mesin" },
    changes: [
      { kind: "new", text: { en: "Targets for network shares (SMB), SFTP and S3-compatible storage.", id: "Tujuan folder jaringan (SMB), SFTP, dan penyimpanan kompatibel S3." } },
      { kind: "new", text: { en: "Uploads retry on failure and are checked after delivery.", id: "Unggahan dicoba ulang saat gagal dan dicek setelah terkirim." } },
      { kind: "improved", text: { en: "The service sets itself up with administrator rights on the target device.", id: "Service menyiapkan dirinya dengan hak administrator di perangkat tujuan." } },
    ],
  },
  {
    version: "1.1.0",
    date: "2026-10-23",
    title: { en: "A cleaner interface", id: "Tampilan lebih rapi" },
    changes: [
      { kind: "improved", text: { en: "New interface with the Geist typeface and a new app icon.", id: "Tampilan baru dengan huruf Geist dan ikon aplikasi baru." } },
    ],
  },
  {
    version: "1.0.0",
    date: "2026-10-23",
    title: { en: "First release", id: "Rilis pertama" },
    changes: [
      { kind: "new", text: { en: "Scheduled MySQL and PostgreSQL backups to a local folder.", id: "Backup MySQL dan PostgreSQL terjadwal ke folder lokal." } },
      { kind: "new", text: { en: "Runs as a Windows Service, so backups continue without anyone logged in.", id: "Berjalan sebagai Windows Service, backup tetap jalan tanpa ada yang login." } },
    ],
  },
]
