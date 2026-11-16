# Baseup — by basement.

Aplikasi desktop Windows untuk **backup otomatis database dan folder sistem** dalam satu tempat.

**Backup Database** → file `.sql` lengkap (struktur + data + view + trigger + procedure/function + event)

| Database | Engine |
|---|---|
| MySQL / MariaDB | Bawaan (tanpa instalasi tambahan), opsional `mysqldump` |
| PostgreSQL | `pg_dump` (format plain SQL) |
| SQLite | Bawaan (`node:sqlite`), aman untuk mode WAL; satu file atau satu folder berisi banyak file `.db` |

**Backup Folder & File** → misalnya `C:\xampp\htdocs\app`, folder dokumen, atau konfigurasi server

- **Arsip ZIP bertanggal**: satu `.zip` per backup (ZIP64, nama UTF-8), dengan retensi N versi.
- **Mirror**: salinan 1:1 yang selalu terbaru. Hanya file yang berubah yang disalin, dan file yang dihapus di sumber bisa ikut dihapus.
- **Pengecualian**: pola seperti `node_modules`, `*.log`, `storage/cache`.
- **File terkunci**: file yang sedang dipakai program lain dilewati dan dicatat sebagai peringatan, bukan menggagalkan seluruh backup.

**Lokasi simpan** → hasil backup bisa disimpan ke komputer ini maupun ke server/cloud, dengan **penjelajah folder** di dalam aplikasi

| Tipe | Untuk | Yang bisa dijelajahi |
|---|---|---|
| Komputer ini | drive lokal, USB, drive jaringan | partisi (dengan sisa ruang) & folder |
| Network share (SMB) | server Windows / NAS di kantor | partisi server (`C$`, `D$`) & share, dengan username/password server |
| SFTP / SSH | server Linux, Windows OpenSSH, VPS | folder di server (password atau private key) |
| S3 / Cloud | AWS S3, Cloudflare R2, MinIO, Wasabi, Backblaze B2, DO Spaces | bucket & folder |

- **Folder baru**: bisa dibuat langsung dari penjelajah folder.
- **SFTP/S3**: backup ditulis dulu ke staging lokal lalu diunggah. File besar memakai multipart upload, dan retensi juga berjalan di server/cloud.
- **Google Drive & OneDrive**: login akun lewat browser (OAuth + PKCE), upload bertahap per 10 MB, retensi, dan cek kuota. Butuh Client ID aplikasi OAuth milik Anda (Google Cloud Console / Azure App registrations).
- **Mode mirror**: hanya untuk komputer ini dan Network share. SFTP, S3, Google Drive, dan OneDrive memakai Arsip ZIP.

**Lainnya**
- **Jadwal**: sekali, interval (menit/jam/hari), harian (beberapa jam per hari), mingguan, bulanan, plus tanggal mulai berlaku dan pratinjau 5 jadwal berikutnya.
- **Single & multi database**: satu, beberapa, atau "semua database" (database baru ikut otomatis).
- **Retensi otomatis**: N backup terakhir atau N hari.
- **Verifikasi backup**: hasil dibaca ulang dari lokasi simpan; setiap entri ZIP dicek CRC-nya dan dump SQL harus lengkap sampai penanda akhir. Bisa diverifikasi ulang dari Riwayat.
- **Restore satu klik**: dari Riwayat, kembalikan backup ke database baru (disarankan) atau timpa database asli (Baseup membuat backup pengaman lebih dulu). Arsip folder bisa diekstrak ke folder baru atau ke lokasi asli. File di SFTP/S3/Google Drive/OneDrive diunduh otomatis.
- **Enkripsi AES-256**: file backup menjadi ZIP berpassword standar WinZip AES, jadi bisa dibuka dengan 7-Zip atau WinRAR tanpa Baseup. Password disimpan terenkripsi dan tidak pernah dikirim ke tampilan.
- **Coba ulang otomatis**: backup gagal dicoba lagi 0–5 kali dengan jeda yang bisa diatur.
- **Peringatan**: jadwal terlewat (komputer/aplikasi mati), backup tertinggal (berhasil terakhir terlalu lama), dan disk/kuota cloud hampir penuh.
- **Notifikasi**:
  - Notifikasi Windows dan pusat notifikasi (ikon lonceng) untuk backup berhasil, gagal, atau sebagian.
  - **Pemeriksaan berkala** koneksi database dan folder sumber/tujuan, dengan pemberitahuan saat bermasalah dan saat pulih.
- **Riwayat lengkap**: per item, lokasi file, ukuran, durasi, dan file yang dilewati.
- **Password aplikasi**: layar kunci saat Baseup dibuka, saat dibuka lagi dari tray, dan saat Windows dikunci. Backup terjadwal tetap berjalan.
- **Tur pengenalan & Mulai cepat**: saat pertama dibuka, tur beranimasi menyorot setiap menu beserta fungsi dan langkah pemakaiannya (bisa dibuka lagi lewat tombol **?**). Checklist di Ringkasan memandu sampai backup pertama berhasil.
- **Tampilan**: tema terang/gelap dengan font Geist & Geist Mono (offline).

## Menjalankan

