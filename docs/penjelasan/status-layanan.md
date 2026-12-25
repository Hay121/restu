# Status layanan

Berkas: `src/agent/health.ts`, `src/agent/llm/status.ts`, `src/app/api/health/route.ts`, `src/app/status/page.tsx`, `src/ui/service-status.tsx`, `src/ui/status-badge.tsx`. Tes: `tests/integration/health.test.ts`, `tests/unit/status-layanan.test.ts`.

## Apa

Satu pemeriksaan untuk lima hal: basis data, pemisah antartoko, model AI, pembayaran, dan kurir. Hasilnya dipakai empat pihak: monitor lewat `/api/health`, pengunjung lewat `/status`, pemilik lewat halaman Pengaturan, dan lencana kecil di *footer*.

## Kenapa

Kode dibekukan 4 Januari, tetapi situsnya harus hidup sampai penjurian selesai. Tim perlu tahu lebih dulu daripada juri kalau ada yang mati.

## Alur

1. `checkHealth()` bertanya sekali ke basis data: apakah ia menjawab, apakah peran aplikasi bisa melewati RLS, dan bagaimana catatan AI-nya.
2. **Model AI** dinilai dari panggilan terakhir yang benar-benar terjadi. Setiap kali AI menjawab atau gagal, `recorded()` menulis satu baris hitungan, paling banyak satu per menit. Permintaan yang ditolak penjaga jatah kita sendiri tidak dicatat, karena AI-nya memang tidak dipanggil. Kegagalan yang lebih lama dari 15 menit tidak dihitung lagi. Keadaan yang sama menentukan kapan pengunjung baru dialihkan ke [Mode Tur](mode-tur.md). Kalau jatah untuk pengunjung sudah habis di semua model, itu yang dilaporkan.
3. **Pembayaran dan kurir** dibaca dari konfigurasi: `nyata` atau `simulasi`. Yang nyata pun selalu mode uji, dan layarnya mengatakan begitu. Penyedianya tidak dipanggil.
4. Kode jawabannya 503 hanya bila basis data mati atau pemisah antartoko tidak berlaku. AI yang terganggu dijawab 200 dengan `"status":"terbatas"`, karena aplikasinya masih bisa dibuka.
5. Jawaban 200 boleh disimpan jaringan Vercel selama 60 detik. Jadi seribu pengunjung dalam semenit tetap satu kueri. Jawaban 503 tidak disimpan.
6. Lencananya bertanya sesudah halaman tampil. Halaman depan tetap statis, dan sebelum ada jawaban lencananya hanya bertuliskan "Status layanan".

## Cara uji

`pnpm test:integration health` dan `pnpm test:unit status-layanan`. Untuk melihat halaman gangguannya, nyalakan aplikasi dengan port basis data yang salah, lalu buka `/status`.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa AI-nya tidak dicoba langsung?** Kuota gratis dihitung per permintaan. Monitor yang memanggil AI tiap lima menit menghabiskan 288 permintaan sehari. Jatah gratis model terbesar sekitar 500 menurut laporan pengguna, dan itu untuk semua pengunjung.
- **Lalu apa kelemahannya?** Kalau berjam-jam tidak ada pengunjung, keadaan yang tampil adalah keadaan saat terakhir dipakai. Karena itu jamnya ikut ditulis.
- **Bagaimana kalau Xendit mati?** Lencananya tidak tahu, karena penyedianya tidak dipanggil. Tagihan barunya pindah ke simulasi dan diberi label ([integrasi.md](integrasi.md)).
- **Apakah jawabannya membocorkan sesuatu?** Tidak ada kunci, alamat, nama model, atau pesan galat di dalamnya. Tesnya mencari semuanya di jawaban.
