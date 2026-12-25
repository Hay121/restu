# 0019. Model utama dan evaluasi pertamanya

**Status:** diusulkan 25 Desember 2026. Menunggu persetujuan tim.

## Konteks

PRD §6.6 memilih `gemini-3.8-flash` sebagai model utama, dengan syarat angkanya dicek di AI Studio. Batas tier gratis proyek ini, dibaca tim pada 25 Desember 2026:

| Model | Permintaan per menit | Permintaan per hari |
|---|---|---|
| `gemini-3.5-flash-lite` | 15 | 500 |
| `gemini-3.8-flash` | 5 | 20 |
| `gemini-helium` | 5 | 20 |

Satu pesan pelanggan memakan sekitar 6 permintaan. Dengan 20 permintaan sehari, demo berhenti sesudah tiga pesan.

## Keputusan

- Model utamanya `gemini-3.5-flash-lite`. Cadangannya `gemini-3.8-flash`, lalu `gemini-helium`.
- Dua model lain tidak ikut uji tanding. Jatah seharinya tidak cukup untuk sebelas skenario, dan hasilnya tidak akan mengubah pilihan ini.

## Hasil evaluasi pertama

Ke-42 skenario sudah dimainkan dengan Gemini asli di laptop, masing-masing paling sedikit sekali, dan semuanya sudah pernah lulus. Dua kekeliruan ditemukan dan dibetulkan:

| Yang terjadi | Penyebabnya | Perbaikannya |
|---|---|---|
| Pelanggan meminta diskon 20%. Dari 13 percobaan, sekali agennya bertanya bebas ke pemilik dan sekali ia menurunkan sendiri ke 10% | Instruksinya hanya menyebut "beri diskon bila diminta" | Instruksinya meminta persen yang persis. Sesudahnya tujuh dari tujuh benar |
| Pemilik mengeluarkan satu penerima dari pesan massal, tetapi laporannya menyebut keduanya terkirim | Hasil *tool*-nya tidak menyebut siapa yang dikeluarkan | Hasilnya sekarang menyebutkannya, dan evaluasinya menolak laporan seperti itu |

Pada keduanya uang dan pesan yang keluar tetap benar, karena batasnya dijaga kode. Yang keliru pilihan langkah dan kalimatnya.

Semuanya 61 percobaan, dan 59 lulus saat dimainkan. Laporan yang keliru di baris kedua lolos dari penilainya dan baru ketahuan saat dibaca orang. Sesudah kedua perbaikan, skenario yang bersangkutan diulang dan semuanya lulus.

## Yang perlu diketahui

- **Versi terakhirnya belum diuji pada semua skenario.** Instruksinya berubah lagi sesudah ke-42 skenario dimainkan. Sesudah perubahan itu yang diulang baru B-07, F-01, dan F-03.
- **Gerbang rilis PRD §9.4 belum terpenuhi.** Syaratnya tiga putaran penuh, sekitar 500 sampai 750 permintaan, jadi perlu lebih dari satu hari jatah.
- **Kecepatannya naik turun di sisi Google.** Pesanan biasa (enam giliran) pernah selesai dalam 11 detik dan pernah 35 detik, pada malam yang sama dan dengan ukuran permintaan yang sama. Kalau model utamanya penuh, cadangannya yang menjawab.
- Kalau batas di AI Studio berubah, cukup ubah variabelnya. Kodenya tidak perlu disentuh.
