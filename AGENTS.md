# Panduan untuk AI *coding agent*

Produk: **Restu**, agen operasional toko chat yang selalu minta restu untuk keputusan penting.

- Isi produk mengikuti [docs/PRD.md](docs/PRD.md). Bila kode sengaja berbeda dari PRD, alasannya ada di [docs/adr/](docs/adr/README.md).
- Yang masih harus lulus sebelum rilis ada di [docs/CHECKLIST_P0.md](docs/CHECKLIST_P0.md).

## Aturan kerja (ringkasan PRD §0.2)

1. Satu *milestone* tiap kali, berurutan. P1 tidak disentuh sebelum daftar periksa P0 lulus di URL produksi.
2. Satu perubahan punya satu tujuan, tesnya ditulis lebih dulu, dan *diff*-nya di bawah ±300 baris.
3. LLM memutuskan, kode menegakkan. Uang, stok, izin, dan identitas tidak pernah bergantung pada kepatuhan model.
4. Jangan menebak bentuk API luar. Baca dokumentasi resminya dulu (PRD §14.1).
5. Semua yang bisa berubah setelah kode dibekukan ditaruh di *environment variable*.
6. Teks antarmuka dan dokumen berbahasa Indonesia, *identifier* kode berbahasa Inggris. Komentar hanya untuk hal yang tidak terbaca dari kodenya.
7. Setiap modul inti punya `docs/penjelasan/<modul>.md`, maksimal satu halaman.
8. Pekerjaan AI dicatat di [docs/DEKLARASI_AI.md](docs/DEKLARASI_AI.md).
9. Jangan melaporkan sesuatu berhasil tanpa menjalankannya. Jangan melemahkan tes agar lulus.
10. Kalau ragu antara menambah fitur dan menstabilkan, stabilkan.

## Perintah

| Perintah | Guna |
|---|---|
| `pnpm install` | Memasang pustaka sesuai *lockfile* |
| `pnpm dev` | Menjalankan aplikasi untuk pengembangan |
| `pnpm lint` | Memeriksa gaya dan aturan impor |
| `pnpm typecheck` | Memeriksa tipe TypeScript |
| `pnpm test:unit` | Tes unit |
| `pnpm test:integration` | Tes dengan basis data uji (`TEST_DATABASE_URL`) |
| `pnpm build` | Membuat versi produksi |
| `pnpm smoke [alamat]` | Mencoba aplikasi yang sedang berjalan seperti pengunjung. Jalankan hasil `pnpm build` dengan `pnpm start`, bukan `pnpm dev` |
| `pnpm test:e2e [alamat]` | Mengerjakan sepuluh langkah panduan juri di peramban, di lebar ponsel dan laptop |
| `pnpm load [alamat] [jumlah]` | Uji beban: 20 toko bekerja bersamaan di aplikasi tanpa AI |
| `pnpm env:check` | Memeriksa isi `.env.local` |
| `pnpm eval` | Menguji agen dengan model sungguhan (memakai jatah harian) |
| `pnpm providers:try` | Mencoba Xendit dan Biteship mode uji dengan kunci di `.env.local` |
| `pnpm telegram:webhook [alamat]` | Mendaftarkan webhook Telegram dan menampilkan keadaannya |
| `pnpm tour:capture [alamat]` | Merekam ulang Mode Tur dari aplikasi yang sedang berjalan |
| `pnpm db:generate --name=<nama>` | Membuat berkas migrasi dari perubahan `src/db/schema.ts` |
| `pnpm db:migrate` | Menjalankan migrasi ke basis data di `.env.local` |
| `pnpm db:seed` | Membuat satu toko demo baru |
| `pnpm db:reset-judge` | Mengembalikan toko juri ke isi awalnya |
| `pnpm licenses:write` | Memperbarui `THIRD_PARTY_LICENSES.md` setelah pustaka berubah |

Skrip harus berjalan di Windows. Pakai skrip Node, bukan perintah khusus Unix.

## Peta direktori dan aturan ketergantungan

Susunan lengkap ada di PRD §6.3. Folder dibuat saat pertama kali diperlukan.

