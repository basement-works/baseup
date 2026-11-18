<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/banner/baseup-readme-banner-dark.png">
  <img src="assets/brand/banner/baseup-readme-banner-light.png" alt="Baseup — backup otomatis untuk database dan folder">
</picture>

<p align="center">
  Aplikasi desktop Windows untuk <b>backup otomatis database dan folder</b> dalam satu tempat.<br>
  <sub>dibuat oleh <b>Basement Works</b></sub>
</p>

<p align="center">
  <img alt="Windows 10 | 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-1d1f23?style=flat-square">
  <img alt="Versi 1.8.2" src="https://img.shields.io/badge/versi-1.8.2-ff5a1f?style=flat-square">
  <img alt="Electron 44" src="https://img.shields.io/badge/Electron-44-1d1f23?style=flat-square">
  <img alt="Lisensi MIT" src="https://img.shields.io/badge/lisensi-MIT-1d1f23?style=flat-square">
</p>

<p align="center">
  <a href="#cara-kerja">Cara kerja</a> ·
  <a href="#fitur">Fitur</a> ·
  <a href="#menjalankan">Menjalankan</a> ·
  <a href="#backup-tetap-berjalan-saat-aplikasi-ditutup">Mode latar belakang</a> ·
  <a href="#merilis-update">Merilis update</a> ·
  <a href="#struktur-kode">Struktur kode</a>
</p>

## Sekilas

- **Database & folder** — MySQL/MariaDB, PostgreSQL, SQLite, dan folder apa pun (ZIP bertanggal atau mirror 1:1).
- **Simpan di mana saja** — komputer ini, network share (SMB), SFTP/SSH, S3-compatible, Google Drive, OneDrive.
- **Aman** — enkripsi AES-256 (bisa dibuka 7-Zip/WinRAR), verifikasi setiap backup, restore satu klik.
- **Jalan sendiri** — jadwal fleksibel, retensi otomatis, coba ulang, notifikasi, dan bisa berjalan sebagai Service Windows.

## Cara kerja

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/banner/baseup-overview-dark.png">
  <img src="assets/brand/banner/baseup-overview-light.png" alt="Alur Baseup: database (MySQL, MariaDB, PostgreSQL, SQLite) dan folder dibackup terjadwal, terenkripsi AES-256, dan terverifikasi, lalu disimpan ke komputer ini, network share SMB, SFTP/SSH, atau cloud (S3, Google Drive, OneDrive)">
</picture>

## Fitur

### 1 · Sumber backup

**Database** → file `.sql` lengkap (struktur + data + view + trigger + procedure/function + event)

| Database | Engine |
|---|---|
| MySQL / MariaDB | Bawaan (tanpa instalasi tambahan), opsional `mysqldump` |
| PostgreSQL | `pg_dump` (format plain SQL) |
| SQLite | Bawaan (`node:sqlite`), aman untuk mode WAL; satu file atau satu folder berisi banyak file `.db` |

Bisa satu, beberapa, atau **semua database** (database baru ikut otomatis).

**Folder & file** → misalnya `C:\xampp\htdocs\app`, folder dokumen, atau konfigurasi server

| Mode | Hasil |
|---|---|
| **Arsip ZIP** | satu `.zip` bertanggal per backup (ZIP64, nama UTF-8), dengan retensi N versi |
| **Mirror** | salinan 1:1 yang selalu terbaru; hanya file yang berubah yang disalin, file yang dihapus di sumber bisa ikut dihapus |

Pola pengecualian seperti `node_modules`, `*.log`, `storage/cache` didukung. File yang sedang dikunci program lain dilewati dan dicatat sebagai peringatan, bukan menggagalkan seluruh backup.

### 2 · Lokasi simpan

Dilengkapi **penjelajah folder** di dalam aplikasi, termasuk membuat folder baru.

