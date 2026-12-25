# Sesi dan toko demo

Berkas: `src/ui/start-demo-button.tsx`, `src/app/api/demo/start/route.ts`, `src/domain/demo/sandbox.ts`, `src/lib/session.ts`, `src/lib/ratelimit.ts`, `src/lib/http.ts`. Tes: `tests/unit/session.test.ts`, `tests/integration/demo-start.test.ts`, `tests/integration/ratelimit.test.ts`.

## Apa

Tombol **Coba demo** membuat satu toko lengkap khusus untuk pengunjung itu (*sandbox*) dan memberinya *cookie* sesi. Tidak ada pendaftaran atau kata sandi.

## Kenapa

Juri dan publik bisa mencoba bersamaan tanpa saling mengganggu. Juri juga punya satu toko bersama ([ketahanan-demo.md](ketahanan-demo.md)). Toko demo berlaku 24 jam. Sesudah itu tokonya tidak bisa dibuka lagi, dan datanya dihapus penyapu berkala, atau saat ada pengunjung lain membuat toko baru. Penyapu juga menghapus hitungan batas laju yang berumur lebih dari 48 jam.

## Alur

0. Tombolnya berubah menjadi "Menyiapkan toko…" dan mengabaikan klik berikutnya selama 15 detik, supaya pengunjung yang tidak sabar tidak membuat beberapa toko.
1. Permintaan dari situs lain ditolak dengan membandingkan *header* `Origin` dan `Host`.
2. Pengunjung yang tokonya masih ada dikembalikan ke toko itu.
3. Batas laju mengambil satu slot untuk alamat IP pengunjung. Alamatnya diacak dengan HMAC lebih dulu, jadi tidak pernah tersimpan.
4. Paling banyak lima toko kedaluwarsa dihapus beserta isinya. Kalau gagal, pengunjung baru tetap dilayani.
5. Toko, data demo, dan catatan audit dibuat dalam satu transaksi: semuanya jadi, atau tidak sama sekali. Kalau gagal, slotnya dikembalikan.
6. *Cookie* berisi id toko yang ditandatangani dengan `SESSION_SECRET` (JWT, HS256). Isinya bisa dibaca, tetapi tidak bisa diubah tanpa rahasia itu. Masa berlakunya sama dengan tokonya.

## Cara uji

- `pnpm test:unit` dan `pnpm test:integration`
- `pnpm db:seed` membuat satu toko tanpa peramban.

## Pertanyaan yang mungkin diajukan juri

- **Bisakah saya membuka toko orang lain dengan mengubah *cookie*?** Tidak. Id toko ditandatangani, dan perubahan apa pun membuat tanda tangannya tidak cocok. Pengunjungnya lalu dianggap belum punya toko, dan yang tampil tombol **Coba demo**. Tesnya mencoba mengganti id, memakai kunci lain, dan menghapus tanda tangan.
- **Kenapa batas lajunya tahan permintaan serentak?** Memeriksa dan menambah hitungan terjadi dalam satu perintah basis data (`INSERT … ON CONFLICT … WHERE count < batas`). Dari 20 permintaan serentak dengan batas 5, tepat 5 yang lolos.
- **Bagaimana kalau satu kampus berbagi satu alamat IP?** Ada dua batas untuk tiap alamat IP. Bawaannya 5 toko baru per jam (`DEMO_SANDBOX_PER_IP_PER_HOUR`) dan 40 pesan per hari (`SIM_MESSAGES_PER_IP_PER_DAY`). Jatah pesan kembali penuh pukul 07.00 WIB. Toko juri tidak kena keduanya. Untuk pengunjung lain, naikkan keduanya kalau semua orang memakai satu jaringan pada hari penjurian. Kodenya tidak berubah.
- **Bagaimana kalau seseorang terus membuat toko baru?** Dari satu jaringan ia tetap berhenti di 40 pesan sehari, walau tokonya berganti-ganti. Kalau jaringannya diganti, batas itu tidak menahannya ([panggung-demo.md](panggung-demo.md)).
- **Kenapa jendela batas lajunya jam tetap?** Lebih mudah dijelaskan dan cukup satu baris per jam. Akibatnya, pengunjung bisa membuat lima toko di akhir satu jam dan lima lagi di awal jam berikutnya.
