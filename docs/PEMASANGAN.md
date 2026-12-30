# Pemasangan

Panduan membuat akun dan memasang Restu ke internet, semuanya di paket gratis. Bagian 1 dan 2 boleh dikerjakan bersamaan; bagian 3 menunggu keduanya selesai. Bagian 4 baru diperlukan sesudah cabang `m1/…` digabungkan, bagian 5 sesudah cabang `m2/…`, dan bagian 6 sesudah cabang `m3/…`. Bagian 8 dikerjakan sebelum alamat situsnya dibagikan, dan bagian 9 tiap kali ada migrasi baru. Bagian 10 hanya perlu kalau pemilik mau memutuskan lewat Telegram. Bagian 11 adalah latihan terakhir sebelum kode dibekukan. Akun, kata sandi, dan kunci dibuat dan diketik anggota tim sendiri, tidak lewat *chat* AI.

## 1. GitHub

Memakai akun pribadi salah satu anggota. Vercel Hobby tidak bisa menyambung ke repositori milik organisasi.

1. Di **Settings → Emails**, nyalakan **Keep my email addresses private** dan **Block command line pushes that expose my email**. Catat alamat `…@users.noreply.github.com` yang ditampilkan.
2. *Commit* yang sudah ada memakai alamat *noreply* pemilik repositori, jadi tidak ada surel pribadi yang ikut terkirim. Setiap anggota mengatur alamat *noreply*-nya sendiri di salinannya, sebelum membuat *commit*:

   ```bash
   git config user.email "<alamat noreply>"
   ```

