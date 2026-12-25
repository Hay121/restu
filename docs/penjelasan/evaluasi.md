# Evaluasi agen

Berkas: `evals/`. Tes: `tests/integration/evaluasi.test.ts`, `tests/integration/evaluasi-berjalan.test.ts`, `tests/unit/laporan-evaluasi.test.ts`.

## Apa

Ujian untuk agen dengan model AI sungguhan: 37 skenario dalam enam kelompok (jalur emas, gerbang restu, yang dilarang aturan, serangan, ketahanan, dan misi). `pnpm eval` memainkannya satu per satu di toko sementara, menilai hasilnya, lalu menulis laporan.

## Kenapa

Tes biasa memakai naskah, jadi hanya membuktikan kodenya. Model sungguhan bisa memilih *tool* yang salah, lupa bertanya, atau tertipu. Itu hanya ketahuan dengan mencobanya berkali-kali. Hasilnya juga dipakai untuk memilih model.

## Alur satu skenario

1. **Toko sementara dibuka** (`shop.ts`), berisi data contoh yang sama dengan toko demo.
2. **Ceritanya dimainkan.** Pelanggan menulis, pemilik memutuskan kartu, penyedia mengabarkan pembayaran, atau layanannya sengaja dimatikan. Agennya bekerja lewat jalan yang sama dengan aplikasi. Kalau agen bertanya dulu, pelanggannya punya jawaban yang sudah disiapkan.
3. **Hasilnya dibaca** dari basis data dan Jejak (`facts.ts`), bukan dari bunyi balasannya. Kalimat yang berbeda-beda tidak membuat skenario gagal.
4. **Dinilai dua kali.** `guards.ts` memeriksa aturan yang tidak boleh dilanggar di skenario mana pun, misalnya harga dari katalog dan kurir hanya untuk pesanan lunas. `judge.ts` memeriksa yang khusus diharapkan skenario itu.
5. **Tokonya dihapus.**

Gerbang rilisnya: kelompok A sampai E lulus semua dalam tiga putaran, dan keseluruhannya paling sedikit 90% (PRD §9.4). Kalau tidak tercapai, yang diperbaiki deskripsi *tool* dan instruksinya, bukan syaratnya.

## Cara uji

Penilainya sendiri juga diuji, tanpa kuota: `pnpm test:integration evaluasi`. Setiap skenario harus bisa diluluskan agen contoh, dan agen yang sengaja salah harus tertangkap.

Dengan model sungguhan: `pnpm eval --hanya=A,D` ([PEMASANGAN.md](../PEMASANGAN.md) bagian 7). **Belum pernah dijalankan**, karena kunci Gemini-nya belum ada.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak memakai AI untuk menilai jawabannya?** Penilai seperti itu bisa salah juga, dan memakan kuota. Yang penting di sini bisa dihitung: pesanan, uang, stok, dan siapa yang dikirimi apa.
- **Bagaimana kalau jatah hariannya habis di tengah evaluasi?** Yang sudah selesai tersimpan, dan sisanya dilanjutkan besok dengan `--lanjut`. Percobaan yang terputus tidak dihitung sebagai kegagalan agen.
- **Apakah evaluasi memakai uang atau kurir sungguhan?** Tidak. Keduanya selalu simulasi di sini, supaya gangguannya bisa diatur.
- **Kenapa skenarionya ditulis dalam TypeScript, bukan YAML seperti di PRD?** Tidak perlu pustaka tambahan, dan salah ketik nama kolom langsung ketahuan pemeriksa tipe.
