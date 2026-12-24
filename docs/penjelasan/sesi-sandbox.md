# Sesi dan toko demo

Berkas: `src/ui/start-demo-button.tsx`, `src/app/api/demo/start/route.ts`, `src/domain/demo/sandbox.ts`, `src/lib/session.ts`, `src/lib/ratelimit.ts`, `src/lib/http.ts`. Tes: `tests/unit/session.test.ts`, `tests/integration/demo-start.test.ts`, `tests/integration/ratelimit.test.ts`.

## Apa

Tombol **Coba demo** membuat satu toko lengkap khusus untuk pengunjung itu (*sandbox*) dan memberinya *cookie* sesi. Tidak ada pendaftaran atau kata sandi.

## Kenapa

Juri dan publik bisa mencoba bersamaan tanpa saling mengganggu. Toko demo berlaku 24 jam lalu dihapus otomatis, jadi tidak ada data yang menumpuk.

## Alur

0. Tombolnya berubah menjadi "Menyiapkan toko…" dan mengabaikan klik berikutnya, supaya pengunjung yang tidak sabar tidak membuat beberapa toko.
1. Permintaan dari situs lain ditolak dengan membandingkan *header* `Origin` dan `Host`.
2. Pengunjung yang tokonya masih ada dikembalikan ke toko itu.
3. Batas laju mengambil satu slot untuk alamat IP pengunjung. Alamatnya diacak dengan HMAC lebih dulu, jadi tidak pernah tersimpan.
4. Paling banyak lima toko kedaluwarsa dihapus beserta isinya. Kalau gagal, pengunjung baru tetap dilayani.
5. Toko, data demo, dan catatan audit dibuat dalam satu transaksi: semuanya jadi, atau tidak sama sekali. Kalau gagal, slotnya dikembalikan.
6. *Cookie* berisi id toko yang ditandatangani (JWT, HS256). Masa berlakunya sama dengan tokonya.

## Cara uji

- `pnpm test:unit` dan `pnpm test:integration`
- `pnpm db:seed` membuat satu toko tanpa peramban.

## Pertanyaan yang mungkin diajukan juri

- **Bisakah saya membuka toko orang lain dengan mengubah *cookie*?** Tidak. Id toko ditandatangani, dan perubahan apa pun membuat tanda tangannya tidak cocok. Tesnya mencoba mengganti id, memakai kunci lain, dan menghapus tanda tangan.
- **Kenapa batas lajunya tahan permintaan serentak?** Memeriksa dan menambah hitungan terjadi dalam satu perintah basis data (`INSERT … ON CONFLICT … WHERE count < batas`). Dari 20 permintaan serentak dengan batas 5, tepat 5 yang lolos.
- **Bagaimana kalau satu kampus berbagi satu alamat IP?** Batasnya konfigurasi, `DEMO_SANDBOX_PER_IP_PER_HOUR`, dan bisa dinaikkan pada hari penjurian tanpa mengubah kode.
- **Kenapa jendela batas lajunya jam tetap?** Lebih mudah dijelaskan dan cukup satu baris per jam. Akibatnya, pengunjung bisa membuat lima toko di akhir satu jam dan lima lagi di awal jam berikutnya.