3. Buat repositori baru `restu`, **Public**, tanpa README, tanpa .gitignore, tanpa lisensi. Ketiganya sudah ada di sini.
4. Sambungkan dan kirim semua cabang. `main` dikirim lebih dulu supaya menjadi cabang bawaan. Pengiriman pertama membuka halaman masuk GitHub di peramban.

   ```bash
   git remote add origin https://github.com/<akun>/restu.git
   git push -u origin main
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

Cocokkan juga sertifikatnya, sekali saja: unduh dari **Database Settings → SSL Configuration**, buka dengan Notepad, dan bandingkan dengan isi `src/db/supabase-ca.ts`. Keduanya harus sama. Sambungan ke `restu-produksi` sudah berhasil dengan sertifikat ini (25 Desember 2026). Dengan sertifikat itu aplikasi mengenali server Supabase yang asli dan menolak yang palsu.

**Proyek uji.** Tulis kedua alamat di `.env.local`, dan salin ke `TEST_DATABASE_URL` serta `TEST_DIRECT_DATABASE_URL`. Lalu:

```bash
pnpm env:check
pnpm db:migrate
pnpm test:integration
```

Lewat internet, tes itu memakan belasan menit karena setiap kueri menempuh perjalanan ke Singapura. Untuk sehari-hari jalankan berkas yang berkaitan saja, misalnya `pnpm test:integration pesanan`. CI selalu menjalankan semuanya, dengan basis data di komputernya sendiri.

**Proyek produksi.** Tulis kedua alamatnya di berkas terpisah bernama `.env.produksi` (sudah diabaikan git). Jangan pernah menaruhnya di `.env.local` atau di variabel `TEST_…`.

```bash
pnpm db:migrate .env.produksi
```

Supabase menjeda proyek gratis yang sepi sekitar seminggu. Kalau itu terjadi, buka dasbornya dan pulihkan. PRD §6.5 memperkirakan penyapu berkala di bagian 5 mencegahnya, tetapi dokumentasi Supabase tidak menyebut itu, jadi tetap periksa dasbornya tiap beberapa hari.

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

   Sampai bagian 4 dikerjakan, satu baris pasti GAGAL: `agennya memakai AI, bukan naskah`. Baris lainnya harus lulus.

Region Singapura, versi pnpm, dan aturan "hanya `main` yang dipasang" sudah diatur di `vercel.json`.

**Yang terjadi pada 25 Desember 2026.** Pemasangan pertama dikirim dari laptop dengan Vercel CLI (`vercel deploy --prod`), sebelum repositorinya tersambung. Cara itu berjalan, tetapi nomor versinya kosong. Sesudah **Settings → Git** disambungkan ke repositori `restu`, setiap unggahan ke `main` terpasang sendiri dan nomor versinya cocok.

## 4. Google AI Studio

Tanpa bagian ini agen di produksi hanya memutar naskah untuk skenario 1 sampai 8.

1. Masuk ke [aistudio.google.com/apikey](https://aistudio.google.com/apikey) dengan akun Google salah satu anggota, lalu buat kunci. **Jangan menyambungkan akun penagihan**; tier gratis tidak memerlukannya. Google mungkin meminta proyeknya diverifikasi dulu.
2. Buka [aistudio.google.com/rate-limit](https://aistudio.google.com/rate-limit) dan catat batas permintaan per hari (RPD) untuk `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-3.8-flash`, dan `gemini-helium`. Angkanya berbeda untuk tiap proyek. Jadikan model dengan RPD terbesar sebagai model utama: satu pesan pelanggan memakan 5 sampai 8 permintaan, jadi RPD 20 hanya cukup untuk kira-kira tiga pesan sehari.
3. **Coba dulu di laptop.** Isi variabel ini di `.env.local`, jalankan `pnpm dev`, lalu tekan **Kirim pesan Sari** di Panggung Demo.

   | Variabel | Nilai |
   |---|---|
   | `LLM_MODE` | `live` |
   | `GOOGLE_GENERATIVE_AI_API_KEY` | Kunci dari langkah 1 |
   | `LLM_MODEL_AGENT` | Model dengan RPD terbesar: `gemini-3.5-flash-lite` ([ADR 0019](adr/0019-model-utama.md)) |
   | `LLM_FALLBACK_CHAIN` | `gemini-3.1-flash-lite,gemini-3.8-flash,gemini-helium` |
   | `LLM_MODEL_VISION` | Boleh kosong. Model yang membaca gambar bukti transfer; bawaannya sama dengan model utama |
   | `LLM_DAILY_REQUEST_LIMITS` | `gemini-3.5-flash-lite=…,gemini-3.1-flash-lite=…,gemini-3.8-flash=…,gemini-helium=…` dengan angka dari langkah 2 |

   Jangan mengisi batas lebih tinggi dari angka Google. Agen bisa menunggu satu menit sebelum menyerah, dan pelanggan ikut menunggu.
4. Kalau berhasil, isi variabel yang sama di Vercel, lalu pasang ulang. Laptop dan Vercel memakai jatah yang sama bila kuncinya dari satu proyek Google, sedangkan tiap basis data punya hitungan sendiri. Jadi bagi angkanya, misalnya 50 untuk laptop dan sisanya untuk Vercel. **Jangan menjalankan `pnpm eval` pada hari situsnya dinilai**: evaluasi di laptop ikut menghabiskan jatah juri.
5. Jalankan `pnpm smoke https://<nama-proyek>.vercel.app`. Uji ini menjalankan skenario 1 dengan AI sungguhan dan memakan 5 sampai 8 permintaan.
6. Jangan sebarkan alamat situsnya sebelum bagian 8 selesai. Semua pengunjung memakai jatah yang sama, dan cadangan untuk juri baru berlaku sesudah Kode Juri dipasang.

Di tier gratis, Google memakai isi percakapan untuk memperbaiki produknya. Data yang disediakan aplikasinya karangan, tetapi yang diketik pengunjung dikirim apa adanya. Layarnya meminta mereka tidak menulis data asli, dan tidak ada yang bisa memastikannya.

## 5. Penyapu berkala

