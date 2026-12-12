# Brand kit Baseup

Semua aset dibuat dari satu skrip. Untuk mengubah logo atau warna, edit `scripts/make-brand.js`, lalu jalankan:

```bash
pnpm brand
```

Perintah itu juga memperbarui ikon aplikasi (`assets/icon.ico`, `icon.png`, `tray*.png`, `logo.svg`). Bentuk mark sama persis dengan situs web (`web/src/components/brand/mark.tsx`, `web/src/app/icon.svg`).

## Isi folder

| Folder | File | Dipakai untuk |
|---|---|---|
| `logo/` | `baseup-logo.svg`, `baseup-logo-{32…1024}.png` | Logo utama (tile hitam, sama dengan ikon aplikasi) |
| `logo/` | `baseup-mark-for-dark-bg.*`, `baseup-mark-for-light-bg.*` | Mark tiga lapisan, latar transparan |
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
| Ink | `#0a0a0a` | Tile logo, teks di latar terang |
| Paper | `#ffffff` | Latar terang |
| Night | `#0a0a0b` | Latar gelap |
| Snow | `#ededed` | Teks dan lapisan mark di latar gelap |
| Orange | `#ff4500` (terang) / `#ff5a1f` (gelap & tile) | Lapisan atas mark, satu-satunya aksen |

## Aturan singkat

- Nama produk ditulis **Baseup**, bukan BaseUp atau BASEUP.
- Mark terdiri dari tiga lapisan isometrik di grid 32×32 dengan garis 2.5: dua lapisan bawah (basis/data) berupa garis, lapisan atas terisi oranye ("up"). Lapisan atas selalu oranye.
- Ikon 16 px digambar per piksel (`tile16()` di skrip) agar tetap tajam di tray; 20–24 px memakai varian dengan mark lebih besar.
- Wordmark: Geist semibold, tracking -0.035em; di lockup, mark 22 : celah 8 : teks 17.
- Jangan menambah gradien, bayangan, atau outline pada logo.
- Beri ruang kosong di sekeliling mark minimal setinggi satu lapisan.

Font: Geist & Geist Mono (SIL Open Font License), `assets/fonts/OFL-LICENSE.txt`.
