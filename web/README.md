# Baseup — situs web

Situs produk Baseup (basement works). Next.js 16 (App Router, Cache Components), Tailwind v4, shadcn/ui, Motion, Lenis, dan Vercel Analytics.

## Menjalankan

```bash
pnpm install
pnpm dev
```

Build produksi: `pnpm build`. Semua halaman dirender statis.

## Deploy ke Vercel

Set **Root Directory** proyek ke `web`. Analytics aktif otomatis setelah Web Analytics dinyalakan di dashboard Vercel.
URL kanonik (untuk Open Graph, sitemap) diambil dari `NEXT_PUBLIC_SITE_URL`, atau dari domain produksi Vercel bila tidak diisi.
Kalau memakai domain sendiri, isi `NEXT_PUBLIC_SITE_URL` (mis. `https://baseup.basement.works`) agar gambar preview link
memakai domain itu. Cek hasilnya di https://www.opengraph.xyz atau Post Inspector LinkedIn setelah deploy.

Preview link (WhatsApp, X, LinkedIn, Slack, Discord, Facebook): judul, deskripsi ≤155 karakter, dan gambar 1200×630
dari `src/lib/og.tsx` (dipakai oleh `opengraph-image.tsx` dan `twitter-image.tsx`, font Geist statis di `src/fonts/og`).

## Struktur

```
src/
  app/                 layout (font Geist lokal, tema, analytics), page, robots, sitemap, ikon & OG image
  lib/site.ts          versi, tautan unduh/repo, daftar navigasi  ← ubah versi di sini saat rilis
  components/
    providers.tsx      tema terang/gelap (tanpa kedip), Lenis smooth scroll, scrollTo
    shell/rail.tsx     rail kiri + bar atas (gaya panel JOYCO Hub)
    kit/               Panel, PanelHead, Brackets, Scramble, Magnetic, Reveal, Marquee, tombol
    art/pipeline.tsx   ilustrasi hero: sumber → engine → tujuan, paket data beranimasi, bisa diklik
    sections/          hero, cara kerja, fitur, simulator, tujuan, FAQ, penutup
    ui/                komponen shadcn (radius 0)
```

## Warna

Token di `src/app/globals.css`. Latar terang `#f4f3ef` (putih halus), latar gelap `#121212` (abu gelap), aksen tunggal `#ff4500`.
Logo dan favicon disalin dari `../assets/brand` (dibuat oleh `pnpm brand` di root). Gambar Open Graph dibuat oleh `src/app/opengraph-image.tsx`.
Copy situs berbahasa Inggris.
