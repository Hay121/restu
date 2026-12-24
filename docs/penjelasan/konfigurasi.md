# Konfigurasi

Berkas: `src/lib/env.ts`, `src/instrumentation.ts`, `scripts/check-env.ts`, `.env.example`. Tes: `tests/unit/env.test.ts`.

## Apa

Satu tempat yang membaca dan memeriksa semua *environment variable*. Kode lain memanggil `env()` dan menerima nilai yang sudah pasti benar bentuknya.

## Kenapa

- Kode dibekukan 4 Januari, tetapi model, kunci, dan ambang batas masih bisa berubah. Karena itu semuanya konfigurasi.
- Kesalahan konfigurasi lebih baik ketahuan saat server menyala daripada saat juri menekan tombol.
- Penyedia luar bisa diganti simulasi tanpa mengubah kode.

## Alur

1. Saat server menyala, Next.js memanggil `register()` di `src/instrumentation.ts`, yang memanggil `env()`.
2. Variabel kosong dibuang, supaya `KUNCI=` dianggap belum diisi.
3. Kunci penyedia diperiksa. Kunci hanya wajib bila penyedia nyatanya dipilih. Bila `ALLOW_SIM_FALLBACK=true`, Xendit atau Biteship yang belum punya kunci diganti simulasi dan muncul peringatan di log. LLM tidak pernah diganti diam-diam, dan setiap modelnya wajib punya jatah permintaan harian.
4. Zod memeriksa bentuk tiap nilai. Bila ada yang salah, semua masalah disebut sekaligus dengan nama variabelnya, tanpa nilainya. Yang menyusul hanya satu: model tanpa jatah baru disebut sesudah yang lain benar.
5. Sebelum *build* di Vercel, `scripts/check-env.ts` menjalankan pemeriksaan yang sama. Bila gagal, versi lama tetap hidup.

## Cara uji

- `pnpm test:unit`
- `pnpm env:check` memeriksa isi `.env.local`.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa `DATABASE_URL` harus memakai peran `restu_app`?** Pemilik tabel di Supabase menembus RLS. Bila aplikasi tersambung sebagai pemilik, isolasi antartoko tidak berlaku.
- **Kenapa rahasia minimal 32 byte?** Rahasia dipakai untuk tanda tangan HMAC-SHA256, yang keluarannya 32 byte. Rahasia yang lebih pendek lebih mudah ditebak.
- **Bagaimana kalau kunci Xendit belum diisi atau dihapus dari konfigurasi?** Bila `ALLOW_SIM_FALLBACK=true`, aplikasi tetap menyala dengan pembayaran simulasi.
