# Brand kit Baseup

Semua aset dibuat dari satu skrip. Untuk mengubah logo atau warna, edit `scripts/make-brand.js`, lalu jalankan:

```bash
pnpm brand
```

Perintah itu juga memperbarui ikon aplikasi (`assets/icon.ico`, `icon.png`, `tray*.png`, `logo.svg`).

## Isi folder

| Folder | File | Dipakai untuk |
|---|---|---|
| `logo/` | `baseup-logo.svg`, `baseup-logo-{32…1024}.png` | Logo utama (tile gunmetal) |
| `logo/` | `baseup-mark-for-dark-bg.*`, `baseup-mark-for-light-bg.*` | Simbol database, latar transparan |
| `lockup/` | `baseup-lockup-for-{dark,light}-bg.*` | Simbol + tulisan Baseup, latar transparan |
| `lockup/` | `baseup-wordmark-for-{dark,light}-bg.svg` | Tulisan Baseup saja |
| `banner/` | `baseup-readme-banner-{dark,light}.*` | Banner atas README (1280×320, PNG 2×) |
| `banner/` | `baseup-overview-{dark,light}.*` | Ilustrasi alur kerja di README (1280×620, PNG 2×) |
| `banner/` | `baseup-social-preview.*` | Social preview repository (1280×640) |
| `repo/` | `baseup-avatar-500.png` | Avatar repository / organisasi |
| `repo/` | `favicon.ico`, `favicon-32.png`, `apple-touch-icon-180.png` | Favicon situs |

`for-dark-bg` berarti untuk diletakkan **di atas latar gelap**, dan sebaliknya. Teks di semua SVG sudah menjadi kurva, jadi tampil sama tanpa perlu font Geist terpasang.

## Pakai di README

Banner yang otomatis mengikuti tema GitHub pembaca:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/banner/baseup-readme-banner-dark.png">
  <img src="assets/brand/banner/baseup-readme-banner-light.png" alt="Baseup">
</picture>
```

Logo kecil di tengah:

```html
<p align="center"><img src="assets/brand/logo/baseup-logo-128.png" width="96" alt="Baseup"></p>
```

Social preview dipasang di GitHub lewat **Settings → General → Social preview → Edit**, lalu unggah `banner/baseup-social-preview.png`.

## Warna

| Nama | Hex | Peran |
|---|---|---|
| Gunmetal | `#1d1f23` | Tile logo, latar gelap, teks di latar terang |
| Steel | `#eceae6` | Badan silinder dan teks di latar gelap |
| Signal orange | `#ff5a1f` | Tutup silinder, satu-satunya aksen |
| Paper | `#f6f2ea` | Latar banner terang |

## Aturan singkat

- Nama produk ditulis **Baseup**, bukan BaseUp atau BASEUP.
- Simbol adalah silinder database: dua irisan dan tutup oranye yang sedikit terangkat. Tutup selalu oranye.
- Jangan menambah gradien, bayangan, atau outline pada logo.
- Beri ruang kosong di sekeliling simbol minimal setinggi tutup silinder.

Font: Geist & Geist Mono (SIL Open Font License), `assets/fonts/OFL-LICENSE.txt`.
