# Panggung Demo dan Jejak

Berkas: `src/app/demo/`, `src/app/api/sim/messages/`, `src/app/api/sync/`, `src/agent/trace/`, `src/domain/demo/`, `src/ui/stage/`. Tes: `tests/integration/panggung.test.ts`, `tests/integration/rute-pesan.test.ts`, `tests/unit/mask.test.ts`, `tests/unit/panel-jejak.test.ts`.

## Apa

Satu layar dengan tiga panel: ponsel pelanggan, meja pemilik, dan Jejak. Pengunjung menulis sebagai pelanggan, lalu melihat apa yang dikerjakan agen dan alasannya. Di ponsel, ketiganya menjadi tab.

## Kenapa

Juri perlu melihat bahwa agen benar-benar bekerja, bukan memutar rekaman. Karena itu Jejak dibaca dari langkah yang tersimpan di basis data, dan daftar stok serta pesanan di bawah panggung ikut berubah saat agen bekerja.

## Alur

1. `POST /api/sim/messages` memeriksa asal, sesi, dan jatah pesan, menyimpan pesannya, lalu langsung menjawab. Agen mulai bekerja sesudah jawaban terkirim (`after()` di Next.js).
2. Layar bertanya ke `GET /api/sync` sekali saat dibuka, lalu terus-menerus selama agen bekerja. Server menahan jawabannya sampai ada yang berubah, paling lama 20 detik.
3. "Ada yang berubah" diketahui dari jumlah baris audit dan langkah agen. Keduanya hanya bisa bertambah.
4. `readStage` merakit semua isi layar dalam satu bentuk. Halaman pertama dan sinkronisasi memakai fungsi yang sama, jadi isinya tidak bisa berbeda.
5. `readTrace` menggabungkan panggilan *tool*, keputusan kebijakan, dan hasilnya menjadi satu kartu. Nama jalan dan nomor telepon disamarkan sebelum dikirim ke peramban, juga di tampilan teknis. Yang sudah tersimpan diambil dari data pelanggan, pesanannya, dan langkah agen. Yang baru diketik di chat dikenali dari bentuknya, misalnya "0812-…" atau "Jl. … No. 5". Cara kedua ini tidak sempurna: "Jalan Melati 5" tanpa "No." dan "Komplek Permata 12" masih tampil.

Layar yang tersembunyi tidak bertanya. Kalau sambungan putus, layar memberi tahu dan mencoba lagi. Kotak pesan langsung kosong saat dikirim, dan isinya kembali bila gagal. Bila gagal, tab Pelanggan juga dibuka lagi supaya sebabnya terbaca. Jejak mengikuti langkah terbaru selama ujungnya masih di layar, jadi pengunjung yang sedang membaca langkah lain tidak ditarik. Di ponsel itu juga berlaku selagi tabnya tertutup, jadi saat dibuka langkah terbarunya langsung terlihat.

## Cara uji

`pnpm test:integration panggung rute-pesan`, lalu `pnpm smoke` saat aplikasi berjalan.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak memakai WebSocket?** [Vercel mendukungnya](https://vercel.com/docs/functions/websockets), tetapi sambungan yang menganggur pun memakan jatah memori. Cara ini hanya menahan sambungan selagi agen bekerja, kabarnya tetap sampai dalam 1,5 detik, dan tidak perlu pustaka tambahan.
- **Kenapa layar berhenti bertanya saat agen selesai?** Permintaan yang ditahan memakan jatah memori Vercel. Satu tab yang terus bertanya menghabiskan jatah gratis sebulan dalam 7,5 hari.
- **Bagaimana kalau server mati selagi agen bekerja?** `/api/sync` melihat run yang ditinggal dan melanjutkannya ([siklus-agen.md](siklus-agen.md)).
- **Kenapa ada batas 20 pesan sehari per toko dan 40 per alamat IP?** Satu pesan memakan 5 sampai 8 permintaan AI, dan jatah gratisnya dipakai bersama semua pengunjung. Batas per IP mempersulit orang mengelak dengan membuat banyak toko, tetapi tidak mencegahnya, karena jaringan bisa diganti. Jadi cadangan untuk juri (M5) harus ada sebelum alamat produksi dibagikan. Batasnya konfigurasi, karena satu kampus bisa memakai satu alamat IP.
