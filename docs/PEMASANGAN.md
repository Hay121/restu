# Pemasangan

Panduan membuat akun dan memasang Restu ke internet, semuanya di paket gratis. Kerjakan berurutan. Akun, kata sandi, dan kunci dibuat dan diketik anggota tim sendiri, tidak lewat *chat* AI.

## 1. GitHub

Memakai akun pribadi salah satu anggota. Vercel Hobby tidak bisa menyambung ke repositori milik organisasi.

1. Di **Settings → Emails**, nyalakan **Keep my email addresses private** dan **Block command line pushes that expose my email**. Catat alamat `…@users.noreply.github.com` yang ditampilkan.
2. Buat repositori baru `restu`, **Public**, tanpa README, tanpa .gitignore, tanpa lisensi. Ketiganya sudah ada di sini.
3. Sambungkan dan kirim. Pengiriman pertama membuka halaman masuk GitHub di peramban.

   ```bash
   git remote add origin https://github.com/<akun>/restu.git
   git push -u origin main
   ```

4. Setelah CI pernah jalan sekali, buka **Settings → Rules → Rulesets → New branch ruleset** untuk cabang bawaan: wajib lewat *pull request*, dan pemeriksaan **Periksa** harus lulus. Kalau hanya satu orang yang aktif, isi jumlah persetujuan 0.
5. Di pengaturan keamanan repositori, pastikan pemindaian rahasia dan *push protection* menyala.

## 2. Supabase

Buat dua proyek: `restu-uji` untuk pengembangan dan tes, `restu-produksi` untuk situs yang dilihat juri. Dua proyek aktif adalah batas paket gratis.

Isian saat membuat proyek:

| Isian | Nilai |
|---|---|
| Database password | Acak, hanya huruf dan angka. Simpan di pengelola kata sandi |
| Region | **Southeast Asia (Singapore)**. Tidak bisa diubah setelahnya |
| Enable Data API | **Matikan**. Aplikasi menyambung langsung ke basis data |

Setelah proyek jadi, tekan **Connect** dan susun dua alamat:

| Variabel | Ambil dari | Yang diganti |
|---|---|---|
| `DIRECT_DATABASE_URL` | **Session pooler**, port 5432 | Hanya kata sandinya |
| `DATABASE_URL` | **Transaction pooler**, port 6543 | `postgres.<kode>` menjadi `restu_app.<kode>`, dengan kata sandi **baru** yang kalian tentukan |

Peran `restu_app` belum ada; `pnpm db:migrate` yang membuatnya dengan kata sandi itu.

**Proyek uji.** Tulis kedua alamat di `.env.local`, dan salin ke `TEST_DATABASE_URL` serta `TEST_DIRECT_DATABASE_URL`. Lalu:

```bash
pnpm env:check
pnpm db:migrate
pnpm test:integration
```

**Proyek produksi.** Tulis kedua alamatnya di berkas terpisah bernama `.env.produksi` (sudah diabaikan git). Jangan pernah menaruhnya di `.env.local` atau di variabel `TEST_…`.

```bash
pnpm db:migrate .env.produksi
```

Supabase menjeda proyek gratis yang sepi sekitar seminggu. Kalau itu terjadi, buka dasbornya dan pulihkan.

## 3. Vercel

1. Masuk dengan akun GitHub tadi, pilih paket **Hobby**, lalu impor repositori `restu`.
2. **Sebelum menekan Deploy**, isi variabel untuk lingkungan **Production**:

   | Variabel | Nilai |
   |---|---|
   | `APP_URL` | `https://<nama-proyek>.vercel.app` |
   | `DATABASE_URL` | Milik `restu-produksi`, peran `restu_app` |
   | `SESSION_SECRET`, `INTERNAL_CRON_SECRET`, `APPROVAL_HMAC_SECRET` | Tiga nilai acak yang berbeda. Perintah pembuatnya ada di `.env.example` |

   `DIRECT_DATABASE_URL` tidak pernah dipasang di Vercel: peran itu bisa melewati pemisah antar toko.
3. Tekan **Deploy**. Kalau ada variabel yang kurang, *build* gagal dan menyebut namanya.
4. Cocokkan `APP_URL` dengan alamat yang diberikan Vercel. Di pengaturan variabel, pastikan **Enable access to System Environment Variables** tercentang; tanpa itu versi di *footer* hanya tertulis "lokal". Setelah mengubah variabel, pasang ulang.
5. Periksa dari komputer sendiri, dengan `main` terbaru:

   ```bash
   pnpm smoke https://<nama-proyek>.vercel.app
   ```

Region Singapura, versi pnpm, dan aturan "hanya `main` yang dipasang" sudah diatur di `vercel.json`.
