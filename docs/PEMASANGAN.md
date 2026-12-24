# Pemasangan

Panduan membuat akun dan memasang Restu ke internet, semuanya di paket gratis. Bagian 1 dan 2 boleh dikerjakan bersamaan; bagian 3 menunggu keduanya selesai. Akun, kata sandi, dan kunci dibuat dan diketik anggota tim sendiri, tidak lewat *chat* AI.

## 1. GitHub

Memakai akun pribadi salah satu anggota. Vercel Hobby tidak bisa menyambung ke repositori milik organisasi.

1. Di **Settings → Emails**, nyalakan **Keep my email addresses private** dan **Block command line pushes that expose my email**. Catat alamat `…@users.noreply.github.com` yang ditampilkan.
2. **Sekali saja, sebelum pengiriman pertama:** ganti alamat surel di semua *commit*. Sampai langkah ini dijalankan, *commit* masih memuat alamat pribadi. GitHub akan menolak kirimannya, atau alamat itu menjadi publik dan tidak bisa ditarik lagi.

   ```bash
   git config user.email "<alamat noreply>"
   git filter-branch --env-filter "GIT_AUTHOR_EMAIL=<alamat noreply>; GIT_COMMITTER_EMAIL=<alamat noreply>" -- --branches
   ```

   Isi berkasnya tidak berubah, hanya kode *commit*-nya. Anggota lain cukup menjalankan baris pertama di salinannya, dengan alamat *noreply* masing-masing.
3. Buat repositori baru `restu`, **Public**, tanpa README, tanpa .gitignore, tanpa lisensi. Ketiganya sudah ada di sini.
4. Sambungkan dan kirim semua cabang. Pengiriman pertama membuka halaman masuk GitHub di peramban.

   ```bash
   git remote add origin https://github.com/<akun>/restu.git
   git push -u origin --all
   ```

5. `main` baru berisi PRD dan kerangka kosong. Gabungkan cabang `m0/…` satu per satu, berurutan dari `m0/1-kerangka-ci`: buka *pull request* ke `main`, baca, tunggu pemeriksaan **Periksa** hijau, lalu tekan **Create a merge commit**. Jangan pakai *squash* atau *rebase*: cabang-cabang ini bertumpuk, jadi cabang berikutnya akan bentrok.
6. Setelah **Periksa** pernah jalan sekali, buka **Settings → Rules → Rulesets → New branch ruleset** untuk cabang bawaan. Ubah **Enforcement status** menjadi **Active**, wajibkan *pull request*, dan wajibkan **Periksa** lulus. Kalau hanya satu orang yang aktif, isi jumlah persetujuan 0.
7. Di pengaturan keamanan repositori, pastikan pemindaian rahasia dan *push protection* menyala.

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

Peran `restu_app` belum ada; `pnpm db:migrate` yang membuatnya dengan kata sandi itu. Setelahnya semua anggota memakai kata sandi yang sama, dibagikan lewat pengelola kata sandi. Kalau berbeda, `pnpm db:migrate` berhenti dan kata sandi yang terpasang tidak diubah.

Cocokkan juga sertifikatnya, sekali saja: unduh dari **Database Settings → SSL Configuration**, buka dengan Notepad, dan bandingkan dengan isi `src/db/supabase-ca.ts`. Keduanya harus sama. Dengan sertifikat itu aplikasi mengenali server Supabase yang asli dan menolak yang palsu.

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

Untuk mengganti kata sandi `restu_app` dengan sengaja, jalankan `alter role restu_app password '…'` di **SQL Editor**, lalu segera perbarui `DATABASE_URL` di Vercel dan pasang ulang. Selama keduanya belum sama, situs tidak bisa membuka data, dan Supabase bisa [memblokir sambungan beberapa menit](https://supabase.com/docs/guides/troubleshooting/supavisor-error-circuit-breaker-open-after-password-rotation-0fdb72).

## 3. Vercel

Mulai setelah semua cabang `m0/…` masuk ke `main`, dan basis data produksi sudah dimigrasi.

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

## 4. Setiap kali ada migrasi baru

Vercel memasang `main` begitu *pull request* digabungkan, tetapi basis datanya tidak ikut berubah.

1. **Sebelum** menggabungkan, jalankan `pnpm db:migrate .env.produksi` dari cabang itu. Aman, karena migrasi hanya menambah, dan versi lama tetap berjalan.
2. Gabungkan, lalu tunggu Vercel selesai memasang.
3. Jalankan `pnpm smoke https://<nama-proyek>.vercel.app`. Migrasi yang tertinggal ketahuan di sini, tidak di `/api/health`.
