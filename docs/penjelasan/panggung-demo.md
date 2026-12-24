# Panggung Demo dan Jejak

Berkas: `src/app/demo/`, `src/app/api/sim/messages/`, `src/app/api/sync/`, `src/agent/trace/`, `src/domain/demo/`, `src/ui/stage/`. Tes: `tests/integration/panggung.test.ts`, `tests/integration/rute-pesan.test.ts`, `tests/unit/mask.test.ts`, `tests/unit/panel-jejak.test.ts`.

## Apa

Satu layar dengan tiga panel: ponsel pelanggan, Meja pemilik, dan Jejak. Pengunjung menulis sebagai pelanggan, lalu melihat apa yang dikerjakan agen dan alasannya. Di ponsel, ketiganya menjadi tab.

## Kenapa

Juri perlu melihat bahwa agen benar-benar bekerja, bukan memutar rekaman. Karena itu Jejak dibaca dari langkah yang tersimpan di basis data, dan daftar stok serta pesanan di bawah panggung ikut berubah saat agen bekerja. Tanpa kunci AI, langkah dan jawabannya dari naskah, dan layarnya mengatakan begitu. Harga, stok, dan pesanannya tetap dihitung sungguhan.

## Alur

1. `POST /api/sim/messages` memeriksa asal permintaan (harus situs sendiri), sesi, dan jatah pesan. Pesannya lalu disimpan dan peramban langsung dijawab. Agen mulai bekerja sesudah jawaban terkirim (`after()` di Next.js).
2. Layar bertanya ke `GET /api/sync` sekali saat dibuka, lalu terus-menerus selama agen bekerja. Server menahan jawabannya sampai ada yang berubah, paling lama 20 detik. Tokonya dibaca dari *cookie* bertanda tangan, bukan dari alamat permintaannya, jadi id pelanggan toko lain ditolak (404).
3. "Ada yang berubah" diketahui dari jumlah baris audit dan langkah agen. Keduanya hanya bisa bertambah.
4. `readStage` merakit semua isi layar dalam satu bentuk. Halaman pertama dan sinkronisasi memakai fungsi yang sama, jadi isinya tidak bisa berbeda.
5. `readTrace` menggabungkan panggilan *tool*, keputusan kebijakan, dan hasilnya menjadi satu kartu. Di Jejak, nama jalan dan nomor telepon disamarkan sebelum dikirim ke peramban, juga di tampilan teknis. Yang sudah tersimpan diambil dari data pelanggan, pesanannya, dan langkah agen. Yang baru diketik di chat dikenali dari bentuknya, misalnya "0812-…" atau "Jl. … No. 5". Cara kedua ini tidak sempurna, misalnya "Komplek Permata 12" masih tampil. Chat di ponsel pelanggan tidak disamarkan.

Layar yang tersembunyi tidak bertanya. Kalau sambungan putus, layar memberi tahu dan mencoba lagi. Jejak mengikuti langkah terbaru selama ujungnya masih di layar, jadi pengunjung yang membaca langkah lain tidak ditarik, kecuali saat ada run baru.

## Cara uji

`pnpm test:integration panggung rute-pesan`, lalu `pnpm smoke` saat aplikasi berjalan.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak memakai WebSocket?** [Vercel mendukungnya](https://vercel.com/docs/functions/websockets), tetapi sambungan yang menganggur pun memakan jatah memori. Cara ini hanya menahan sambungan selagi agen bekerja, memeriksa kabar baru tiap 0,4 detik, dan tidak perlu pustaka tambahan.
- **Kenapa layar berhenti bertanya saat agen selesai?** Permintaan yang ditahan memakan jatah memori Vercel. Satu tab yang terus bertanya menghabiskan jatah gratis sebulan dalam 7,5 hari.
- **Bagaimana kalau server mati selagi agen bekerja?** `/api/sync` melanjutkan run yang ditinggal, yaitu yang kunci 90 detiknya sudah habis. Kunci itu hanya bisa dipegang satu pekerja, jadi dua tab tidak membuat balasan dobel ([siklus-agen.md](siklus-agen.md)).
- **Bagaimana kalau "Bayar sekarang" ditekan dua kali?** Pesanannya lunas satu kali dan stoknya berkurang satu kali ([pembayaran.md](pembayaran.md)).
- **Kenapa ada batas 20 pesan sehari per toko dan 40 per alamat IP?** Satu pesan memakan 5 sampai 8 permintaan AI, dan jatah gratisnya dipakai bersama semua pengunjung. Batas per IP mempersulit orang mengelak dengan membuat banyak toko, tetapi tidak mencegahnya, karena jaringan bisa diganti. Jadi cadangan untuk juri (M5) harus ada sebelum alamat produksi dibagikan. Batasnya konfigurasi, karena satu kampus bisa memakai satu alamat IP.
