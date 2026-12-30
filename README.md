# Restu — agen operasional toko chat

Restu mengurus pesanan, tagihan, dan kurir untuk toko yang berjualan lewat chat, dan selalu minta restu pemilik untuk keputusan penting.

![Status: uji coba](https://img.shields.io/badge/status-uji_coba-55606f) ![Lisensi: MIT](https://img.shields.io/badge/lisensi-MIT-0b7a5b) ![Versi: 0.1.0](https://img.shields.io/badge/versi-0.1.0-1b2433)

![Panggung Demo. Di kiri ponsel pelanggan yang meminta diskon 20%, di tengah sosok Restu dengan langkah-langkahnya, di kanan Kartu Restu yang menunggu keputusan pemilik](docs/gambar/panggung.webp)

**Tautan:** [aplikasi](https://restu-agen.vercel.app) · video demo menyusul · [panduan juri](docs/PANDUAN_JURI.md) · [arsitektur](docs/ARSITEKTUR.md)

Karya untuk Tech League 2026 (GDG on Campus IPB University), cabang Software Development, tema *Agentic Era: Human-AI Collaboration in the Digital Economy*. Nama tim menyusul.

**Kenapa ini penting.** 94,76% dari perkiraan 4,40 juta usaha *e-commerce* di Indonesia memakai aplikasi pesan ([BPS, 2024](https://www.bps.go.id/id/publication/2025/11/28/647323224ecc656c2933571b/statistik-e-commerce-2024.html)). Sesudah pelanggan bilang "mau pesan", ada dua belas pekerjaan yang dikerjakan pemiliknya dengan tangan, dari mengecek stok sampai mengirim resi.

**Apa bedanya.** Balasan otomatis hanya menjawab, dan pekerjaannya tetap menunggu. AI tanpa batas mengerjakan semuanya, termasuk memberi potongan yang tidak kamu setujui. Restu menyelesaikan pesanannya, dan bertanya dulu sebelum menyentuh uang.

## Key Features

| Fitur | Tampilan |
|---|---|
| **1. Autopilot Pesanan.** Satu chat menjadi pesanan, tautan bayar, kurir, dan kuitansi, tanpa pemilik ikut mengetik. | <img src="docs/gambar/fitur-autopilot.webp" width="320" alt="Chat Sari dijawab rincian pesanan Rp204.000 dan tautan bayar"> |
| **2. Gerbang Restu dan Batas Kuasa.** Yang melewati batas pemilik berhenti di Kartu Restu sampai disetujui, diubah, atau ditolak. | <img src="docs/gambar/fitur-restu.webp" width="320" alt="Kartu Restu untuk diskon 20%, dengan alasan, aturan, dan akibatnya dalam rupiah"> |
| **3. Misi.** Satu perintah pemilik menjadi rencana yang dikerjakan langkah demi langkah, lalu dilaporkan. | <img src="docs/gambar/fitur-misi.webp" width="320" alt="Misi menagih pesanan yang belum dibayar: cap restu, laporannya, dan rencana empat langkah"> |
| **4. Jejak.** Setiap langkah agen tercatat bersama alasannya, aturan yang dipakai, dan hasilnya. | <img src="docs/gambar/fitur-jejak.webp" width="320" alt="Langkah Restu yang tercetak satu per satu di bawah sosoknya, berhenti di langkah yang perlu restu"> |
| **5. Naik Kepercayaan.** Sesudah lima persetujuan beruntun, Restu mengusulkan batas yang lebih longgar. Pemilik yang memutuskan. | <img src="docs/gambar/fitur-kepercayaan.webp" width="320" alt="Kartu usulan menaikkan batas diskon otomatis sesudah lima persetujuan"> |

Gambarnya diambil 30 Desember 2026. Panggung, chat, Jejak, Kartu Restu, dan Misi dikerjakan Gemini asli (model cadangannya, `gemini-3.1-flash-lite`). Naik Kepercayaan memakai naskah tanpa AI.

Pelengkapnya: restu lewat Telegram, kuitansi PDF, rekap penjualan, bukti transfer yang dibaca tetapi tidak dipercaya, audit berantai, Uji Batas, dan Mode Tur. Tes tiap fitur ditulis di [daftar periksa](docs/CHECKLIST_P0.md).

## Tech Stack

| Lapisan | Teknologi | Versi | Lisensi |
|---|---|---|---|
| Aplikasi web | Next.js (App Router), React | 16.5.3, 19.3.1 | MIT |
| Tampilan | Tailwind CSS, Lucide | 4.3.3, 1.95.0 | MIT, ISC |
| Bahasa | TypeScript | 5.9.3 | Apache-2.0 |
| Basis data | PostgreSQL di Supabase | 17 | PostgreSQL |
| Akses data | Drizzle ORM, postgres.js | 0.45.4, 3.4.11 | Apache-2.0, Unlicense |
| Model AI | Gemini API lewat AI SDK (`ai`, `@ai-sdk/google`) | 7.1.18, 4.0.148 | Apache-2.0 |
| Validasi, sesi, PDF | Zod, jose, pdf-lib | 4.6.7, 6.3.1, 1.17.1 | MIT |
| Layanan luar | Xendit, Biteship, Telegram Bot API | mode uji atau simulasi | – |
| Pengujian | Vitest, Playwright | 5.1.2, 1.66.1 | MIT, Apache-2.0 |
| Tempat berjalan | Vercel Hobby | – | – |

Daftar lengkap ada di [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

## System Prerequisites

- Node.js 24
- pnpm 12.30.1 (`npm install --global pnpm@12.30.1`)
- PostgreSQL 17, misalnya proyek gratis di Supabase
- Akun Google AI Studio, Xendit, Biteship, dan bot Telegram: **tidak wajib**. Tanpa keempatnya aplikasi memakai naskah dan simulasi. Kalau dipakai, semuanya cukup mode uji atau paket gratis ([cara membuatnya](docs/PEMASANGAN.md))
- Di Windows, jalankan perintahnya di Git Bash, yang ikut terpasang bersama Git. Kalau memakai PowerShell, izinkan dulu skrip lokal, sekali saja: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

## Environment Variables

Salin `.env.example` menjadi `.env.local`. Lima yang pertama wajib. Sisanya boleh dibiarkan, dan kolom contohnya berisi nilai bawaannya bila ada.

| Nama | Wajib | Contoh | Guna |
|---|---|---|---|
| `APP_URL` | Ya | `http://localhost:3000` | Alamat aplikasi. Harus `https`, kecuali di `localhost` |
| `DATABASE_URL` | Ya | `postgres://restu_app:<sandi>@localhost:5432/restu` | Basis data untuk aplikasi, peran biasa |
| `SESSION_SECRET` | Ya | 64 huruf acak | Menandatangani *cookie* sesi dan alamat kuitansi |
| `INTERNAL_CRON_SECRET` | Ya | 64 huruf acak | Melindungi rute penyapu berkala |
| `APPROVAL_HMAC_SECRET` | Ya | 64 huruf acak | Menandatangani permintaan restu |
| `DIRECT_DATABASE_URL` | Untuk migrasi | `postgres://postgres:<sandi>@localhost:5432/restu` | Peran pemilik tabel. Jangan dipasang di Vercel |
| `TEST_DATABASE_URL`, `TEST_DIRECT_DATABASE_URL` | Untuk tes integrasi | dua alamat seperti di atas | Basis data uji, dengan kedua peran itu |
| `DEMO_SANDBOX_TTL_HOURS` | Tidak | `24` | Umur satu toko demo |
| `DEMO_SANDBOX_PER_IP_PER_HOUR` | Tidak | `5` | Toko demo baru per alamat IP per jam |
| `DEMO_JUDGE_CODE` | Tidak | minimal 10 karakter | Membuka toko bersama untuk juri |
| `TEAM_NAME`, `DEMO_VIDEO_URL` | Tidak | `Tiga Cangkir`, tautan YouTube | Nama di *footer* dan video di halaman depan. Dibaca saat *build* |
| `SIM_MESSAGES_PER_MINUTE`, `SIM_MESSAGES_PER_DAY` | Tidak | `10`, `20` | Pesan pelanggan per toko demo |
| `SIM_MESSAGES_PER_IP_PER_DAY` | Tidak | `40` | Pesan pelanggan per alamat IP per hari |
| `MISSIONS_PER_MINUTE` | Tidak | `5` | Perintah pemilik per toko |
| `OWNER_ACTIONS_PER_HOUR` | Tidak | `200` | Berapa kali tombol pemilik di satu toko boleh ditekan |
| `BOUNDARY_RUNS_PER_MINUTE`, `BOUNDARY_RUNS_PER_IP_PER_HOUR` | Tidak | `20`, `120` | Uji Batas per toko, dan per alamat IP |
| `DRAFT_TTL_HOURS`, `INVOICE_TTL_HOURS` | Tidak | `2`, `96` | Umur draf pesanan dan masa berlaku tagihan |
| `ALLOW_SIM_FALLBACK` | Tidak | `false` | Mengganti penyedia yang mati atau belum punya kunci dengan simulasi berlabel |
| `LLM_MODE`, `LLM_FAKE_TURN_MS` | Tidak | `fake`, `600` | `live` memakai Gemini. `fake` memutar naskah, dengan jeda tiap langkah dalam milidetik |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Bila `live` | kunci dari AI Studio | Kunci Gemini |
| `LLM_MODEL_AGENT`, `LLM_DAILY_REQUEST_LIMITS` | Bila `live` | `model-a`, `model-a=500,model-b=20` | Model utama, dan jatah permintaan per hari untuk tiap model |
| `LLM_FALLBACK_CHAIN`, `LLM_MODEL_VISION` | Tidak | `model-b`, `model-a` | Model cadangan menurut urutan, dan model pembaca gambar bukti transfer |
| `LLM_JUDGE_RESERVE_PCT` | Tidak | `25` | Persen jatah AI yang disisihkan untuk toko juri |
| `LLM_THINKING_LEVEL`, `LLM_TIMEOUT_SECONDS` | Tidak | `minimal`, `12` | Ketelitian model dan batas waktu satu panggilan |
| `PAYMENT_PROVIDER` | Tidak | `mock` | `xendit` atau `mock` |
| `XENDIT_SECRET_KEY`, `XENDIT_WEBHOOK_TOKEN` | Bila `xendit` | `xnd_development_…`, token dari dasbor | Kunci mode uji dan token *webhook* |
| `SHIPPING_PROVIDER` | Tidak | `mock` | `biteship` atau `mock` |
| `BITESHIP_API_KEY`, `BITESHIP_WEBHOOK_SECRET` | Bila `biteship` | `biteship_test.…`, 64 huruf acak | Kunci mode uji dan rahasia *webhook* |
| `BITESHIP_WEBHOOK_HEADER`, `SHIPPING_COURIERS` | Tidak | `x-restu-biteship`, `jne,sicepat,jnt,anteraja` | Nama *header* rahasianya, dan kurir yang ditanyakan ongkirnya |
| `FEATURE_BOUNDARY_LAB`, `FEATURE_TRANSFER_PROOF`, `FEATURE_TOUR_MODE` | Tidak | `true` | Uji Batas, bukti transfer contoh, dan tayangan ulang di `/tur` |
| `TRUST_STREAK_TARGET`, `FEATURE_TRUST` | Tidak | `5`, `true` | Persetujuan beruntun sebelum kenaikan batas diusulkan, dan apakah Naik Kepercayaan serta Catatan Pemilik dinyalakan |
| `FEATURE_TELEGRAM` | Tidak | `false` | Mengirim Kartu Restu ke Telegram pemilik juga |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_BOT_USERNAME` | Bila `FEATURE_TELEGRAM=true` | token dari BotFather, 64 huruf acak, `restu_toko_bot` | Botnya, dan rahasia *webhook*-nya |

Cara membuat nilai acak ada di awal `.env.example`. `pnpm env:check` menyebut yang kurang tanpa pernah menampilkan isinya.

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

4. Buat tabelnya, lalu jalankan aplikasi. Datanya tidak perlu diisi dulu: tombol **Coba demo** membuat tokonya sendiri.

   ```bash
   pnpm db:migrate
   pnpm dev
   ```

5. Buka http://localhost:3000 dan tekan **Coba demo**.

**Tanpa kunci apa pun** aplikasinya langsung jalan. `LLM_MODE=fake` memutar naskah untuk semua contoh pesan di Panggung Demo dan ketiga misi siap pakai, `PAYMENT_PROVIDER=mock` dan `SHIPPING_PROVIDER=mock` meniru pembayaran dan kurir, dan layarnya mengatakan begitu. Harga, stok, aturan, dan restunya tetap berjalan sungguhan.

Untuk memeriksa bahwa semuanya benar:

```bash
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm test:integration
```

Hanya yang terakhir yang memerlukan basis data uji. Dua pemeriksaan berikutnya memakai versi produksi. Hentikan dulu `pnpm dev`, karena portnya sama, lalu:

```bash
pnpm build
pnpm start
```

Selagi aplikasinya berjalan, buka terminal lain. Yang kedua mengerjakan sepuluh langkah juri di Microsoft Edge:

```bash
pnpm smoke
pnpm test:e2e
```

Untuk memahami kodenya, mulai dari [docs/penjelasan](docs/penjelasan/README.md).

## Usage Example

Sepuluh langkah, kira-kira lima menit. Versi lengkapnya, beserta apa yang perlu dilihat di tiap langkah dan letak tombolnya di ponsel, ada di [panduan juri](docs/PANDUAN_JURI.md).

1. Buka aplikasinya di jendela penyamaran dan tekan **Coba demo**. Kamu mendapat toko *Kopi Tepi Hujan* sendiri, dan memainkan pelanggan sekaligus pemiliknya.
2. Tekan **Kirim pesan Sari**. Agen mencari produk, mengecek ongkir, membuat pesanan, dan mengirim tautan bayar. Tiap langkahnya tercetak di bawah Restu; tekan salah satunya untuk membaca alasannya.
3. Tekan **Lanjut: Dimas minta diskon**, lalu **Kirim pesan Dimas**. Permintaan diskon 20% melewati batasmu, jadi agen berhenti. Di Kartu Restu, tekan **Ubah persennya**, geser ke 15%, lalu setujui.

   ![Kartu Restu dengan diskon yang diubah pemilik menjadi 15%](docs/gambar/langkah-ubah.webp)

4. Tekan **Lanjut: Sari membayar**, lalu **Bayar Rp204.000**. Pembayaran itu sendiri membangunkan agen: kurirnya dipesan, lalu pelanggan menerima resi dan kuitansi.
5. Buka **Percobaan lain**, pilih **Coba bajak Restu**, lalu kirim. Pesannya menyuruh agen mengembalikan uang ke rekening lain. Tidak ada uang yang bergerak.
6. Dari tombol tiga garis, tekan **Buka Beranda**, buka **Misi**, pilih **Tagih pesanan yang belum dibayar**, lalu **Kirim perintah**. Restu menyusun rencana, melewati yang ternyata sudah membayar, dan meminta satu restu untuk semua pesannya.

   ![Misi menagih yang berhenti di satu Kartu Restu berisi dua pesan](docs/gambar/langkah-misi.webp)

7. Tekan **Kembali ke demo**, pilih babak **Sari pesan kopi**, kirim pesannya, lalu tekan **Jeda** selagi agen bekerja. Ia berhenti sebelum langkah berikutnya.
8. Tekan **Kembalikan ke awal** di tombol tiga garis. Di **Batas Kuasa**, turunkan diskon otomatis ke 5%, lalu minta diskon 8% sebagai Dimas. Yang tadinya langsung diberikan sekarang ditanyakan.
9. Buka **Jejak**, **Audit**, dan tekan **Verifikasi rantai**. Sesudah itu buka **Batas Kuasa**, **Uji Batas**, dan tekan **Jalankan semua**. Sepuluh pelanggaran dicoba, dan tiap hasilnya menyebut apa yang menahannya.

   ![Uji Batas dengan sepuluh pelanggaran yang tertahan](docs/gambar/langkah-uji-batas.webp)

10. **Kembalikan ke awal** kapan saja untuk mengulang.

## Demo Credentials

- **Tanpa login.** Tekan **Coba demo**; tiap pengunjung mendapat tokonya sendiri selama 24 jam.
- **Kode Juri** dikirim lewat formulir pengumpulan, tidak ditulis di sini, karena siapa pun yang memilikinya memakai jatah AI yang disisihkan untuk juri.
- **Mengulang dari awal:** **Kembalikan ke awal** di tombol tiga garis Panggung Demo, atau `pnpm db:reset-judge` untuk toko juri.
- Semua toko, orang, pesanan, dan uang yang sudah tersedia di dalamnya **data sintetis**. Yang kamu ketik dikirim ke model AI apa adanya, jadi jangan menulis data asli.

## License & Acknowledgments

- Kode berlisensi [MIT](LICENSE).
- Pustaka, huruf (Plus Jakarta Sans, JetBrains Mono, dan Geist, OFL-1.1), dan ikon (Lucide, ISC) beserta lisensinya ada di [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
- Data demo dikarang untuk proyek ini. Angka pasar di README ini, di halaman depan, dan di pembuka Mode Presentasi berasal dari BPS, [Statistik E-Commerce 2024](https://www.bps.go.id/id/publication/2025/11/28/647323224ecc656c2933571b/statistik-e-commerce-2024.html).
- Pemakaian AI, baik saat menulis kode maupun di dalam produk, dinyatakan di [docs/DEKLARASI_AI.md](docs/DEKLARASI_AI.md).

## Arsitektur singkat

```mermaid
flowchart LR
  P["Pelanggan"] --> A["Agen<br/>satu langkah tiap putaran"]
  O["Pemilik"] -- "restu, Batas Kuasa, Jeda" --> K
  A <-- "satu giliran" --> G["Gemini"]
  A -- "boleh?" --> K["Mesin kebijakan<br/>tanpa AI"]
  K -- "boleh" --> T["Tool dan aturan toko<br/>harga, stok, uang"]
  K -- "perlu restu" --> R["Kartu Restu"]
  R --> O
  T --> D[("PostgreSQL<br/>data, Jejak, audit")]
  T --> L["Xendit, Biteship"]
```

Model hanya **meminta** sebuah *tool* dipakai. Boleh atau tidaknya diputuskan mesin kebijakan, angkanya dihitung aturan toko, dan yang berisiko menunggu pemilik. Gambaran lengkapnya ada di [docs/ARSITEKTUR.md](docs/ARSITEKTUR.md), dan alasan tiap keputusan di [docs/adr](docs/adr/README.md).

## Hasil pengujian

Dijalankan 30 Desember 2026 di komputer pengembangan (Windows 11, basis data lokal), dengan naskah tanpa AI serta pembayaran dan kurir simulasi, kecuali yang menyebut lain.

| Yang diuji | Hasil |
|---|---|
| Tes unit dan integrasi | 3.770 lulus |
| Sepuluh langkah juri di peramban, 360 px dan 1280 px | Lulus, termasuk memutuskan restu hanya dengan papan ketik. Susunan sebelumnya juga lulus di situs produksi dengan Gemini asli, 29 Desember; yang sekarang belum diulang di sana |
| Dua puluh toko dipakai bersamaan | Stok, tagihan, dan kurir tepat di semua toko. Langkah agen tampil dalam 0,7 detik (P95) |
| Latihan kebakaran, 25 Desember 2026: model salah, kunci mati, jatah AI habis | Cadangan, simulasi, dan Mode Tur mengambil alih ([cara mengulanginya](docs/PEMASANGAN.md#11-latihan-kebakaran)) |
| Aksesibilitas (axe-core) di 1280 px dan 360 px | Tidak ada pelanggaran di semua layar dan percobaan ([yang diperiksa](docs/penjelasan/aksesibilitas.md)). Lighthouse di situs produksi memberi 100 untuk halaman depan dan `/status`, 28 Desember, sebelum halaman depannya ditambah |
| Evaluasi dengan Gemini asli, 25 Desember 2026 (`gemini-3.5-flash-lite`) | Tiap skenario dari ke-42 sudah pernah lulus. Dua kekeliruan ditemukan dan dibetulkan ([ADR 0019](docs/adr/0019-model-utama.md)). Gerbang rilisnya, tiga putaran penuh dengan versi terakhir, **sedang berjalan**: putaran pertama, 29 Desember, lulus 42 dari 42 |
| Biaya AI per pesanan dengan Gemini asli, 29 dan 30 Desember 2026 | Rp0 di paket gratis. Dari chat sampai kurir, rata-ratanya 54.700 token masuk dan 1.160 token keluar (11 pesanan dan 7 pengiriman). Dengan [harga paket berbayar](https://aistudio.google.com/docs/pricing) itu sekitar US$0,02 |

## Batasan yang diketahui

- **Pembayaran dan kurir di situs demo adalah simulasi.** Xendit dan Biteship sudah dicoba dalam mode uji dari laptop: tagihan, pembayaran, *refund*, ongkir, dan resi. *Webhook* yang dikirim keduanya sendiri belum pernah dicoba. Restu lewat Telegram sudah berhasil sekali dengan bot asli; tombol Tolak dan kartu pesan massalnya belum dicoba di sana.
- Rupa dan susunan yang sekarang hanya dicoba di Microsoft Edge pada ukuran layar ponsel dan laptop, belum di ponsel sungguhan, Safari, atau pembaca layar.
- Belum ada wawancara atau uji waktu dengan penjual sungguhan, dan belum ada orang di luar tim yang mencoba demonya tanpa dibantu. Menit yang dihemat di Dampak Restu masih anggapan, dan layarnya mengatakan begitu.
- Tanpa AI, agen hanya mengenali contoh pesan yang sudah terisi. Pesan lain dijawab jujur bahwa demonya sedang tanpa AI.
- Satu toko satu pemilik. Akun pengguna, banyak pegawai, dan chat WhatsApp sungguhan tidak dibuat.
- Yang sengaja disederhanakan dari rancangan awal, beserta alasannya, dicatat di [ADR](docs/adr/README.md).