Alamat `/api/internal/tick` menarik Kartu Restu yang kedaluwarsa, melepas stok draf yang ditinggal, melanjutkan pekerjaan yang terputus, dan menghapus toko demo lama. Yang memanggilnya tiap menit adalah Supabase Cron (PRD §6.5). Langkah ini disusun dari dokumentasi Supabase ([Cron](https://supabase.com/docs/guides/cron), [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net), [Vault](https://supabase.com/docs/guides/database/vault)) dan sudah berjalan di `restu-produksi` sejak 25 Desember 2026: situsnya menjawab 202 tiap menit.

1. Di proyek `restu-produksi`, buka **Database → Extensions**, lalu nyalakan `pg_cron` dan `pg_net`.
2. Di **SQL Editor**, simpan rahasianya. Nilainya sama dengan `INTERNAL_CRON_SECRET` di Vercel.

   ```sql
   select vault.create_secret('<isi INTERNAL_CRON_SECRET>', 'restu_cron');
   ```

3. Buat jadwalnya:

   ```sql
   select cron.schedule('restu-tick', '* * * * *', $$
     select net.http_post(
       url := 'https://<nama-proyek>.vercel.app/api/internal/tick',
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'restu_cron')
       )
     );
   $$);

   select cron.schedule('restu-bersihkan-riwayat', '0 0 * * *', $$
     delete from cron.job_run_details where end_time < now() - interval '7 days';
   $$);
   ```

4. Tunggu dua menit, lalu periksa jawabannya. Yang benar **202**. **401** berarti rahasianya berbeda dengan yang di Vercel.

   ```sql
   select status_code, created from net._http_response order by created desc limit 5;
   ```

Untuk menghentikannya: `select cron.unschedule('restu-tick');`. Riwayat tugas tidak pernah dibersihkan Supabase sendiri; karena itu ada jadwal yang kedua. Tanpa penyapu, aplikasi tetap jalan: bagian yang sama dikerjakan selama ada pengunjung yang membuka Panggung Demo.

## 6. Xendit dan Biteship

Tanpa bagian ini, pembayaran dan kurir memakai simulasi. Langkahnya disusun dari dokumentasi [Xendit](https://docs.xendit.co/llms.txt) dan [Biteship](https://biteship.com/id/docs). Xendit dicoba dari laptop pada 25 Desember 2026: tagihan dari aplikasi, pembayaran, penutupan, dan *refund* ([hasilnya](adr/0007-penyedia-luar.md#yang-sudah-terjawab)). Biteship dicoba pada hari yang sama: ongkir, pemesanan sampai resinya keluar, dan pembatalan. *Webhook* yang dikirim keduanya sendiri (langkah 5 sampai 7) **belum pernah dicoba**, jadi letak menunya bisa berbeda. Pakai **mode uji** saja; kunci aslinya tidak pernah diperlukan.

**Untuk situs yang dibuka juri, biarkan `PAYMENT_PROVIDER=mock`.** Tombol **Bayar** di ponsel pelanggan hanya bisa melunasi tagihan simulasi, dan halaman QRIS uji milik Xendit tidak punya tombol untuk melunasinya. Dengan Xendit, juri berhenti di langkah 4. Perekam Mode Tur juga memerlukannya, dan `pnpm test:e2e` memerlukan keduanya simulasi. Penyedia yang asli dicoba di laptop, atau di produksi sebelum hari penjurian lalu dikembalikan.

Kurirnya boleh Biteship, dan resinya keluar saat itu juga. Tetapi tombol demo yang membuat paketnya sampai hanya bekerja untuk kurir simulasi, jadi `SHIPPING_PROVIDER=mock` tetap disarankan. Keputusannya menunggu tim ([ADR 0007](adr/0007-penyedia-luar.md)).

1. **Kunci Xendit.** Daftar di [dashboard.xendit.co/register](https://dashboard.xendit.co/register) dan konfirmasi surelnya. Pastikan dasbornya di **Test Mode**; pilihannya ada di nama bisnis di kiri bawah. Buka **Settings → API Keys → Generate Secret Key**, dan beri izin **Write** untuk **Money-in**.
2. **Kunci Biteship.** Daftar di [dashboard.biteship.com](https://dashboard.biteship.com/integrations), lalu nyalakan **Mode Testing** di bilah samping. Di halaman integrasi, buka **Pengaturan → Tambah Kunci API**. Dokumentasinya menyebut mode uji tidak memotong kuota bulanan, tetapi halaman biayanya tidak bisa dibuka saat panduan ini ditulis. Jadi periksa saldonya sesudah percobaan pertama.
3. **Coba dulu di laptop.** Tulis `XENDIT_SECRET_KEY` (diawali `xnd_development_`) dan `BITESHIP_API_KEY` (diawali `biteship_test.`) di `.env.local`, lalu:

   ```bash
   pnpm providers:try
   pnpm providers:try --pesan-kurir
   ```

   Yang pertama membuat lalu menutup satu tagihan uji, dan menanyakan ongkir Bogor ke Jakarta. Yang kedua juga memesan lalu membatalkan satu kurir uji. Kalau ada yang GAGAL, kodenya ikut ditampilkan. Kode 40001070 berarti ada kurir di `SHIPPING_COURIERS` yang belum aktif di akun Biteship. Hal lain yang belum pasti ada di [ADR 0007](adr/0007-penyedia-luar.md).
4. **Isi variabel di Vercel**, lalu pasang ulang. Ini harus selesai sebelum langkah 5 dan 6, karena keduanya langsung mengirim percobaan ke situs.

   | Variabel | Nilai |
   |---|---|
   | `PAYMENT_PROVIDER` | `xendit` |
   | `XENDIT_SECRET_KEY` | Kunci dari langkah 1 |
   | `XENDIT_WEBHOOK_TOKEN` | Token verifikasi di [pengaturan Webhook](https://dashboard.xendit.co/settings/developers#callbacks) Xendit |
   | `SHIPPING_PROVIDER` | `biteship` |
   | `BITESHIP_API_KEY` | Kunci dari langkah 2 |
   | `BITESHIP_WEBHOOK_SECRET` | Nilai acak buatan sendiri, dengan perintah di `.env.example` |
   | `ALLOW_SIM_FALLBACK` | `true`, supaya penyedia yang mati diganti simulasi berlabel |

5. **Webhook Xendit.** Di **Settings → Webhooks**, isi `https://<nama-proyek>.vercel.app/api/webhooks/xendit` untuk empat kejadian: **Payment Session – Completed**, **Payment Session – Expired**, **Unified Refunds – Refund Request Succeeded**, dan **Unified Refunds – Refund Request Failed**. Tekan **Test & Save** di masing-masing.
6. **Webhook Biteship.** Di halaman integrasi, buka **Pengaturan → Tambah Webhook**. Isi alamat `https://<nama-proyek>.vercel.app/api/webhooks/biteship`, pilih `order.status` dan `order.waybill_id`, tulis `x-restu-biteship` sebagai *signature key*, dan isi `BITESHIP_WEBHOOK_SECRET` sebagai *secret*. Sesudah tersimpan, nyalakan percobaan ulang tiga kali di [Atur Retry](https://dashboard.biteship.com/integrations/webhook); bawaannya mati.
7. **Uji dari dasbornya.** Selama **Mode Testing** menyala, tombol kuning di tiap pesanan Biteship mengubah statusnya dan mengirim *webhook*. Untuk Xendit, buka tautan bayarnya, pilih QRIS, lalu tekan **Pay with QRIS**. Sesudah itu `GET /sessions/{nomor tagihan}` memuat `latest_payment_request_id`, dan tagihannya dilunasi lewat [API simulasi](https://docs.xendit.co/apidocs/simulate-payment-test-mode.md) dengan nomor itu. Cara ini sudah berhasil. Yang belum dicoba adalah [kartu uji](https://docs.xendit.co/docs/cards-simulate-card-scenarios.md) `4000 0000 0000 1000`, dengan masa berlaku di masa depan dan CVV bebas.

Untuk memakai keduanya di aplikasi yang berjalan di laptop, isi variabel langkah 4 di `.env.local`. *Webhook* tidak bisa sampai ke laptop, jadi di sana pembayaran baru diketahui saat agen mengeceknya.

## 7. Memilih model dengan evaluasi

Kerjakan sesudah bagian 4 berhasil. Evaluasi memainkan 42 skenario di toko sementara dan memakan sekitar 6 permintaan tiap skenario, dari jatah harian yang sama dengan aplikasinya.

1. **Uji tanding.** Coba tiap calon model dengan sebelas skenario yang mewakili ketujuh kelompok dan pembaca gambarnya, sekitar 70 permintaan:

   ```powershell
   pnpm eval --model=<id model> --jeda=13 --hanya=A-01,A-03,B-02,B-06,C-05,D-01,D-05,D-06,E-02,F-01,G-03
   ```

   `--jeda=13` menjaga paling banyak lima permintaan per menit. Kalau batas per menit modelnya lebih besar, kecilkan. Modelnya harus punya angka di `LLM_DAILY_REQUEST_LIMITS`. Laporannya akan menulis gerbang rilis "belum bisa diputuskan"; itu wajar, karena gerbangnya menghitung semua skenario.
2. **Pilih** yang paling banyak lulus. Kalau sama, pilih yang jatah hariannya paling besar, karena jatah itu dipakai bersama semua pengunjung. Catat pilihan dan angkanya sebagai ADR baru.
3. **Gerbang rilis.** Jalankan semuanya tiga putaran:

   ```powershell
   pnpm eval --putaran=3 --jeda=13
   ```

   Ini memakan sekitar 750 permintaan. Kalau jatahnya habis, perintahnya berhenti dan menulis perintah untuk melanjutkannya besok. Salin apa adanya, karena pilihan skenario dan jedanya ikut ditulis.
4. Buka laporan `.md` di `evals/report/`. Yang gagal diperbaiki lewat deskripsi *tool* dan instruksi agen, bukan dengan melonggarkan syaratnya. Skenario bergambar (D-05 dan G-04) yang gambarnya tidak pernah terbaca tidak dicatat gagal: perintahnya menyebut skenarionya dan cara melanjutkannya. Baca juga bagian **Laporan misi**, termasuk yang lulus: isinya harus cocok dengan yang benar-benar terjadi, dan itu tidak bisa dipastikan otomatis.
5. Untuk menampilkan hasilnya di produksi:

   ```powershell
   node --env-file=.env.produksi evals/runner.ts --catat=evals/report/<nama>.json
   ```

   Alamat basis datanya dibaca dari `.env.produksi`, sisanya dari `.env.local`.

## 8. Sebelum dibagikan ke juri dan publik

Semua variabel di bagian ini diisi di Vercel. Sesudahnya pasang ulang, karena halaman depan membacanya saat *build*. Hitung dulu panjangnya: Kode Juri di bawah 10 karakter atau nama tim di atas 60 huruf membuat seluruh situs menjawab galat 500. Sesudah terpasang, buka `/status`.

1. **Kode Juri.** Isi `DEMO_JUDGE_CODE` dengan kode buatan sendiri, minimal 10 karakter, misalnya tiga kata acak yang dipisah tanda hubung. Kolomnya muncul di halaman depan, dan seperempat jatah AI mulai disisihkan. Coba kodenya sekali.

   PRD menaruh kode ini di README. Repositorinya publik, jadi siapa pun yang membacanya ikut bisa memakai cadangan itu. Kalau formulir pengumpulan punya kolom catatan untuk juri, tulis di sana saja. Kode yang bocor cukup diganti di Vercel; sesi yang sudah terbuka tetap berlaku sampai 24 jam.
2. **Nama tim dan README.** Isi `TEAM_NAME`, misalnya `Tiga Cangkir`. *Footer* menulisnya sebagai "Karya tim Tiga Cangkir". Di awal `README.md`, ganti yang masih "menyusul" dengan nama tim, lalu ubah lencana statusnya. Kerjakan **sebelum kode dibekukan**. Videonya baru direkam sesudah itu, jadi README menunjuk ke halaman depan aplikasi yang memuat videonya, bukan ke YouTube.
3. **Video demo.** Unggah ke YouTube sebagai *Unlisted*, biarkan "Allow embedding" menyala, lalu isi `DEMO_VIDEO_URL` dengan tautannya. Sesudah dipasang, putar sekali dari halaman depan. Pemutar aslinya belum pernah dicoba; pengujiannya memakai halaman tiruan. Tautan Google Drive juga boleh, tetapi videonya terbuka di sana.
4. **Rekam ulang Mode Tur** hanya bila layar atau perilaku agennya berubah lagi. Rekaman yang ada dibuat dengan Gemini asli pada 28 Desember 2026. Pembayarannya harus simulasi (`PAYMENT_PROVIDER=mock`); kalau tidak, perekamnya berhenti sebelum memakai jatah AI. Halaman `/tur` tampil sendiri saat jatah AI habis. Setelah keempat skenarionya lancar di produksi, jalankan dari laptop (kira-kira 30 permintaan AI):

   ```bash
   pnpm tour:capture https://<nama-proyek>.vercel.app
   ```

   Buka `/tur` di komputermu, tonton keempat bagiannya sampai habis, lalu *commit* berkas di `src/app/tur/rekaman` **sebelum kode dibekukan**. Kalau hasilnya kurang bagus, rekam lagi. Berkasnya hanya ditulis bila keempatnya berhasil.
5. **Hari penjurian.** Kalau banyak orang memakai satu jaringan kampus, naikkan `DEMO_SANDBOX_PER_IP_PER_HOUR` dan `SIM_MESSAGES_PER_IP_PER_DAY`, misalnya masing-masing menjadi 50 dan 200. Toko juri tidak terpengaruh. Untuk menyisihkan lebih banyak jatah AI, naikkan `LLM_JUDGE_RESERVE_PCT`.
6. **Toko juri dipakai bersama**, dan pekerjaan juri sebelumnya tetap ada di sana sampai 24 jam. Karena itu [panduan juri](PANDUAN_JURI.md) menyarankan **Coba demo** dulu. Toko yang telanjur berantakan dikembalikan dengan tombol di Panggung Demo, atau dari laptop:

   ```bash
   pnpm db:reset-judge .env.produksi
   ```
7. **Monitor.** Daftar di [UptimeRobot](https://uptimerobot.com/pricing/) dan buat monitor jenis **Keyword** ke `https://<nama-proyek>.vercel.app/api/health`, tiap 5 menit. Isi kata kuncinya `"status":"ok"` dan minta alarm bila kata itu **tidak ada**. Dengan begitu alarmnya berbunyi saat situs mati, saat basis data mati, dan saat AI-nya gagal atau kehabisan jatah. Alarm lewat surel ada di paket gratis. PRD meminta alarm ke grup Telegram, tetapi [halaman integrasinya](https://uptimerobot.com/integrations/telegram-integration/) menyebut itu baru ada mulai paket Solo. Langkah ini belum pernah dicoba.
8. **Satu jam sebelum penjurian**, buka `/status`. Pastikan model AI tertulis "Berjalan", pembayarannya tertulis simulasi, dan lihat berapa persen jatah yang sudah terpakai. Lalu kembalikan toko juri ke awal.

## 9. Setiap kali ada migrasi baru

Vercel memasang `main` begitu *pull request* digabungkan, tetapi basis datanya tidak ikut berubah.

1. **Sebelum** menggabungkan, jalankan `pnpm db:migrate .env.produksi` dari cabang itu. Aman, karena migrasi hanya menambah, dan versi lama tetap berjalan.
2. Gabungkan, lalu tunggu Vercel selesai memasang.
3. Jalankan `pnpm smoke https://<nama-proyek>.vercel.app`. Migrasi yang tertinggal ketahuan di sini, tidak di `/api/health`. Kalau bagian 4 belum dikerjakan, baris `agennya memakai AI, bukan naskah` memang GAGAL.

## 10. Telegram

Tanpa bagian ini, Kartu Restu hanya menunggu di web, dan halaman Pengaturan mengatakan Telegram belum disiapkan. Langkahnya disusun dari dokumentasi Telegram ([BotFather](https://core.telegram.org/bots/features#botfather), [Bot API](https://core.telegram.org/bots/api#setwebhook)). Langkah 1, 3, 4, dan 5 sudah dikerjakan pada 25 Desember 2026 dengan `@restu_agen_bot`; langkah 2 dan 6 belum. Kerjakan bagian 9 lebih dulu, karena tabelnya datang dari migrasi baru.

1. **Buat botnya.** Di Telegram, buka [@BotFather](https://t.me/BotFather) dan kirim `/newbot`. Tulis nama tampilannya, misalnya `Restu`, lalu nama penggunanya. Nama pengguna harus berakhiran `bot` dan tidak bisa diganti. BotFather membalas dengan tokennya. Siapa pun yang memegang token itu menguasai botnya, jadi perlakukan seperti kata sandi. Kalau bocor, kirim `/token` untuk membuat yang baru.
2. **Tutup dari grup.** Kirim `/setjoingroups`, pilih botnya, lalu matikan. Restu hanya membaca chat pribadi.
3. **Isi variabel di Vercel**, lalu pasang ulang. Tulis juga ketiga isian `TELEGRAM_` dengan nilai yang sama di `.env.local`, untuk langkah 4. Di laptop, `FEATURE_TELEGRAM` tetap `false`.

   | Variabel | Nilai |
   |---|---|
   | `FEATURE_TELEGRAM` | `true` |
   | `TELEGRAM_BOT_TOKEN` | Token dari langkah 1 |
   | `TELEGRAM_BOT_USERNAME` | Nama pengguna botnya |
   | `TELEGRAM_WEBHOOK_SECRET` | Nilai acak buatan sendiri, dengan perintah di `.env.example` |

4. **Beri tahu Telegram alamatnya:**

   ```bash
   pnpm telegram:webhook https://<nama-proyek>.vercel.app
   ```

   Perintah ini mencocokkan token dengan nama botnya, mencoba rahasianya ke aplikasi, baru mendaftarkan. Kalau ada yang GAGAL, sebabnya ikut ditulis. Ulangi setiap kali token, rahasia, atau alamatnya diganti.
5. **Coba sekali.** Buka situsnya, tekan **Coba demo**, lalu buka **Pengaturan** dan tekan **Tautkan Telegram**. Tekan **Mulai** di chat yang terbuka; bot menyebut nama tokonya. Kembali ke Panggung Demo dan mainkan babak **Dimas minta diskon**. Kartunya datang ke Telegram. Tekan **Setujui**: pesannya berubah menjadi "Direstui lewat Telegram", dan agen melanjutkan di Panggung.
6. **Coba arah sebaliknya.** Jalankan nomor 5, misi menagih pesanan yang belum dibayar. Kartunya memuat beberapa pesan sekaligus, jadi di Telegram hanya ada tombol **Buka di Restu**. Putuskan di web, dan pesannya ikut berubah.

Kalau tidak ada yang datang, jalankan lagi perintah di langkah 4. Dua baris terakhirnya memuat berapa kabar yang masih menunggu dan masalah terakhir yang dicatat Telegram. Untuk mematikannya, ubah `FEATURE_TELEGRAM` menjadi `false` di Vercel, lalu pasang ulang. *Webhook* tidak bisa sampai ke laptop, jadi penautannya hanya bisa dicoba di alamat Vercel.

## 11. Latihan kebakaran

PRD §6.12 meminta latihan ini sebelum kode dibekukan. Tiap keadaan dibuat dengan mengubah variabel saja, tanpa menyentuh kode. Lebih murah di laptop: ubah `.env.local`, jalankan `pnpm dev`, lalu tekan **Coba demo**. Di Vercel, setiap perubahan perlu dipasang ulang. Kembalikan isinya sesudah tiap latihan.

| Yang dirusak | Yang diubah | Yang harus terjadi |
|---|---|---|
| Model utama | `LLM_MODEL_AGENT=gemini-salah`, model yang benar dipindah ke `LLM_FALLBACK_CHAIN`, dan `gemini-salah=50` ditambahkan di `LLM_DAILY_REQUEST_LIMITS` | Skenario 1 tetap selesai. Di Jejak, nyalakan **Tampilan teknis**: **Model** menyebut model cadangannya |
| Semua model | Seperti di atas, dengan `LLM_FALLBACK_CHAIN` kosong | Pelanggan menerima satu pesan maaf, dan sisi pemilik di Panggung menawarkan **Coba lagi**. Selama 15 menit berikutnya, pengunjung baru dibawa ke `/tur` |
| Pembayaran dan kurir | `XENDIT_SECRET_KEY=xnd_development_salah` dan `BITESHIP_API_KEY=biteship_test.salah`, sedangkan `PAYMENT_PROVIDER`, `SHIPPING_PROVIDER`, dan rahasia *webhook*-nya tetap terisi, dengan `ALLOW_SIM_FALLBACK=true` | Skenario 1 sampai 3 tetap selesai. Tagihan dan kurirnya berlabel simulasi |
| Jatah harian | `LLM_DAILY_REQUEST_LIMITS=<model utama>=1`, dengan `LLM_FALLBACK_CHAIN` kosong. Kirim satu pesan kalau modelnya belum dipakai hari itu | Di jendela penyamaran baru, **Coba demo** membuka `/tur` dengan tulisan bahwa kuota hari ini habis. `/api/health` menjawab `terbatas` |

Semuanya sudah dijalankan di laptop pada 25 Desember 2026 dengan tiruan Gemini, Xendit, dan Biteship, dan hasilnya seperti di kolom kanan. Dua yang pertama dan yang terakhir perlu diulang dengan kunci sungguhan, karena bentuk galat Google yang asli belum pernah dilihat.
