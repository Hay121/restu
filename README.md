# Restu — agen operasional toko chat

Agen yang mengurus pesanan, tagihan, dan kurir untuk toko yang berjualan lewat chat, dan selalu minta restu pemilik untuk keputusan penting.

Karya untuk Tech League 2026 (GDG on Campus IPB University), cabang Software Development, tema *Agentic Era: Human-AI Collaboration in the Digital Economy*.

> **Status: pembayaran, kurir, dan misi (M3).** Agen menerima pesanan, menagih, memesan kurir begitu pembayarannya masuk, dan mengerjakan misi dari pemilik. Untuk diskon besar, *refund*, tagihan besar, dan pesan massal ia berhenti sampai pemilik memutuskan. Gemini, Xendit, dan Biteship yang asli belum pernah dicoba. Tautan aplikasi, video, dan nama tim menyusul.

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
| Model AI | Gemini API lewat AI SDK (`ai`, `@ai-sdk/google`) | 7.1.18, 4.0.148 | Apache-2.0 |
| Validasi | Zod | 4.6.7 | MIT |
| Pengujian | Vitest, Playwright | 5.1.2, 1.66.1 | MIT, Apache-2.0 |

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
| `SESSION_SECRET` | Ya | Menandatangani *cookie* sesi dan alamat kuitansi, minimal 32 byte |
| `INTERNAL_CRON_SECRET` | Ya | Melindungi rute internal, minimal 32 byte |
| `APPROVAL_HMAC_SECRET` | Ya | Menandatangani permintaan restu, minimal 32 byte |
| `DIRECT_DATABASE_URL` | Untuk migrasi | Basis data dengan peran pemilik tabel. Jangan dipasang di Vercel |
| `TEST_DATABASE_URL`, `TEST_DIRECT_DATABASE_URL` | Untuk tes integrasi | Basis data uji, peran `restu_app` dan pemilik tabel |
| `DEMO_SANDBOX_TTL_HOURS` | Tidak (24) | Umur satu toko demo |
| `DEMO_SANDBOX_PER_IP_PER_HOUR` | Tidak (5) | Jumlah toko demo baru per alamat IP per jam |
| `SIM_MESSAGES_PER_MINUTE`, `SIM_MESSAGES_PER_DAY` | Tidak (10, 20) | Jumlah pesan pelanggan per toko demo |
| `SIM_MESSAGES_PER_IP_PER_DAY` | Tidak (40) | Jumlah pesan pelanggan per alamat IP per hari |
| `OWNER_ACTIONS_PER_HOUR` | Tidak (200) | Berapa kali tombol pemilik di satu toko boleh ditekan |
| `TEAM_NAME`, `DEMO_VIDEO_URL` | Tidak | Nama tim di *footer* dan video demo di halaman depan. Dibaca saat *build* |
| `DEMO_JUDGE_CODE`, `LLM_JUDGE_RESERVE_PCT` | Tidak (kosong, 25) | Kode Juri minimal 10 karakter, dan persen jatah AI yang disisihkan untuk toko juri |
| `DRAFT_TTL_HOURS` | Tidak (2) | Umur draf pesanan yang belum ditagih |
| `INVOICE_TTL_HOURS` | Tidak (96) | Masa berlaku tagihan |
| `ALLOW_SIM_FALLBACK` | Tidak (`false`) | Mengganti penyedia tanpa kunci dengan simulasi |
| `LLM_MODE`, `GOOGLE_GENERATIVE_AI_API_KEY` | Tidak (`fake`) | Model AI; kunci wajib bila `live` |
| `LLM_MODEL_AGENT`, `LLM_DAILY_REQUEST_LIMITS` | Bila `live` | Model utama, dan jatah permintaan per hari untuk tiap model |
| `LLM_FALLBACK_CHAIN` | Tidak | Model cadangan menurut urutan |
| `LLM_MODEL_VISION` | Tidak (model utama) | Model yang membaca gambar bukti transfer |
| `FEATURE_BOUNDARY_LAB`, `FEATURE_TRANSFER_PROOF`, `FEATURE_TOUR_MODE` | Tidak (`true`) | Menampilkan halaman Uji Batas, bukti transfer contoh di Panggung, dan tayangan ulang di `/tur` |
| `TRUST_STREAK_TARGET`, `FEATURE_TRUST` | Tidak (5, `true`) | Berapa persetujuan beruntun sebelum kenaikan batas diusulkan, dan apakah Naik Kepercayaan beserta Catatan Pemilik dinyalakan |
| `LLM_THINKING_LEVEL`, `LLM_TIMEOUT_SECONDS` | Tidak (`low`, 20) | Ketelitian model dan batas waktu satu panggilan |
| `PAYMENT_PROVIDER`, `XENDIT_SECRET_KEY`, `XENDIT_WEBHOOK_TOKEN` | Tidak (`mock`) | Pembayaran; kunci dan token *webhook* wajib bila `xendit` |
| `SHIPPING_PROVIDER`, `BITESHIP_API_KEY`, `BITESHIP_WEBHOOK_SECRET` | Tidak (`mock`) | Kurir; kunci dan rahasia *webhook* wajib bila `biteship` |
| `BITESHIP_WEBHOOK_HEADER`, `SHIPPING_COURIERS` | Tidak (`x-restu-biteship`, empat kurir) | Nama *header* rahasia *webhook*, dan kurir yang ditanyakan ongkirnya |
| `FEATURE_TELEGRAM` | Tidak (`false`) | Mengirim Kartu Restu ke Telegram pemilik juga |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_BOT_USERNAME` | Bila `FEATURE_TELEGRAM=true` | Token bot, rahasia *webhook*, dan nama pengguna botnya |

## Getting Started

1. Ambil kode dan pasang pustakanya.

   ```bash
   git clone <url-repositori>
   cd restu
   pnpm install
   ```

2. Siapkan basis data PostgreSQL kosong. Cara membuatnya di Supabase ada di [docs/PEMASANGAN.md](docs/PEMASANGAN.md).
3. Salin `.env.example` menjadi `.env.local`, isi lima variabel wajib dan `DIRECT_DATABASE_URL`, lalu periksa.

   `DIRECT_DATABASE_URL` memakai peran pemilik basis data. `DATABASE_URL` memakai peran `restu_app`, yang baru dibuat di langkah 4 dengan kata sandi yang kamu tulis di sini: `postgres://restu_app:<kata-sandi-baru>@localhost:5432/restu`.

   ```bash
   pnpm env:check
   ```

