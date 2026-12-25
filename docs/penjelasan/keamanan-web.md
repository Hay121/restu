# Keamanan web

Berkas: `src/lib/security-headers.ts`, `next.config.ts`, `src/lib/http.ts`. Tes: `tests/unit/header-keamanan.test.ts`, `tests/unit/video-demo.test.ts`, `tests/unit/http.test.ts`, `tests/integration/batas-rute.test.ts`, `scripts/smoke.ts`.

## Apa

Setiap jawaban server, baik halaman maupun rute, membawa lima *header* yang membatasi peramban.

| *Header* | Yang dicegah |
|---|---|
| `Content-Security-Policy` | Skrip, gambar, formulir, dan kiriman data ke atau dari situs lain. Skrip yang ditulis di dalam HTML juga ditolak |
| `X-Frame-Options`, dan `frame-ancestors` di CSP | Situs lain membingkai Restu lalu menipu pemilik supaya menekan tombolnya |
| `X-Content-Type-Options` | Peramban menebak sendiri jenis berkas |
| `Referrer-Policy` | Alamat lengkap, misalnya tautan bayar, terbawa ke situs lain |
| `Permissions-Policy` | Kamera, mikrofon, lokasi, dan pembayaran peramban. Restu tidak memakainya |

## Kenapa

Pesan pelanggan adalah teks dari orang tak dikenal, dan pesan itu tampil di layar pemilik. React sudah menulisnya sebagai teks biasa. CSP adalah lapis kedua: kalau suatu hari ada celah, skripnya tetap tidak jalan dan datanya tidak bisa dikirim keluar.

## Alur

1. `next.config.ts` memasang *header* yang sama untuk semua alamat (`/:path*`).
2. `experimental.externalBrowserRuntime` membuat Next menaruh datanya di elemen `<template>`, bukan di skrip sisipan. Karena itu `script-src` cukup berisi `'self'`, dan halaman depan tetap statis. `htmlLimitedBots: /.*/` menutup satu sisanya, yaitu skrip pemindah ikon yang muncul bila judul halaman datang terlambat.
3. Satu-satunya sumber luar yang bisa diizinkan adalah pemutar video demo, menurut `DEMO_VIDEO_URL` (`src/lib/demo-video.ts`). Untuk YouTube yang dibuka hanya `https://www.youtube-nocookie.com`, dan pemutarnya baru dimuat sesudah sampulnya ditekan.
4. Rute tulis juga memeriksa asal permintaan (`isSameOrigin`), jadi situs lain tidak bisa menekan tombol atas nama pemilik.
5. *Webhook* dan formulir halaman depan terbuka untuk siapa saja. Isinya dibaca sepotong demi sepotong (`readBody`) dan diputus begitu melewati batasnya: 100.000 byte untuk *webhook* penyedia, 200.000 untuk Telegram, dan 1.000 untuk formulir. *Webhook* yang rahasianya salah tidak dibaca sama sekali.

## Cara uji

`pnpm test:unit header-keamanan http`. Untuk hasil *build*, jalankan `pnpm build`, `pnpm start`, lalu `pnpm smoke`. Untuk melihatnya sendiri, buka DevTools di `/demo`, pilih `<body>` di tab Elements, tekan F2, lalu tambahkan `<img src=x onerror=alert(1)>`. Kotak pesannya tidak muncul, dan konsol menyebut *Content Security Policy*.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak memakai *nonce* seperti di panduan Next?** *Nonce* harus baru di tiap jawaban, jadi halaman depan tidak bisa lagi dibuat saat *build*. Perbandingannya ada di [ADR 0009](../adr/0009-header-dan-ketahanan-demo.md).
- **Pilihan itu masih percobaan. Kalau bermasalah?** Versi Next dikunci dan uji asap memeriksanya di setiap *pull request*. Jalan mundurnya dua baris, tertulis di ADR yang sama.
- **Bagaimana kami tahu CSP-nya benar-benar bekerja?** Skrip sisipan, `onerror`, dan skrip dari situs lain dimasukkan ke HTML di tengah jalan, di lima halaman. Ketiganya diblokir, dan pemakaian biasa tidak menimbulkan satu pelanggaran pun.
