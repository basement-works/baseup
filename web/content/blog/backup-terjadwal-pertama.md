---
title: Backup terjadwal pertamamu dalam lima menit
excerpt: Pasang Baseup, hubungkan database, pilih tujuan, lalu biarkan berjalan tiap malam. Tur singkat seluruh setup.
date: 2026-12-12
lang: id
author:
  name: Basement Works
  role: Tim Baseup
draft: false
---

Baseup mengerjakan satu hal: menyalin database dan folder ke tempat aman sesuai jadwal, lalu memastikan salinannya bisa dibaca. Panduan ini membahas seluruh setup-nya.

## 1. Pasang

Unduh installer dari [halaman rilis](https://github.com/basement-works/baseup/releases) lalu jalankan. Baseup berjalan di Windows 10 dan 11, 64-bit. Tidak perlu akun atau daftar.

## 2. Tambah sumber

Klik **Job baru** dan pilih yang mau di-backup:

- **MySQL / MariaDB** atau **PostgreSQL**: isi host, user, dan password. Database baru di server itu ikut otomatis.
- **SQLite**: pilih file database-nya.
- **Folder**: pilih satu atau beberapa folder, lalu tambahkan pengecualian seperti `node_modules` atau `*.log`.

## 3. Pilih tujuan

Backup di disk yang sama dengan aslinya ikut hilang kalau disk itu rusak. Simpan minimal satu salinan di tempat lain:

- drive kedua atau disk USB untuk restore cepat,
- **Folder jaringan (SMB)** di NAS atau server lain,
- **SFTP**, **penyimpanan kompatibel S3** (AWS, R2, B2, Wasabi, MinIO), **Google Drive**, atau **OneDrive** untuk salinan di luar kantor.

> Drive yang di-map seperti `Z:` milik akun login, bukan service di latar belakang. Tambahkan share-nya sebagai tujuan Folder jaringan dengan username dan password sendiri.

## 4. Atur jadwal

Pilih jam, atau beberapa kali sehari. Tentukan berapa salinan yang disimpan. Backup lama terhapus setelah tiap run yang berhasil.

## 5. Biarkan berjalan

Aktifkan **Windows Service** di Pengaturan supaya backup tetap jalan walau tidak ada yang login. Tiap run menulis arsip, memverifikasinya, dan mencatat hasilnya di riwayat. Restore cukup sekali klik, ke database baru atau menimpa yang asli dengan salinan pengaman lebih dulu.

Selesai. Cek riwayatnya besok pagi.