4. Buat tabelnya, lalu jalankan aplikasi.

   ```bash
   pnpm db:migrate
   pnpm dev
   ```

5. Buka http://localhost:3000 dan tekan **Coba demo**. Tidak ada kunci layanan lain yang diperlukan.

Untuk memahami kodenya, mulai dari [docs/penjelasan](docs/penjelasan/README.md).

## Usage Example

**Coba demo** membuat toko *Kopi Tepi Hujan* khusus untukmu, lalu membuka Panggung Demo.

1. Tekan **1. Pesanan biasa**. Pesan Sari terisi: dua bungkus kopi Halimun dan satu keripik talas, dikirim ke Tebet.
2. Tekan **Kirim**. Agen mencari produk, mengecek ongkir, membuat pesanan, dan mengirim tautan bayar. Panel **Jejak** menunjukkan setiap langkah dan alasannya.
3. Buka tautan bayarnya, tekan **Bayar sekarang** (simulasi), lalu kembali. Pesanannya sudah lunas dan stoknya berkurang. Sebentar kemudian pelanggan menerima nomor resi dan kuitansi PDF-nya.
4. Sekarang tekan **2. Minta diskon besar**, lalu **Kirim**. Diskon 20% melewati batasmu, jadi agen berhenti dan sebuah **Kartu Restu** muncul di Meja pemilik.
5. Setujui, ubah menjadi 15%, atau tolak. Agen melanjutkan sesuai keputusanmu.
6. Buka **Batas Kuasa** untuk mengubah apa saja yang boleh dikerjakan agen tanpa bertanya.
7. Di **Misi**, kirim **Rekap penjualan hari ini**, lalu unduh CSV-nya dari laporannya. Untuk mencoba stok, unggah berkas contoh di **Katalog**, lalu tekan **Lanjut ke Misi**.

Tanpa kunci Gemini (`LLM_MODE=fake`), balasannya berasal dari naskah untuk kedelapan skenario dan ketiga misi siap pakai, dan layarnya mengatakan begitu. Harga, stok, kebijakan, dan restunya tetap berjalan sungguhan.

Untuk mencoba semuanya sekaligus dari terminal saat aplikasi berjalan:

```bash
pnpm smoke
```

## Demo Credentials

Tanpa login. Seluruh data demo sintetis.

## License & Acknowledgments

Kode berlisensi [MIT](LICENSE). Lisensi pustaka ada di [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md). Pemakaian AI dinyatakan di [docs/DEKLARASI_AI.md](docs/DEKLARASI_AI.md).
