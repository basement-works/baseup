# BaseUp — by basement.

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
- **Mode mirror**: hanya untuk komputer ini dan Network share. SFTP/S3 memakai Arsip ZIP.

**Lainnya**
- **Jadwal**: sekali, interval (menit/jam/hari), harian (beberapa jam per hari), mingguan, bulanan, plus tanggal mulai berlaku dan pratinjau 5 jadwal berikutnya.
- **Single & multi database**: satu, beberapa, atau "semua database" (database baru ikut otomatis).
- **Retensi otomatis**: N backup terakhir atau N hari.
- **Notifikasi**:
  - Notifikasi Windows dan pusat notifikasi (ikon lonceng) untuk backup berhasil, gagal, atau sebagian.
  - **Pemeriksaan berkala** koneksi database dan folder sumber/tujuan, dengan pemberitahuan saat bermasalah dan saat pulih.
- **Riwayat lengkap**: per item, lokasi file, ukuran, durasi, dan file yang dilewati.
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

Membuat ulang ikon dari `assets/logo.svg`:

```bash
pnpm icons
```

## Backup tetap berjalan saat aplikasi ditutup

Scheduler terpisah dari jendela. Atur di **Pengaturan → Layanan latar belakang**:

| Mode | Cara kerja | Cocok untuk |
|---|---|---|
| **Tray** (default) | Tombol × hanya menyembunyikan ke system tray; aktif otomatis saat login Windows. | PC / laptop |
| **Service Windows** | Task Scheduler sebagai akun **SYSTEM**, berjalan sejak komputer menyala, tanpa login, dan tanpa aplikasi dibuka. Restart otomatis bila mati. | Server |

Hanya **satu** scheduler aktif pada satu waktu (`engine.lock`), jadi tidak ada backup ganda. Bila service terpasang, aplikasi desktop menyerahkan jadwal ke service dan berfungsi sebagai panel kontrol.

> Akun SYSTEM tidak bisa memakai drive jaringan yang di-*map* (mis. `Z:`) atau izin akun Windows Anda. Untuk menyimpan ke server lain, buat **Lokasi simpan → Network share** dengan username & password server. BaseUp akan login ke server sendiri (`net use`) sebelum menulis.
>
> Kembali ke mode tray: **Pengaturan → Beralih ke mode tray**. Service dicopot, proses agent dihentikan, dan aplikasi langsung mengambil alih jadwal.
>
> Notifikasi Windows tampil selama aplikasi (tray) berjalan. Event dari service tetap tercatat dan muncul saat aplikasi dibuka.

## Data aplikasi

`C:\ProgramData\BaseUp` (bisa diubah lewat env `BASEUP_DATA_DIR`):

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

## Struktur kode

```
src/
  main.js              proses utama Electron (window, tray, IPC, notifikasi)
  agent.js             mode headless / service (--agent)
  service.js           pasang/copot service Windows
  core/
    engine.js          scheduler, lock, eksekusi job, health check, event
    runners/database.js  job database   runners/files.js  job folder (ZIP / mirror)
    runners/deliver.js   mengantar file ke lokasi simpan (langsung / staging + upload)
    targets/           local.js, smb.js, sftp.js, s3.js (klien S3 SigV4 + multipart)
    drivers/           mysql.js, postgres.js, sqlite.js
    zip.js             penulis ZIP streaming + ZIP64
    fswalk.js          pemindai folder + pola pengecualian
    health.js          pemeriksaan koneksi & folder
    schedule.js        perhitungan jadwal (dipakai engine & UI)
    store.js, util.js, writer.js, tools.js
  renderer/            UI (HTML/CSS/JS tanpa framework; render via DOM morph)
assets/                logo.svg, ikon, font Geist (OFL)
```
