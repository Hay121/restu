# Isolasi antartoko

Berkas: `src/db/tenant.ts`, `src/db/client.ts`, `src/db/schema.ts`, `src/db/migrations/`. Tes: `tests/integration/isolasi-tenant.test.ts`.

## Apa

Semua toko berbagi tabel yang sama, tetapi satu toko tidak bisa membaca, mengubah, atau merujuk data toko lain. Yang menjaganya basis data, bukan ingatan penulis kode.

## Kenapa

Setiap juri mendapat toko demo sendiri. Bila satu kueri lupa memakai `where tenant_id = …`, data toko lain bisa bocor. Dengan *Row Level Security* (RLS), kueri yang lupa tetap hanya melihat toko sendiri, dan kueri di luar `withTenant` mendapat nol baris.

## Alur

1. `withTenant(tenantId, fn)` membuka transaksi dan menyimpan id toko dengan `set_config('app.tenant_id', …, true)`. Argumen `true` membuat nilainya hilang saat transaksi selesai. Kalau tertinggal, kueri berikutnya yang lupa `withTenant` akan membaca data toko sebelumnya.
2. Setiap tabel milik toko punya aturan `tenant_isolation`: hanya baris dengan `tenant_id` yang sama yang terlihat dan boleh ditulis. Di tabel `tenants`, yang dibandingkan kolom `id`. Jadi `UPDATE` tanpa `WHERE` pun hanya mengenai satu toko. Satu-satunya tabel bersama, `usage_counters`, hanya berisi hitungan batas laju dan jatah AI.
3. Aplikasi masuk sebagai `restu_app`, peran biasa yang bukan pemilik tabel dan tidak bisa menembus RLS.
4. Kunci tamu selalu menyertakan `tenant_id`, sehingga pesanan toko A tidak bisa menunjuk pelanggan toko B.
5. Tabel riwayat (`audit_log`, `stock_movements`, `mandate_versions`, `agent_steps`, `shipping_quotes`) hanya bisa dibaca dan ditambah. Isinya baru hilang bila tokonya dihapus. `audit_log` juga menolak pemilik tabelnya, dan isinya berantai ([audit.md](audit.md)).

## Cara uji

- `pnpm test:integration`
- Matikan RLS satu tabel di basis data uji, lalu jalankan lagi. Tesnya harus gagal:
  `alter table products disable row level security;`

## Pertanyaan yang mungkin diajukan juri

- **Kenapa ada `nullif` di aturannya?** Pada koneksi bekas pakai, `current_setting` menghasilkan teks kosong, bukan `NULL`. Tanpa `nullif`, hasilnya galat. Dengan `nullif`, hasilnya nol baris.
- **Bagaimana kalau ada tabel baru yang lupa diberi RLS?** Tes membaca daftar tabel langsung dari basis data, jadi tabel itu ikut diperiksa dan CI gagal.
- **Kalau pelanggan meminta pesanan pelanggan lain di toko yang sama?** Itu dijaga kode, bukan RLS. `findCustomerOrder` (`src/domain/orders/find.ts`) mencocokkan kode pesanan dengan id pelanggan yang diisi server, bukan AI. Pesanan orang lain dijawab seperti pesanan yang tidak ada.
- **Bagaimana toko kedaluwarsa dicari kalau semua toko tertutup?** Lewat fungsi basis data `internal.expired_sandboxes`, yang hanya mengembalikan id. Lihat [ADR 0002](../adr/0002-pekerjaan-lintas-toko.md).
- **Kenapa semua kueri harus transaksi?** *Pooler* Supabase adalah perantara yang membagi sedikit koneksi ke banyak permintaan. Ia meminjamkan koneksi per transaksi. Di luar transaksi, id toko tidak terbawa, dan jawaban beberapa kueri yang dikirim sekaligus bisa tertukar.
- **Kenapa kumpulan koneksi diganti bila 10 detik tidak ada transaksi baru?** Vercel membekukan fungsi yang menganggur. Koneksinya bisa sudah putus saat bangun, dan permintaan berikutnya akan menggantung. Transaksi yang masih berjalan di koneksi lama ikut batal, jadi setiap transaksi harus singkat.
- **Bagaimana kalau seseorang menyamar sebagai server basis data?** Sambungannya memakai TLS. Sertifikat server harus berasal dari Supabase atau penerbit umum yang dipercaya Node.js (`src/db/connect.ts`). Server palsu ditolak sebelum kata sandi dikirim.
