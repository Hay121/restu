# Restu — agen operasional toko chat

Agen yang mengurus pesanan, tagihan, dan kurir untuk toko yang berjualan lewat chat, dan selalu minta restu pemilik untuk keputusan penting.

Karya untuk Tech League 2026 (GDG on Campus IPB University), cabang Software Development, tema *Agentic Era: Human-AI Collaboration in the Digital Economy*.

> **Status: fondasi (M0).** Agen belum ada di versi ini. Tautan aplikasi, video, dan nama tim menyusul.

## Key Features

Lima fitur berikut dibangun bertahap. Kemajuannya ada di [docs/CHECKLIST_P0.md](docs/CHECKLIST_P0.md).

1. **Autopilot Pesanan** mengubah chat menjadi pesanan, tautan bayar, dan pemesanan kurir.
2. **Gerbang Restu dan Batas Kuasa** menahan aksi di luar wewenang agen sampai pemilik memutuskan.
3. **Misi** mengerjakan satu perintah pemilik langkah demi langkah.
4. **Jejak** memperlihatkan apa yang dikerjakan agen dan alasannya.
5. **Naik Kepercayaan** mengusulkan perluasan wewenang berdasarkan rekam jejak.

## Tech Stack

| Lapisan | Teknologi | Versi | Lisensi |
|---|---|---|---|
| Aplikasi web | Next.js (App Router), React | 16.5.3, 19.3.1 | MIT |
| Tampilan | Tailwind CSS | 4.3.3 | MIT |
| Bahasa | TypeScript | 5.9.3 | Apache-2.0 |
| Basis data | PostgreSQL di Supabase | 17 | PostgreSQL |
| Akses data | Drizzle ORM, postgres.js | 0.45.4, 3.4.11 | Apache-2.0, Unlicense |
| Validasi | Zod | 4.6.7 | MIT |
| Pengujian | Vitest | 5.1.2 | MIT |

Daftar lengkap ada di [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

## System Prerequisites

- Node.js 24
- pnpm 12.30.1 (`npm install --global pnpm@12.30.1`)
- PostgreSQL 17, misalnya proyek gratis di Supabase
- Di Windows, jalankan perintahnya di Git Bash, yang ikut terpasang bersama Git. Kalau memakai PowerShell, izinkan dulu skrip lokal, sekali saja: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

## Environment Variables

Salin `.env.example` menjadi `.env.local`. Penjelasan lengkap tiap variabel ada di berkas itu.

| Nama | Wajib | Guna |
|---|---|---|
| `APP_URL` | Ya | Alamat aplikasi, misalnya `http://localhost:3000` |
| `DATABASE_URL` | Ya | Basis data untuk aplikasi, peran `restu_app` |
| `SESSION_SECRET` | Ya | Menandatangani *cookie* sesi, minimal 32 byte |
| `INTERNAL_CRON_SECRET` | Ya | Melindungi rute internal, minimal 32 byte |
| `APPROVAL_HMAC_SECRET` | Ya | Menandatangani permintaan restu, minimal 32 byte |
| `DIRECT_DATABASE_URL` | Untuk migrasi | Basis data dengan peran pemilik tabel. Jangan dipasang di Vercel |
| `TEST_DATABASE_URL`, `TEST_DIRECT_DATABASE_URL` | Untuk tes integrasi | Basis data uji, peran `restu_app` dan pemilik tabel |
| `DEMO_SANDBOX_TTL_HOURS` | Tidak (24) | Umur satu toko demo |
| `DEMO_SANDBOX_PER_IP_PER_HOUR` | Tidak (5) | Jumlah toko demo baru per alamat IP per jam |
| `INVOICE_TTL_HOURS` | Tidak (96) | Masa berlaku tagihan |
| `ALLOW_SIM_FALLBACK` | Tidak (`false`) | Mengganti penyedia tanpa kunci dengan simulasi |
| `LLM_MODE`, `GOOGLE_GENERATIVE_AI_API_KEY` | Tidak (`fake`) | Model AI; kunci wajib bila `live` |
| `PAYMENT_PROVIDER`, `XENDIT_SECRET_KEY`, `XENDIT_WEBHOOK_TOKEN` | Tidak (`mock`) | Pembayaran; kunci wajib bila `xendit` |
| `SHIPPING_PROVIDER`, `BITESHIP_API_KEY` | Tidak (`mock`) | Kurir; kunci wajib bila `biteship` |

## Getting Started

1. Ambil kode dan pasang pustakanya.

   ```bash
   git clone <url-repositori>
   cd restu
   pnpm install
   ```

2. Siapkan basis data PostgreSQL kosong. Cara membuatnya di Supabase ada di [docs/PEMASANGAN.md](docs/PEMASANGAN.md).
3. Salin `.env.example` menjadi `.env.local`, isi lima variabel wajib dan `DIRECT_DATABASE_URL`, lalu periksa.

   ```bash
   pnpm env:check
   ```

4. Buat tabelnya, lalu jalankan aplikasi.

   ```bash
   pnpm db:migrate
   pnpm dev
   ```

5. Buka http://localhost:3000 dan tekan **Coba demo**. Tidak ada kunci layanan lain yang diperlukan.

## Usage Example

Di versi ini **Coba demo** membuat toko *Kopi Tepi Hujan* khusus untukmu: 12 produk, 8 pelanggan, dan 15 pesanan dari basis data. Skenario agen menyusul bersama Panggung Demo.

Untuk mencoba semuanya sekaligus dari terminal saat aplikasi berjalan:

```bash
pnpm smoke
```

## Demo Credentials

Tanpa login. Seluruh data demo sintetis.

## License & Acknowledgments

Kode berlisensi [MIT](LICENSE). Lisensi pustaka ada di [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md). Pemakaian AI dinyatakan di [docs/DEKLARASI_AI.md](docs/DEKLARASI_AI.md).