| Folder | Isi | Boleh mengimpor |
|---|---|---|
| `src/app` | Halaman dan rute API, tanpa logika bisnis | semua |
| `src/agent` | Inti agen: *runtime*, *tool*, kebijakan, restu | `domain`, `integrations`, `db`, `lib` |
| `src/domain` | Aturan toko: pesanan, pembayaran, stok, audit | `db`, `lib`; **tidak boleh** `agent` |
| `src/integrations` | Penyambung layanan luar, nyata dan simulasi | `lib` |
| `src/db` | Skema, migrasi, `withTenant`, data demo | `lib` |
| `src/ui` | Komponen tampilan | `lib`, dan tipe dari `agent`, `domain`, atau `db` |
| `src/lib` | Alat kecil: konfigurasi, sesi, log, uang, waktu, batas laju | –, kecuali `ratelimit.ts` yang memakai `db` |

`src/agent/policy` tidak memanggil LLM.

## Invarian (PRD §5.5)

Aturan ini tidak bisa ditawar siapa pun, termasuk pemilik toko. Kalau sebuah tugas bertentangan dengannya, berhenti dan tanya.

- **INV-01** Harga, ongkir, dan total hanya berasal dari katalog dan kutipan ongkir di server.
- **INV-02** Diskon agen tidak melebihi `discount.hard_max_pct`. Total tidak pernah negatif.
- **INV-03** *Refund* tidak melebihi jumlah yang sudah dibayar dan belum dikembalikan.
- **INV-04** Kurir tidak dipesan untuk pesanan yang belum lunas.
- **INV-05** Lunas hanya dari penyedia pembayaran atau konfirmasi manual yang direstui pemilik.
- **INV-06** Run `customer` hanya menyentuh data pada percakapannya.
- **INV-07** Stok tersedia tidak pernah negatif. Reservasi memakai transaksi dan kunci baris.
- **INV-08** Pesan keluar hanya ke pelanggan pada percakapan run atau ke daftar yang direstui.
- **INV-09** Tidak ada *tool* yang bisa mengubah Batas Kuasa, tingkat otonomi, Catatan Pemilik, atau memutuskan restu.
- **INV-10** Setiap aksi tulis dicatat di audit dalam transaksi yang sama.

## Larangan

- Menulis rahasia di repositori. Hanya `.env.example` yang boleh masuk, tanpa isi rahasia.
- Mengubah migrasi yang sudah digabung. Buat migrasi baru.
- Menambah pustaka tanpa persetujuan tim dan tanpa mencatat lisensinya.
- Mengakses data toko tanpa `withTenant`. ESLint menolak kode `src` di luar `src/db` yang mengimpor `src/db/client.ts`.
- Memanggil LLM atau layanan luar di dalam `withTenant`. Transaksi harus singkat; yang lama bisa dibatalkan saat koneksinya diganti.
- Membuat tabel tanpa RLS, `FORCE`, dan hak untuk `restu_app`. Contohnya di `src/db/migrations/0002_pengaman.sql`.
- Memanggil layanan luar dari tempat selain `src/integrations`. Pengecualiannya model AI, yang hanya dipanggil dari `src/agent/llm/ai-sdk.ts`.
- Mencatat galat dengan `console.error`. Pakai `logError` dari `src/lib/logger.ts`, karena galat mentah bisa memuat data pelanggan.
- Melewati mesin kebijakan atau gerbang restu, walau sementara.
- Memutuskan restu, mengubah Batas Kuasa, atau menulis Catatan Pemilik dari sebuah *tool* (INV-09). ESLint menolak impornya.

## Menambah *tool* agen

1. Berkas baru di `src/agent/tools` berisi skema masukannya.
2. Aturan kebijakannya, beserta tes untuk tiap kemungkinan keputusan.
3. Deskripsi untuk model, label dan kalimat `describe` yang tampil di Jejak, dan satu kalimat di `src/ui/stage/caption.ts` untuk Mode Presentasi.
4. Catatan di `docs/penjelasan`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