| Tipe | Untuk | Yang bisa dijelajahi |
|---|---|---|
| Komputer ini | drive lokal, USB, drive jaringan | partisi (dengan sisa ruang) & folder |
| Network share (SMB) | server Windows / NAS di kantor | partisi server (`C$`, `D$`) & share, dengan username/password server |
| SFTP / SSH | server Linux, Windows OpenSSH, VPS | folder di server (password atau private key) |
| S3 / Cloud | AWS S3, Cloudflare R2, MinIO, Wasabi, Backblaze B2, DO Spaces | bucket & folder |
| Google Drive / OneDrive | akun pribadi atau kantor | folder di drive |

<details>
<summary>Catatan lokasi simpan</summary>

- **SFTP/S3**: backup ditulis dulu ke staging lokal lalu diunggah. File besar memakai multipart upload, dan retensi juga berjalan di server/cloud.
- **Google Drive & OneDrive**: login akun lewat browser (OAuth + PKCE), upload bertahap per 10 MB, retensi, dan cek kuota. Butuh Client ID aplikasi OAuth milik Anda (Google Cloud Console / Azure App registrations).
- **Mode mirror**: hanya untuk komputer ini dan Network share. SFTP, S3, Google Drive, dan OneDrive memakai Arsip ZIP.

</details>

### 3 · Keamanan & pemulihan

| | |
|---|---|
| **Enkripsi AES-256** | File backup menjadi ZIP berpassword standar WinZip AES, bisa dibuka dengan 7-Zip atau WinRAR tanpa Baseup. Password disimpan terenkripsi dan tidak pernah dikirim ke tampilan. |
| **Verifikasi backup** | Hasil dibaca ulang dari lokasi simpan; setiap entri ZIP dicek CRC-nya dan dump SQL harus lengkap sampai penanda akhir. Bisa diverifikasi ulang dari Riwayat. |
| **Restore satu klik** | Dari Riwayat, kembalikan ke database baru (disarankan) atau timpa database asli (Baseup membuat backup pengaman lebih dulu). Arsip folder bisa diekstrak ke folder baru atau ke lokasi asli. File di SFTP/S3/Google Drive/OneDrive diunduh otomatis. |
| **Password aplikasi** | Layar kunci saat Baseup dibuka, dibuka lagi dari tray, dan saat Windows dikunci. Backup terjadwal tetap berjalan. |

### 4 · Otomatis & terpantau

| | |
|---|---|
| **Jadwal** | Sekali, interval (menit/jam/hari), harian (beberapa jam per hari), mingguan, bulanan, plus tanggal mulai berlaku dan pratinjau 5 jadwal berikutnya. |
| **Retensi** | N backup terakhir atau N hari. |
| **Coba ulang** | Backup gagal dicoba lagi 0–5 kali dengan jeda yang bisa diatur. |
| **Peringatan** | Jadwal terlewat (komputer/aplikasi mati), backup tertinggal (berhasil terakhir terlalu lama), dan disk/kuota cloud hampir penuh. |
| **Notifikasi** | Notifikasi Windows dan pusat notifikasi (ikon lonceng) untuk backup berhasil, gagal, atau sebagian, plus pemeriksaan berkala koneksi database dan folder sumber/tujuan (diberi tahu saat bermasalah dan saat pulih). |
| **Riwayat** | Per item: lokasi file, ukuran, durasi, dan file yang dilewati. |

### 5 · Tampilan

- **Tur pengenalan & Mulai cepat**: saat pertama dibuka, tur beranimasi menyorot setiap menu beserta fungsi dan langkah pemakaiannya (bisa dibuka lagi lewat tombol **?**). Checklist di Ringkasan memandu sampai backup pertama berhasil.
- **Tema terang/gelap** dengan font Geist & Geist Mono (offline).

## Menjalankan

```bash
pnpm install
pnpm start
```

| Perintah | Fungsi |
|---|---|
| `pnpm dist` | Membuat installer (hasil di `release/`) |
| `pnpm brand` | Membuat ulang logo, ikon, banner, dan seluruh brand kit (lihat [assets/brand](assets/brand/README.md)) |
| `pnpm test` | Uji unit & integrasi |
| `pnpm test:ui` | Uji asap tampilan |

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

<details>
<summary>Lihat struktur folder</summary>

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

</details>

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
