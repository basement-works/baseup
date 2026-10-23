# BaseUp — Backup Database Otomatis

Aplikasi desktop (Windows) untuk backup **MySQL / MariaDB** dan **PostgreSQL** secara otomatis
ke file **.sql** lengkap (struktur + data + view + trigger + procedure/function + event).

- Backup **satu database** atau **banyak database** sekaligus (atau "semua database", termasuk database baru yang dibuat nanti).
- **Folder penyimpanan bebas**: lokal, drive eksternal, folder jaringan (`\\NAS\backup`), atau folder Google Drive/OneDrive.
- **Jadwal fleksibel**: sekali, tiap N menit/jam/hari, harian (bisa beberapa jam per hari), mingguan (pilih hari), bulanan (tanggal tertentu / hari terakhir), plus tanggal mulai berlaku.
- **Retensi otomatis**: simpan N backup terakhir atau hapus yang lebih lama dari N hari.
- Opsi kompres `.sql.gz`, `DROP TABLE`, `CREATE DATABASE`, hapus `DEFINER`.
- Riwayat, progress real-time, notifikasi Windows, tema terang/gelap.

## Menjalankan

Butuh Node.js 18+.

```bash
npm install
npm start
```

Membuat installer `.exe` (hasil di folder `dist/`):

```bash
npm run dist
```

## Bagaimana backup tetap berjalan saat aplikasi ditutup?

Scheduler backup terpisah dari jendela aplikasi. Ada dua mode (atur di **Pengaturan → Layanan latar belakang**):

| Mode | Cara kerja | Cocok untuk |
|---|---|---|
| **Tray** (default) | Menutup jendela (×) hanya menyembunyikan aplikasi ke system tray; scheduler tetap jalan. Aplikasi otomatis aktif saat login Windows. | PC / laptop pribadi |
| **Service Windows** | Didaftarkan ke Task Scheduler sebagai akun **SYSTEM**, berjalan sejak komputer menyala — **tanpa perlu login dan tanpa aplikasi dibuka**. Otomatis restart bila mati. Perlu izin Administrator sekali saat memasang. | Server |

Hanya **satu** scheduler yang aktif pada satu waktu (dikunci lewat `engine.lock`), jadi tidak ada backup ganda.
Jika service terpasang, aplikasi desktop otomatis menyerahkan scheduler ke service dan hanya berfungsi sebagai panel kontrol.

> Catatan service: akun SYSTEM tidak bisa melihat drive jaringan yang di-*map* (mis. `Z:`). Gunakan path UNC seperti `\\server\folder`.

Mode headless juga bisa dijalankan manual: `npm run agent` (Node) atau `BaseUp.exe --agent`.

## Engine backup

- **MySQL/MariaDB** — engine bawaan (tanpa perlu `mysqldump`): transaksi konsisten (`REPEATABLE READ` + consistent snapshot), data biner sebagai hex, kolom generated dilewati, timezone `+00:00`, view diurutkan sesuai dependensi.
  Opsional: pakai `mysqldump` resmi (dideteksi otomatis dari XAMPP, Laragon, MySQL Server, MariaDB, atau PATH).
- **PostgreSQL** — memakai `pg_dump` (format plain SQL). Install PostgreSQL client tools bila belum ada.

File ditulis sebagai `.part` lalu di-*rename* setelah selesai, sehingga backup yang gagal/terputus tidak meninggalkan file rusak.

Nama file: `<folder>/<database>/<database>_YYYY-MM-DD_HH-mm-ss.sql[.gz]`

## Data aplikasi

Semua konfigurasi disimpan di `C:\ProgramData\BaseUp` (bisa diubah dengan env `BASEUP_DATA_DIR`):

- `config.json` — koneksi (password terenkripsi AES-256-GCM), jadwal, pengaturan
- `state.json` — waktu backup berikutnya/terakhir per jadwal
- `history.jsonl` — riwayat backup
- `logs/` — log engine
- `queue/` — perintah dari UI ke scheduler (mis. "backup sekarang")

## Struktur kode

```
src/
  main.js            proses utama Electron (window, tray, IPC, auto-start)
  agent.js           mode headless / service
  service.js         pasang/copot service Windows (Task Scheduler)
  preload.js         jembatan API aman ke UI
  core/
    engine.js        scheduler + eksekusi backup + retensi + lock
    schedule.js      perhitungan jadwal (dipakai engine & UI)
    store.js         penyimpanan file, enkripsi, riwayat, log
    writer.js        penulis file (gzip + backpressure)
    tools.js         deteksi & eksekusi mysqldump / pg_dump
    drivers/mysql.js, drivers/postgres.js
  renderer/          UI (HTML/CSS/JS tanpa framework)
scripts/make-icon.js membuat ikon PNG
```
