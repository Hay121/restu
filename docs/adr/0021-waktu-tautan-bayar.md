# 0021. Waktu sampai tautan bayar terkirim

**Status:** diusulkan 28 Desember 2026. Menunggu persetujuan tim.

## Konteks

PRD punya dua target untuk pesanan biasa, dihitung sejak pesan terakhir pelanggan. F1 (§4.4) meminta P95 paling lama 20 detik. Tabel §6.10 menambahkan P50 paling lama 8 detik.

Di situs produksi, sepuluh pesanan biasa pada 25 dan 28 Desember 2026 memakan 10 sampai 22 detik. Waktunya terpakai untuk:

| Bagian | Lama |
|---|---|
| Menunggu kalau-kalau pelanggan masih menulis (F1 meminta 4 detik) | 4,2 detik |
| Empat sampai enam giliran Gemini, satu sesudah yang lain | 1 sampai 5,5 detik tiap giliran |
| Semua *tool* dan basis data | Di bawah 1 detik seluruhnya |

Untuk mencapai 8 detik, lima giliran harus selesai dalam 3,8 detik. Dengan model gratis yang kami pakai, satu giliran tercepat pun memakan sekitar 1 detik.

## Keputusan

- **Tingkat berpikirnya `minimal`,** satu tingkat di bawah pilihan awal PRD. PRD §6.6 memang meminta tingkat serendah mungkin yang masih lulus evaluasi.
- **Yang dipegang target F1: P95 paling lama 20 detik.** Untuk P50 kami mengusulkan 15 detik selama memakai tier gratis.
- **Jeda 4 detik tidak dikurangi.** Tanpa jeda itu pelanggan yang menulis tiga pesan pendek dilayani tiga kali.
- **Langkah agennya tidak digabung.** Harga, ongkir, dan total harus berasal dari hasil *tool* sebelumnya (INV-01), jadi urutannya memang perlu.

## Hasil pengukuran

Delapan pesanan yang sama di laptop dengan Gemini asli, 28 Desember 2026, bergantian antara dua tingkat:

| Tingkat | P50 | Paling lama |
|---|---|---|
| `low` | 17,5 detik | 24,6 detik |
| `minimal` | 12,4 detik | 18,5 detik |

Lima belas skenario evaluasi yang dicoba dengan `minimal` lulus semua. Evaluasi penuhnya belum dijalankan.

Di situs produksi, 29 Desember 2026, sepuluh pesanan biasa dengan `minimal`:

| Ukuran | Hasil | Target usulan |
|---|---|---|
| P50 | 12,8 detik | 15 detik, tercapai |
| P95 | 35 detik | 20 detik, **belum tercapai** |

Sembilan pesanan selesai dalam 11,9 sampai 13,8 detik. Yang satu 35 detik, karena selama setengah menit tiap jawaban Gemini memakan 6 sampai 12 detik, padahal biasanya 1 sampai 2 detik. Itu terjadi dua kali dalam setengah jam, dan bukan karena permintaannya padat. Dengan sepuluh pesanan, P95 sama dengan yang paling lama, jadi satu gangguan saja sudah melewati target.

## Akibatnya

- Selama menunggu, pelanggan melihat bahwa Restu sedang mengetik, dan pemilik melihat tiap langkahnya di Jejak dalam 1 detik.
- P95 di bawah 20 detik tidak bisa dijanjikan selama memakai tier gratis, karena Gemini kadang melambat.
- Bila Gemini macet, satu panggilan dipotong sesudah 12 detik ([lapisan LLM](../penjelasan/lapisan-llm.md)).
- Kalau jawabannya jadi kurang teliti, ubah `LLM_THINKING_LEVEL` ke `low`. Kodenya tidak perlu disentuh.
