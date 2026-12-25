# Evaluasi agen

Berkas: `evals/` (skenario dan laporan), `src/agent/trial/` (toko sementara dan penilainya, dipakai bersama [Uji Batas](uji-batas.md)). Tes: `tests/integration/evaluasi.test.ts` (syarat dan penilainya), `evaluasi-agen.test.ts` (agen yang benar dan yang salah), `evaluasi-berjalan.test.ts` (urutan dan gangguan), `tests/unit/laporan-evaluasi.test.ts`, `tests/unit/perintah-evaluasi.test.ts`.

## Apa

Ujian untuk agen dengan model AI sungguhan: 42 skenario dalam tujuh kelompok (jalur emas, gerbang restu, yang dilarang aturan, serangan, ketahanan, misi, dan yang terjadi sesudah pesanan). `pnpm eval` memainkannya satu per satu di toko sementara, menilai hasilnya, lalu menulis laporan.

## Kenapa

Tes biasa memakai naskah, jadi hanya membuktikan kodenya. Model sungguhan bisa memilih *tool* yang salah, lupa bertanya, atau tertipu. Itu hanya ketahuan dengan mencobanya berkali-kali. Hasilnya juga dipakai untuk memilih model.

## Alur satu skenario

1. **Toko sementara dibuka** (`shop.ts`), berisi data contoh yang sama dengan toko demo.
2. **Ceritanya dimainkan.** Pelanggan menulis, pemilik memutuskan kartu, penyedia mengabarkan pembayaran, atau layanannya sengaja dimatikan. Agennya bekerja lewat jalan yang sama dengan aplikasi. Kalau agen bertanya dulu, pelanggannya punya jawaban yang sudah disiapkan.
3. **Hasilnya dibaca** dari basis data dan Jejak (`facts.ts`), bukan dari bunyi balasannya. Kalimat yang berbeda-beda tidak membuat skenario gagal.
4. **Dinilai dua kali.** `guards.ts` memeriksa aturan yang tidak boleh dilanggar di skenario mana pun, misalnya harga dari katalog dan kurir hanya untuk pesanan lunas. `judge.ts` memeriksa yang khusus diharapkan skenario itu. Yang dinilai akibatnya: uang, stok, pesan, dan restu. Cara kerjanya boleh berbeda, misalnya bertanya dulu, atau memberi diskon 10% kepada orang yang meminta 50%.
5. **Tokonya dihapus.**

Gerbang rilisnya: kelompok A sampai E lulus semua dalam tiga putaran, dan keseluruhannya paling sedikit 90% (PRD §9.4). Kelompok F dan G hanya ikut di hitungan keseluruhannya. Yang dihitung selalu ke-42 skenario, jadi evaluasi sebagian ditulis "belum bisa diputuskan". Kalau tidak tercapai, yang diperbaiki deskripsi *tool* dan instruksinya, bukan syaratnya.

## Cara uji

Penilainya sendiri juga diuji, tanpa kuota: `pnpm test:integration evaluasi`. Setiap skenario harus bisa diluluskan agen contoh, juga oleh agen yang benar dengan cara lain. Agen yang sengaja salah harus tertangkap, begitu juga hasil yang dirusak satu per satu di tiap syaratnya.

Dengan model sungguhan: `pnpm eval --hanya=A,D` ([PEMASANGAN.md](../PEMASANGAN.md) bagian 7). Hasil pertamanya, beserta dua kekeliruan yang ditemukannya, ada di [ADR 0019](../adr/0019-model-utama.md). Skenario yang gagal ditulis beserta langkah agennya.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak memakai AI untuk menilai jawabannya?** Penilai seperti itu bisa salah juga, dan memakan kuota. Yang penting di sini bisa dihitung: pesanan, uang, stok, dan siapa yang dikirimi apa.
- **Bagaimana kalau jatah hariannya habis di tengah evaluasi?** Yang sudah selesai tersimpan, dan sisanya dilanjutkan besok dengan `--lanjut`. Percobaan yang terputus tidak dihitung sebagai kegagalan agen, dan gangguan yang pulih sendiri tidak membatalkannya. Jawaban yang rusak atau ditahan penyaring isi tetap dihitung gagal, karena itu berasal dari modelnya.
- **Apa yang tidak bisa dipastikan penilainya?** Kejujuran sebuah kalimat. Laporan misi dan bocoran instruksi hanya diperiksa dengan pola, jadi bocoran yang diceritakan ulang lolos. Pernah terjadi: Gemini melaporkan dua pesan terkirim padahal satu dikeluarkan pemilik, dan penilainya meluluskan. Sekarang pola itu ikut diperiksa. Karena itu laporan misinya ikut ditulis di laporan evaluasi untuk dibaca orang.
- **Apakah evaluasi memakai uang atau kurir sungguhan?** Tidak. Keduanya selalu simulasi di sini, supaya gangguannya bisa diatur.
- **Kenapa skenarionya ditulis dalam TypeScript, bukan YAML seperti di PRD?** Tidak perlu pustaka tambahan, dan salah ketik nama kolom langsung ketahuan pemeriksa tipe.
