<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/banner/baseup-readme-banner-dark.png">
  <img src="assets/brand/banner/baseup-readme-banner-light.png" alt="Baseup, backup otomatis untuk database dan folder">
</picture>

Baseup mem-backup database dan folder di Windows sesuai jadwal, lalu membaca ulang hasilnya untuk memastikan file itu bisa dipulihkan. Gratis dan open source.

[![CI](https://github.com/basement-works/baseup/actions/workflows/ci.yml/badge.svg)](https://github.com/basement-works/baseup/actions/workflows/ci.yml)

## Mulai

1. Unduh installer dari [halaman rilis](https://github.com/basement-works/baseup/releases/latest). Butuh Windows 10 atau 11, 64-bit.
2. Hubungkan database atau pilih folder.
3. Tentukan jadwal dan lokasi simpan.

Setelah itu Baseup bekerja di system tray. Di server, pasang sebagai Service Windows supaya backup jalan sejak komputer menyala, tanpa perlu login.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/banner/baseup-overview-dark.png">
  <img src="assets/brand/banner/baseup-overview-light.png" alt="Database dan folder dibackup terjadwal, dienkripsi, diverifikasi, lalu disimpan ke komputer ini, jaringan, server, atau cloud">
</picture>

## Yang didukung

| | |
|---|---|
| **Sumber** | MySQL, MariaDB, PostgreSQL (butuh `pg_dump`), SQLite, dan folder apa pun |
| **Lokasi simpan** | Disk lokal, network share, SFTP, S3 dan yang kompatibel, Google Drive, OneDrive |
| **Hasil** | `.sql`, `.sql.gz`, atau `.zip`. Folder juga bisa di-mirror 1:1 ke disk atau network share |

## Fitur

- **Restore.** Pilih backup dari riwayat, atau file `.sql` dan `.zip` mana pun. Kalau database lama ditimpa, isinya disimpan dulu.
- **Enkripsi AES-256.** Formatnya ZIP standar, jadi tetap bisa dibuka dengan 7-Zip atau WinRAR.
- **Verifikasi.** Setiap file hasil backup dibaca ulang di lokasi simpannya.
- **Peringatan.** Anda diberi tahu saat backup gagal, jadwal terlewat, atau disk hampir penuh.
- **Pembersihan otomatis.** Simpan sekian backup terakhir atau sekian hari terakhir.
- **Pindah komputer.** Jadwal, koneksi, dan password dibawa dalam satu file terkunci.

## Perlu diketahui

- Password enkripsi tidak bisa dipulihkan. Kalau hilang, backup-nya tidak bisa dibuka.
- Service Windows tidak melihat drive hasil *map* seperti `Z:`. Tambahkan server itu sebagai lokasi **Network share**.
- Google Drive dan OneDrive butuh Client ID OAuth milik Anda sendiri.

## Untuk developer

```bash
pnpm install
pnpm start
```

Tes, struktur kode, dan cara merilis ada di [docs/pengembangan.md](docs/pengembangan.md). Situsnya ada di [web/](web/README.md).

Lisensi MIT · [Basement Works](https://github.com/basement-works)
