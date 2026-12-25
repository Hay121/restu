# 0009. Header keamanan dan ketahanan demo

**Status:** diusulkan 25 Desember 2026. Menunggu persetujuan tim.

## Konteks

PRD §6.12 meminta aplikasinya tetap bisa dipakai juri sesudah kode dibekukan, dan §6.9 meminta *header* keamanan standar, termasuk CSP. CSP adalah daftar sumber yang boleh dimuat peramban, supaya skrip yang berhasil diselipkan orang ke halaman kita tetap tidak jalan. Masalahnya, Next sendiri menyisipkan skrip ke HTML. Halaman depan juga harus tetap statis, karena halaman itu yang pertama dilihat juri dan harus tampil walau basis data mati.

## Keputusan

### 1. CSP tanpa skrip sisipan, untuk semua halaman

| Pilihan | Skrip sisipan orang lain | Halaman depan |
|---|---|---|
| *Nonce* (cara di [panduan Next](https://nextjs.org/docs/app/guides/content-security-policy)) | Diblokir | Tidak bisa statis lagi: tiap kunjungan dirakit server |
| `'unsafe-inline'` | **Jalan** | Statis |
| **`experimental.externalBrowserRuntime` dan `script-src 'self'`** | Diblokir | Statis |

Dipakai yang ketiga. Pilihan itu membuat Next menaruh datanya di elemen `<template>`, lalu dibaca oleh satu berkas skrip dari situs kita. Tidak ada lagi skrip di dalam HTML, jadi satu aturan yang sama berlaku untuk halaman statis dan dinamis, tanpa `proxy.ts`.

Ada satu skrip Next yang tidak ikut pilihan itu, yaitu pemindah ikon. Skrip itu muncul bila metadata halaman datang sesudah kerangkanya terkirim. Pada halaman percobaan dengan `generateMetadata` yang menunggu 400 ms, skripnya memang muncul, diblokir CSP, dan ikonnya tertinggal di `<body>`. [`htmlLimitedBots: /.*/`](https://nextjs.org/docs/app/api-reference/config/next-config-js/htmlLimitedBots) menutupnya: Next menunggu metadata dulu, baru mengirim halaman. Semua metadata Restu ditulis tetap di kode, jadi tidak ada yang benar-benar ditunggu.

Diukur di komputer pengembangan dengan 4G lambat tiruan (1,6 Mbps) dan prosesor yang diperlambat empat kali: isi halaman depan tampil dalam 1,64 detik, sebelumnya 1,66 detik. Unduhannya naik dari 228 KB menjadi 244 KB. Halaman depan yang sudah lengkap, dengan sampul video dan kolom Kode Juri, tampil dalam 1,72 detik dan mengunduh 251 KB. Di 4G biasa (9 Mbps) 0,66 detik.

**Risikonya.** Pilihan itu masih percobaan, dan membuat Next memakai React saluran *experimental*. Yang menahannya:

- Versi Next dikunci. React dari kedua saluran di dalamnya dibangun dari *commit* yang sama (`89d7b2b4`); yang berbeda fitur yang dinyalakan.
- Kalau berkas skripnya hilang, `next build` gagal. Next sengaja tidak kembali diam-diam ke skrip sisipan.
- `pnpm smoke` gagal bila ada skrip sisipan di salah satu halaman. Halaman baru perlu ditambahkan ke daftarnya.

**Sisa yang diketahui.** Halaman 500 statis bawaan Next berbahasa Inggris dan memuat satu elemen `<style>` yang diblokir, jadi tampilnya polos. Dokumentasi Next tidak menyebut cara menggantinya. *Layout* yang sengaja digagalkan tidak memunculkannya: yang tampil `global-error.tsx` kita.

**Kalau harus mundur:** hapus baris `experimental` di `next.config.ts` dan tambahkan `'unsafe-inline'` ke `script-src` di `src/lib/security-headers.ts`. Aplikasinya sama, tetapi skrip sisipan tidak lagi diblokir. React tetap menulis isi dari pelanggan sebagai teks, bukan HTML.

### 2. Pilihan *header* lain

- `Referrer-Policy: strict-origin-when-cross-origin`, bukan `no-referrer`. Dengan `no-referrer`, peramban mengirim `Origin: null` saat formulir dikirim, dan semua rute tulis menolaknya.
- `style-src-attr 'unsafe-inline'` membolehkan atribut `style`, misalnya lebar penggaris di Batas Kuasa. Elemen `<style>` dan berkas gaya dari luar tetap ditolak.
- HSTS tidak dipasang di kode karena [Vercel sudah memasangnya](https://vercel.com/docs/cdn-security/encryption).
- `next dev` memakai aturan yang lebih longgar. Mode itu masih menyisipkan satu skrip dan memakai `eval`.

### 3. Toko dikembalikan ke awal dengan id yang sama

Baris tokonya dihapus dan diisi lagi dalam satu transaksi. Dua cara lain ditolak:

- **Toko baru dengan id baru.** Toko juri dibuka beberapa orang sekaligus. Kalau id-nya berganti, juri lain kehilangan toko yang sedang mereka buka.
- **Menghapus isi tabelnya satu per satu.** Setiap tabel baru harus didaftarkan, dan yang terlupa meninggalkan sisa.

Run yang sedang berjalan tidak perlu dihentikan dulu. Id run-nya sudah tidak ada, jadi pemeriksaan kunci di [ADR 0003](0003-kunci-run.md) menolak semua penulisannya.

### 4. Satu toko juri dengan id tetap, dan cadangan jatah AI

- Id toko juri ditulis di kode. Tanpa itu aplikasi harus mencari di antara semua toko, sedangkan RLS memang melarangnya.
- Cadangannya persentase dari jatah harian tiap model. Hitungannya tidak dipisah: toko biasa hanya berhenti lebih awal. Kalau juri tidak memakai cadangannya, sisanya hangus hari itu.
- Pengunjung biasa yang datang sesudah jatahnya habis dialihkan ke Mode Tur ([ADR 0013](0013-mode-tur.md)). Kalau habisnya di tengah percakapan, pelanggan simulasi menerima pesan maaf, dan run-nya ditandai gagal beserta sebabnya.

### 5. Status AI diambil dari panggilan terakhir

PRD §6.10 meminta `/api/health` memanggil AI dengan panggilan kecil yang disimpan 60 detik. Tidak diikuti: monitor yang datang tiap lima menit saja sudah memakan 288 permintaan sehari, sedangkan jatah gratis model terbesar sekitar 500 menurut laporan pengguna. Sebagai gantinya, setiap panggilan agen yang berhasil atau gagal meninggalkan catatan, dan itulah yang dilaporkan beserta jamnya. Permintaan yang ditolak penjaga jatah kita sendiri tidak dicatat sebagai kegagalan, supaya juri yang jatahnya masih ada tidak dialihkan ke Mode Tur. Kalau situsnya sepi, keadaannya bisa sudah lama; halamannya mengatakan begitu.

Kode 503 tetap hanya untuk basis data mati atau RLS yang tidak berlaku. AI yang gagal dijawab 200 dengan `"status":"terbatas"`, jadi tim yang juga ingin alarm untuk itu bisa meminta monitornya mencari teks `"status":"ok"`.

### 6. Batas tombol pemilik dihitung per toko

PRD §6.9 hanya menyebut angka untuk pesan, misi, dan toko baru. Untuk tombol pemilik dipilih 200 kali sejam per toko: jauh di atas pemakaian orang, dan cukup untuk menahan skrip. Alamat IP tidak dipakai, karena satu kampus bisa berbagi satu alamat. Jeda dan Ambil alih dikecualikan. Keduanya tombol untuk menghentikan agen, dan menekannya dua kali tidak menulis apa pun.

### 7. Video demo dimuat sesudah ditekan

PRD §7.5 meminta video tertanam di halaman depan. Pemutar YouTube langsung memuat skrip dan gambarnya sendiri, walau videonya tidak ditonton. Jadi yang tampil lebih dulu hanya sampul buatan sendiri. CSP membuka tepat satu alamat menurut `DEMO_VIDEO_URL`: `https://www.youtube-nocookie.com` untuk YouTube, atau situs penyimpan berkasnya. YouTube [mewajibkan](https://developers.google.com/youtube/terms/required-minimum-functionality) *header* `Referer` dari halaman yang menyematkan, dan nilai `Referrer-Policy` di bagian 2 memenuhinya.