```bash
pnpm install
pnpm start
```

Membuat installer (hasil di `release/`):

```bash
pnpm dist
```

Membuat ulang logo, ikon, dan seluruh brand kit (lihat [assets/brand](assets/brand/README.md)):

```bash
pnpm brand
```

## Pembaruan aplikasi (in-app update)

Halaman **Pengaturan → Tentang → Pembaruan aplikasi** memeriksa versi baru, mengunduh, lalu memasangnya (installer berjalan senyap, aplikasi terbuka kembali otomatis). Pemeriksaan sepenuhnya manual — tidak ada unduhan atau pemasangan otomatis di balik layar.

Menerbitkan versi baru (umpan pembaruan = server statis):

1. Naikkan `version` di `package.json`, lalu `pnpm dist`.
2. Upload **tiga** file dari `release/` ke folder publik server pembaruan:
   - `latest.yml` (metadata versi yang dibaca electron-updater)
   - `Baseup-<versi>.exe`
   - `Baseup-<versi>.exe.blockmap` (unduhan delta — hanya bagian yang berubah)
3. Selesai — tombol "Periksa pembaruan" pada aplikasi terpasang akan menemukan versi baru.

URL server diatur di `package.json` → `build.publish` (`provider: "generic"`), lalu ditulis electron-builder ke `resources/app-update.yml` saat build. Ganti `https://updates.example.com/baseup` dengan URL asli sebelum rilis pertama.

> Saat memasang pembaruan, Service Windows otomatis dijeda agar file di Program Files tidak terkunci, lalu dijalankan lagi oleh versi baru (muncul satu prompt Administrator). Bila installer tidak bertanda tangan, antivirus bisa mengganggu proses ini — lihat catatan code signing di [Pengujian](#pengujian).

## Backup tetap berjalan saat aplikasi ditutup

Scheduler terpisah dari jendela. Atur di **Pengaturan → Layanan latar belakang**:

| Mode | Cara kerja | Cocok untuk |
|---|---|---|
| **Tray** (default) | Tombol × hanya menyembunyikan ke system tray; aktif otomatis saat login Windows. | PC / laptop |
| **Service Windows** | Task Scheduler sebagai akun **SYSTEM**, berjalan sejak komputer menyala, tanpa login, dan tanpa aplikasi dibuka. Restart otomatis bila mati. | Server |

Hanya **satu** scheduler aktif pada satu waktu (`engine.lock`), jadi tidak ada backup ganda. Bila service terpasang, aplikasi desktop menyerahkan jadwal ke service dan berfungsi sebagai panel kontrol.

> Akun SYSTEM tidak bisa memakai drive jaringan yang di-*map* (mis. `Z:`) atau izin akun Windows Anda. Untuk menyimpan ke server lain, buat **Lokasi simpan → Network share** dengan username & password server. Baseup akan login ke server sendiri (`net use`) sebelum menulis.
>
> Kembali ke mode tray: **Pengaturan → Beralih ke mode tray**. Service dicopot, proses agent dihentikan, dan aplikasi langsung mengambil alih jadwal.
>
> Notifikasi Windows tampil selama aplikasi (tray) berjalan. Event dari service tetap tercatat dan muncul saat aplikasi dibuka.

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
    sanitize.js           normalisasi form & penyamaran rahasia (fungsi murni, diuji)
    ipc/                  handler per domain: data, settings, connections, targets,
                          jobs, backups (restore & verifikasi), system, security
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
    restore-task.js       alur restore dari satu entri riwayat
    health.js, schedule.js, oauth.js, auth.js, fswalk.js, store.js, util.js, writer.js, tools.js
  renderer/               UI (HTML/CSS/JS tanpa framework; render via DOM morph)
    lib.js                ikon, format, morph       targets.js  model lokasi simpan
    forms/                dialog & wizard (modal, koneksi, jadwal, lokasi, restore, ...)
    app.js, ui.js         state, shell, delegasi event (ACTIONS / CHANGE_FN), komponen bersama
    pages/                satu file per halaman; tiap file mendaftarkan aksinya sendiri
    tour.js, lock-screen.js, boot.js (dimuat terakhir)
test/                     uji otomatis (node:test) + ui/smoke.js (uji asap tampilan)
assets/                   logo.svg, ikon, font Geist (OFL), brand/ (logo, banner, aset repository)
```

Menambah aksi tombol: beri elemen `data-act="nama-aksi"` lalu daftarkan di file halamannya dengan `Object.assign(ACTIONS, { "nama-aksi"(el) { ... } })`. Menambah handler IPC: tambahkan fungsi di modul `src/main/ipc/` yang sesuai; nama otomatis tersedia sebagai `window.api.nama()`.

## Pengujian

```bash
pnpm test
```

Uji unit & integrasi (ZIP/AES, verifikasi, restore, engine, cloud dengan API tiruan, password, normalisasi data) berjalan dengan Node bawaan Electron dan folder data sementara.

```bash
pnpm test:ui
```

Uji asap tampilan: membuka aplikasi sungguhan dengan data contoh, mengunjungi setiap halaman, dialog, wizard, tur, restore, dan layar kunci.
