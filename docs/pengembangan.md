# Pengembangan Baseup

## Perintah

| Perintah | Fungsi |
|---|---|
| `pnpm start` | Menjalankan aplikasi dari kode sumber |
| `pnpm test` | Uji unit & integrasi |
| `pnpm test:ui` | Uji asap tampilan: semua halaman, dialog, dan wizard |
| `pnpm test:e2e` | Uji E2E aplikasi, diklik seperti pengguna |
| `pnpm test:e2e:web` | Uji E2E situs (jalankan `pnpm --dir web build` dulu) |
| `pnpm dist` | Membuat installer di `release/` |
| `pnpm brand` | Membuat ulang logo, ikon, dan banner ([assets/brand](../assets/brand/README.md)) |

Semua tes memakai folder data sementara, jadi backup dan pengaturan Baseup di komputer Anda tidak tersentuh.

Tes ke server database sungguhan (`test/live-db.test.js`) hanya jalan bila alamatnya diisi. Tes ini membuat dan menghapus database `baseup_uji` dan `baseup_uji_baru`.

```powershell
$env:BASEUP_TEST_MYSQL = "mysql://root:password@127.0.0.1:3306"
$env:BASEUP_TEST_PG = "postgres://postgres:password@127.0.0.1:5432"
pnpm test
```

[CI](../.github/workflows/ci.yml) menjalankan semuanya di setiap push ke `main` dan setiap pull request.

## Struktur kode

```
src/
  main.js                 titik masuk Electron: --agent, single instance, siklus hidup
  preload.js              jembatan aman: window.api.<nama>() -> handler IPC bernama sama
  agent.js                mode headless / Service Windows (--agent)
  service.js              pasang/copot Service Windows (Task Scheduler)
  main/                   proses utama
    state.js              status bersama (jendela, engine, keluar)
    window.js, tray.js    jendela utama & menu system tray
    lock.js               kunci aplikasi (handler yang boleh dipanggil saat terkunci)
    notifications.js      notifikasi Windows dari events.jsonl
    autostart.js          jalankan saat login Windows
    transfer.js           ekspor & impor pengaturan (.baseup)
    sanitize.js           normalisasi form & penyamaran rahasia (fungsi murni, diuji)
    ipc/                  handler per domain: data, settings, connections, targets,
                          jobs, backups (restore & verifikasi), transfer, system, security
  core/                   logika backup, tanpa Electron (dipakai aplikasi & service)
    engine.js             scheduler, kepemilikan lock, eksekusi job, retry, health
    messages.js           teks event & notifikasi
    runners/              database.js, files.js (ZIP / mirror), deliver.js (kirim + verifikasi)
    targets/              local, smb, sftp, s3 (SigV4 + multipart), cloud (Google Drive & OneDrive)
    drivers/              mysql, postgres, sqlite
    zip.js, unzip.js      tulis & baca ZIP streaming (ZIP64, AES-256)
    zipcrypto.js          WinZip AES-256 (AE-2)
    verify.js             verifikasi file backup
    restore.js            restore database & folder (pemecah SQL streaming)
    restore-task.js       alur restore dari riwayat atau file pilihan
    tls.js                pemeriksaan sertifikat server database
    health.js, schedule.js, oauth.js, auth.js, fswalk.js, store.js, util.js, writer.js, tools.js
  renderer/               UI (HTML/CSS/JS tanpa framework; render via DOM morph)
    icons.js              ikon Phosphor             lib.js      format, morph
    targets.js            model lokasi simpan
    forms/                dialog & wizard (modal, koneksi, jadwal, lokasi, restore, ...)
    app.js, ui.js         state, shell, delegasi event (ACTIONS / CHANGE_FN), komponen bersama
    pages/                satu file per halaman; tiap file mendaftarkan aksinya sendiri
    tour.js, lock-screen.js, boot.js (dimuat terakhir)
test/                     uji otomatis (node:test) + ui/smoke.js (uji asap tampilan)
e2e/                      uji Playwright: app/ (desktop) dan web/ (situs)
web/                      situs, blog, dan admin (Next.js)
assets/                   logo.svg, ikon, font Geist (OFL), brand/ (logo, banner, aset repository)
```

Menambah aksi tombol: beri elemen `data-act="nama-aksi"` lalu daftarkan di file halamannya dengan `Object.assign(ACTIONS, { "nama-aksi"(el) { ... } })`. Menambah handler IPC: tambahkan fungsi di modul `src/main/ipc/` yang sesuai; nama otomatis tersedia sebagai `window.api.nama()`.

## Data aplikasi

`C:\ProgramData\Baseup` (bisa diubah lewat env `BASEUP_DATA_DIR`):

| File | Isi |
|---|---|
| `config.json` | koneksi & lokasi simpan (password/key terenkripsi AES-256-GCM), jadwal, pengaturan |
| `staging/` | file sementara sebelum diunggah ke SFTP/S3 |
| `state.json` | waktu backup berikutnya/terakhir |
| `status.json` | progress backup yang sedang berjalan |
| `health.json` | hasil pemeriksaan koneksi & folder |
| `history.jsonl` | riwayat backup |
| `events.jsonl` | notifikasi |
| `logs/` | log engine |
| `queue/` | perintah UI → scheduler |

## Merilis update

Pengguna menekan **Pengaturan → Tentang → Periksa update**; Baseup juga memeriksa otomatis saat dibuka dan setiap 12 jam (bisa dimatikan). Installer yang diunduh diverifikasi SHA-512 sebelum dipasang, lalu dipasang dengan satu izin Administrator: Service Windows dihentikan sementara, installer berjalan senyap, dan Baseup terbuka lagi otomatis.

1. Naikkan `version` di `package.json`, lalu `pnpm dist`.
2. Unggah dua file dari folder hasil build: `Baseup-<versi>.exe` dan `latest.yml` (jangan diubah; berisi checksum).
3. Taruh di salah satu sumber update:
   - **GitHub Releases** (bawaan, dari `repository` di `package.json`): buat rilis dan lampirkan kedua file. Repository harus **publik** karena aplikasi tidak menyimpan token. Catatan rilis diambil dari deskripsi rilis.
   - **URL** (website, S3, R2): taruh kedua file di satu folder, lalu isi **Sumber update** dengan URL folder itu.
   - **Folder jaringan** (praktis untuk kantor): salin kedua file ke mis. `\\server\baseup-update`, lalu isi **Sumber update** dengan path itu.

Catatan rilis untuk sumber URL/folder bisa ditambahkan di `latest.yml` sebagai blok `releaseNotes: |`.
