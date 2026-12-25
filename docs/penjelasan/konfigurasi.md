# Konfigurasi

Berkas: `src/lib/env.ts`, `src/instrumentation.ts`, `scripts/check-env.ts`, `.env.example`. Tes: `tests/unit/env.test.ts`.

## Apa

Satu tempat yang membaca dan memeriksa semua pengaturan yang dipakai aplikasi saat berjalan (*environment variable*). Skrip migrasi membaca variabelnya sendiri. Isi halaman depan yang bisa berubah, seperti nama tim, video demo, dan nomor versi, ditanam `next.config.ts` saat *build* supaya halamannya tetap statis; mengubahnya perlu *build* ulang. Kode lain memanggil `env()` dan menerima nilai yang sudah pasti benar bentuknya.

## Kenapa

- Kode dibekukan 4 Januari, tetapi model, kunci, dan batas pemakaian masih bisa berubah. Karena itu semuanya konfigurasi.
- Kesalahan konfigurasi lebih baik ketahuan saat server menyala daripada saat juri menekan tombol.
- Penyedia luar dipilih lewat konfigurasi, tanpa mengubah kode. Bawaannya simulasi. Xendit dan Biteship dipakai begitu dipilih dan kuncinya terisi ([integrasi.md](integrasi.md)).

## Alur

1. Saat server menyala, Next.js memanggil `register()` di `src/instrumentation.ts`, yang memanggil `env()`.
2. Variabel kosong dibuang, supaya `KUNCI=` dianggap belum diisi.
3. Kunci penyedia diperiksa. Kunci hanya wajib bila yang dipilih penyedia asli, bukan simulasi. Bila `ALLOW_SIM_FALLBACK=true`, Xendit atau Biteship yang belum punya kunci diganti simulasi dan muncul peringatan di log. LLM tidak pernah diganti diam-diam. Telegram juga tidak punya simulasi: `FEATURE_TELEGRAM=true` tanpa token, rahasia, dan nama bot membuat aplikasinya tidak menyala. Dengan `LLM_MODE=live`, kunci, nama model, dan jatah harian tiap modelnya wajib diisi. Kalau `LLM_MODE` dikosongkan, nilainya `fake`: agen memakai naskah, dan layarnya menulis "Sedang tanpa AI".
4. Zod memeriksa bentuk tiap nilai. Bila ada yang salah, semua masalah disebut sekaligus dengan nama variabelnya, tanpa nilainya. Satu masalah disebut belakangan, sesudah yang lain benar: model yang belum diberi jatah harian.
5. Sebelum *build* di Vercel, `scripts/check-env.ts` menjalankan pemeriksaan yang sama. Bila gagal, versi lama tetap hidup.

## Cara uji

- `pnpm test:unit`
- `pnpm env:check` memeriksa isi `.env.local`.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa `DATABASE_URL` harus memakai peran `restu_app`?** Peran bawaan Supabase, `postgres`, punya hak melewati RLS, yaitu pemisah antartoko di basis data ([isolasi-tenant.md](isolasi-tenant.md)). Bila aplikasi memakainya, satu toko bisa membaca toko lain tanpa ada galat. Di sini yang diperiksa hanya nama perannya. Haknya diperiksa `/api/health`.
- **Kenapa rahasia minimal 32 byte?** Rahasia yang lebih pendek lebih mudah ditebak. `SESSION_SECRET` menandatangani sesi dan alamat kuitansi, `APPROVAL_HMAC_SECRET` menyegel Kartu Restu, dan `INTERNAL_CRON_SECRET` menjaga penyapu berkala. Dua yang pertama dipakai HMAC-SHA256, yang keluarannya 32 byte.
- **Bagaimana kalau kunci Xendit belum diisi atau dihapus dari konfigurasi?** Bila `ALLOW_SIM_FALLBACK=true`, aplikasi tetap menyala dengan pembayaran simulasi.
