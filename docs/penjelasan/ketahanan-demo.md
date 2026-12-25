# Ketahanan demo

Berkas: `src/domain/demo/`, `src/app/api/demo/reset/route.ts`, `src/ui/reset-demo-button.tsx`. Tes: `tests/integration/reset-demo.test.ts`, `tests/unit/tombol-reset.test.ts`.

## Apa

Yang membuat demo tetap bisa dipakai walau dicoba banyak orang dan berulang kali.

- **Kembalikan ke awal.** Satu tombol menghapus semua yang terjadi di toko, lalu mengisinya lagi seperti baru dibuat.

## Kenapa

Juri mencoba skenario yang sama lebih dari sekali, dan stok atau diskon dari percobaan pertama mengubah hasil percobaan berikutnya.

## Alur

**Kembalikan ke awal** (`sandbox.ts`):

1. Baris toko dihapus. Semua isinya ikut terhapus (*on delete cascade*), lalu toko diisi lagi dengan id toko yang sama. Semuanya satu transaksi: kalau gagal, isi lamanya utuh.
2. Id tokonya tetap, jadi *cookie* pengunjung masih berlaku. Id percakapan, run, dan pesanannya baru.
3. Run yang masih berjalan memegang kunci di baris run yang sudah tidak ada. Setiap penulisannya memeriksa kunci itu dulu ([ADR 0003](../adr/0003-kunci-run.md)), jadi ia berhenti tanpa menyentuh toko yang baru.
4. Penghapusan dan run yang sedang menulis bisa saling menunggu (*deadlock*). Postgres membatalkan salah satunya. Kalau yang batal penghapusannya, kodenya mencoba lagi, paling banyak tiga kali.

Batasnya 10 kali per jam untuk tiap toko. Hitungan jatah pesan tidak ikut kembali, karena jatah AI-nya memang sudah terpakai.

## Cara uji

`pnpm test:integration reset-demo` dan `pnpm test:unit tombol-reset`.

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau tombolnya ditekan dua kali, atau dari dua layar?** Yang kedua menunggu yang pertama selesai. Saat gilirannya tiba, baris yang mau ia hapus sudah tidak ada, jadi ia berhenti. Hasilnya satu toko yang utuh.
- **Bagaimana kalau agen sedang membalas saat tombolnya ditekan?** Tesnya menekan tombol tepat saat agen menunggu AI, saat menunggu penyedia pembayaran, dan saat sedang menulis. Sesudahnya, jumlah baris di tiap tabel sama persis dengan toko yang baru dibuat.
- **Kenapa tidak membuat toko baru saja?** Toko juri dipakai bersama. Kalau id-nya berganti, juri lain yang sedang membukanya kehilangan toko itu.
