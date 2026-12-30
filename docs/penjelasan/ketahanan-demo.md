# Ketahanan demo

Berkas: `src/domain/demo/`, `src/app/api/demo/`, `src/agent/llm/models.ts`, `src/ui/reset-demo-button.tsx`, `src/ui/judge-code-form.tsx`. Tes: `reset-demo`, `kode-juri`, dan `batas-rute` di `tests/integration/`; `tombol-reset`, `bingkai-panggung`, `halaman-depan`, dan `rute-tulis` di `tests/unit/`.

## Apa

Yang membuat demo tetap bisa dipakai walau dicoba banyak orang dan berulang kali.

- **Kembalikan ke awal.** Satu tombol di menu Panggung Demo menghapus semua yang terjadi di toko, lalu mengisinya lagi seperti baru dibuat.
- **Kode Juri.** Kolom kecil di halaman depan. Kode yang benar membuka satu toko bersama untuk juri.
- **Cadangan jatah AI.** Seperempat jatah harian tiap model hanya bisa dipakai toko juri.
- **Mode Tur.** Tayangan ulang yang terbuka sendiri saat jatah AI habis atau AI-nya gagal ([mode-tur.md](mode-tur.md)).
- **Batas tombol pemilik.** Satu toko boleh menekan tombolnya 200 kali sejam. Yang ditahan bukan orang, melainkan skrip.

## Kenapa

Juri mencoba skenario yang sama lebih dari sekali, dan stok atau diskon dari percobaan pertama mengubah hasil percobaan berikutnya. Jatah AI gratisnya dipakai bersama semua pengunjung, jadi tanpa cadangan ia bisa habis tepat sebelum juri datang.

## Alur

**Kembalikan ke awal** (`sandbox.ts`):

1. Baris toko dihapus. Semua isinya ikut terhapus (*on delete cascade*), lalu toko diisi lagi dengan id toko yang sama. Semuanya satu transaksi: kalau gagal, isi lamanya utuh.
2. Id tokonya tetap, jadi *cookie* pengunjung masih berlaku. Id percakapan, run, dan pesanannya baru. Akun Telegram yang tertaut ikut terhapus, jadi pemilik menautkannya lagi ([telegram.md](telegram.md)).
3. Run yang masih berjalan memegang kunci di baris run yang sudah tidak ada. Setiap penulisannya memeriksa kunci itu dulu ([ADR 0003](../adr/0003-kunci-run.md)), jadi ia berhenti tanpa menyentuh toko yang baru.
4. Penghapusan dan run yang sedang menulis bisa saling menunggu (*deadlock*). Postgres membatalkan salah satunya. Kalau yang batal penghapusannya, kodenya mencoba lagi, paling banyak tiga kali.

Batasnya 10 kali per jam untuk tiap toko, dan 100 untuk toko juri. Hitungan jatah pesan tidak ikut kembali, karena jatah AI-nya memang sudah terpakai.

**Kode Juri** (`judge.ts`):

1. Setiap alamat IP boleh salah 20 kali per jam. Kode yang benar tidak dihitung.
2. Kodenya dibandingkan lewat sidiknya, supaya lama pemeriksaan tidak membocorkan huruf yang sudah cocok.
3. Toko juri dibuat saat pertama kali dibuka. Id-nya tetap, dan penyapu tidak menghapusnya. Kalau umurnya lewat sehari dan sejam terakhir sepi, ia diisi ulang saat dibuka, karena tagihan contohnya kedaluwarsa sesudah dua hari.
4. Sesinya berlaku 24 jam. Jatah pesan dan Uji Batasnya sepuluh kali toko biasa dan tidak dihitung per alamat IP, karena para juri bisa memakai satu jaringan kampus.

**Cadangan AI** (`models.ts`): hitungan jatah tiap model tetap satu untuk semua toko. Toko biasa berhenti di 75% (`LLM_JUDGE_RESERVE_PCT=25`), toko juri di 100%. Aturannya baru berlaku bila `DEMO_JUDGE_CODE` diisi.

**Batas tombol pemilik** (`limits.ts`): dihitung per toko (`OWNER_ACTIONS_PER_HOUR`), tidak pernah per alamat IP, jadi orang-orang di satu jaringan tidak saling menghalangi. Pemeriksaannya ada di `ownerRequest`, kerangka yang dipakai semua tombol pemilik. Jeda dan Ambil alih tidak pernah ditolak, karena keduanya menghentikan agen. Satu tes membaca semua rute dan gagal bila ada rute tulis baru tanpa batas laju atau rahasia.

## Cara uji

`pnpm test:integration reset-demo kode-juri batas-rute` dan `pnpm test:unit tombol-reset halaman-depan rute-tulis`. `pnpm db:reset-judge` mengembalikan toko juri dari terminal.

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau tombolnya ditekan dua kali, atau dari dua layar?** Yang kedua menunggu yang pertama selesai. Saat gilirannya tiba, baris yang mau ia hapus sudah tidak ada, jadi ia berhenti. Hasilnya satu toko yang utuh.
- **Bagaimana kalau agen sedang membalas saat tombolnya ditekan?** Tesnya menekan tombol tepat saat agen menunggu AI, saat menunggu penyedia pembayaran, dan saat sedang menulis. Sesudahnya, jumlah baris di tiap tabel sama persis dengan toko yang baru dibuat.
- **Id toko juri tertulis di kode. Apakah aman?** Ya. Toko hanya bisa dibuka lewat *cookie* yang ditandatangani server, dan *cookie* itu hanya diberikan sesudah kodenya cocok.
- **Kenapa tidak tiap juri mendapat toko sendiri?** Tanpa kode pun setiap pengunjung mendapat toko sendiri. Toko bersama berguna saat beberapa juri ingin melihat hal yang sama.
