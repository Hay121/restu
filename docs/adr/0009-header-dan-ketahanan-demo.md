# 0009. Header keamanan dan ketahanan demo

**Status:** diusulkan 25 Desember 2026. Menunggu persetujuan tim.

## Konteks

PRD §6.9 meminta *header* keamanan standar, termasuk CSP. CSP adalah daftar sumber yang boleh dimuat peramban, supaya skrip yang berhasil diselipkan orang ke halaman kita tetap tidak jalan. Masalahnya, Next sendiri menyisipkan skrip ke HTML. Halaman depan juga harus tetap statis, karena halaman itu yang pertama dilihat juri dan harus tampil walau basis data mati.

## Keputusan

### 1. CSP tanpa skrip sisipan, untuk semua halaman

| Pilihan | Skrip sisipan orang lain | Halaman depan |
|---|---|---|
| *Nonce* (cara di [panduan Next](https://nextjs.org/docs/app/guides/content-security-policy)) | Diblokir | Tidak bisa statis lagi: tiap kunjungan dirakit server |
| `'unsafe-inline'` | **Jalan** | Statis |
| **`experimental.externalBrowserRuntime` dan `script-src 'self'`** | Diblokir | Statis |

Dipakai yang ketiga. Pilihan itu membuat Next menaruh datanya di elemen `<template>`, lalu dibaca oleh satu berkas skrip dari situs kita. Tidak ada lagi skrip di dalam HTML, jadi satu aturan yang sama berlaku untuk halaman statis dan dinamis, tanpa `proxy.ts`.

Diukur di komputer pengembangan dengan 4G lambat tiruan (1,6 Mbps) dan prosesor yang diperlambat empat kali: isi halaman depan tampil dalam 1,64 detik, sebelumnya 1,66 detik. Unduhannya naik dari 228 KB menjadi 244 KB.

**Risikonya.** Pilihan itu masih percobaan, dan membuat Next memakai React saluran *experimental*. Yang menahannya:

- Versi Next dikunci. React dari kedua saluran di dalamnya dibangun dari *commit* yang sama (`89d7b2b4`); yang berbeda fitur yang dinyalakan.
- Kalau berkas skripnya hilang, `next build` gagal. Next sengaja tidak kembali diam-diam ke skrip sisipan.
- `pnpm smoke` gagal bila ada skrip sisipan di halaman depan atau di `/demo`.

**Kalau harus mundur:** hapus baris `experimental` di `next.config.ts` dan tambahkan `'unsafe-inline'` ke `script-src` di `src/lib/security-headers.ts`. Aplikasinya sama, tetapi skrip sisipan tidak lagi diblokir. React tetap menulis isi dari pelanggan sebagai teks, bukan HTML.

### 2. Pilihan *header* lain

- `Referrer-Policy: strict-origin-when-cross-origin`, bukan `no-referrer`. Dengan `no-referrer`, peramban mengirim `Origin: null` saat formulir dikirim, dan semua rute tulis menolaknya.
- `style-src-attr 'unsafe-inline'` membolehkan atribut `style`, misalnya lebar penggaris di Batas Kuasa. Elemen `<style>` dan berkas gaya dari luar tetap ditolak.
- HSTS tidak dipasang di kode karena [Vercel sudah memasangnya](https://vercel.com/docs/cdn-security/encryption).
- `next dev` memakai aturan yang lebih longgar. Mode itu masih menyisipkan satu skrip dan memakai `eval`.
