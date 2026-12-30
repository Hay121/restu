# Halaman depan dan bukti versi

Berkas: `src/app/page.tsx`, `src/ui/landing/`, `src/app/opengraph-image.tsx`, `src/app/tertunda/page.tsx`, `src/lib/demo-video.ts`, `src/ui/`, `next.config.ts`. Tes: `halaman-depan`, `video-demo`, dan `gambar-pratinjau` di `tests/unit/`, dan `scripts/smoke.ts`.

## Apa

Halaman depan menjelaskan Restu lewat satu permintaan yang bisa dimainkan: Dimas minta diskon 20%. Pengunjung menggeser mistarnya, menekan **Setujui** atau **Tolak**, lalu melihat capnya, balasan di ponsel Dimas, dan baris barunya di Jejak. Semuanya berjalan di peramban tanpa memanggil server, dan totalnya dihitung `applyDiscount`, fungsi yang juga dipakai server untuk pesanan sungguhan.

Di bawah mejanya ada dua bagian pendek, masing-masing menjawab satu pertanyaan dengan gambar:

- **Kenapa ini penting** (`chores.tsx`): dua belas pekerjaan untuk satu pesanan, yang tercoret satu per satu saat halamannya digulung. Satu angka menyertainya, 94,76% usaha *e-commerce* memakai aplikasi pesan, dan sumbernya ditautkan: BPS, *Statistik E-Commerce 2024*.
- **Apa bedanya** (`three-answers.tsx`): permintaan diskon yang sama dijawab balasan otomatis, AI tanpa batas, dan Restu. Jumlah rupiahnya dihitung `applyDiscount`.

Tombol **Coba demo** membuat toko untuk pengunjung, atau membuka lagi toko yang masih ia punya ([sesi-sandbox.md](sesi-sandbox.md)). Sesudah itu Panggung Demo terbuka ([panggung-demo.md](panggung-demo.md)).

Kalau `DEMO_VIDEO_URL` diisi, di bawah mejanya ada sampul video demo. Pemutar YouTube baru dimuat sesudah sampulnya ditekan, jadi pengunjung lain tidak menunggu dan tidak menghubungi YouTube. Tanpa JavaScript, sampulnya tetap tautan biasa.

## Kenapa

- Orang lebih cepat paham dengan memutuskan sendiri daripada membaca penjelasannya. Contohnya tidak memakai jatah AI.
- Alasan dan bedanya digambar, bukan diceritakan. Kedua bagiannya terbaca sekilas sambil menggulung ([ADR 0022](../adr/0022-demo-tiga-babak.md)).
- Halaman depan dibuat statis saat *build*, jadi tetap tampil walau basis data mati.
- Saat tautannya dibagikan di WhatsApp atau Telegram, yang tampil gambar pratinjau, bukan alamat telanjang. Gambarnya dibuat Next saat *build* dari `opengraph-image.tsx`, tanpa mengunduh fon.
- *Footer* menampilkan *commit* dan waktu *build*. Panitia bisa mencocokkannya dengan repositori.

## Keadaan halaman

Halaman depan selalu tampil sama. Tabel ini tentang `/demo` dan tombol **Coba demo**.

| Keadaan | Yang tampil |
|---|---|
| Memuat | Kerangka halaman, dikirim sebelum basis data menjawab |
| Belum punya toko, atau masa berlaku tokonya sudah habis | Penjelasan dan tombol **Coba demo** |
| Basis data tidak menjawab saat `/demo` dibuka | Pesan galat dan tombol **Coba lagi** |
| Jatah toko habis (bawaannya 5 toko baru per jam untuk satu alamat IP) | `/tertunda?alasan=batas` |
| Toko baru gagal dibuat, misalnya karena basis data mati | `/tertunda?alasan=gangguan` |
| *Layout* yang membungkus semua halaman gagal | Pesan yang sama dari `global-error.tsx`, tanpa *footer* |
| Kode Juri salah, atau terlalu banyak kode yang salah | `/tertunda?alasan=kode` dengan kolomnya lagi, atau `kode-batas` |

Halaman galat, `/tertunda`, dan `/status` juga menautkan video demo bila `DEMO_VIDEO_URL` diisi. Jadi saat basis datanya mati pun, orang yang datang dari poster masih bisa melihat Restu bekerja.

## Cara uji

Jalankan `pnpm build`, `pnpm start`, lalu `pnpm smoke` di terminal lain. Uji asap menekan **Coba demo** dua kali sebagai dua pengunjung, memastikan tokonya berbeda, lalu menjalankan skenario 1 sampai tagihannya lunas. CI melakukan hal yang sama untuk setiap *pull request*.

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kami tahu ini bukan data tempelan?** Di Panggung Demo, umur pesanan dihitung dari saat tokomu dibuat, dan kode tokonya berbeda untuk tiap pengunjung. Mengubah satu baris di basis data mengubah isinya. Contoh di halaman depan memang ditulis tetap, di `src/ui/landing/story.ts`. Tes `halaman-depan` memastikan pesan, harga, modal, dan batasnya sama dengan toko demo.
- **Apakah semua janji di halaman depan sudah jalan?** Ya, dengan pembayaran dan kurir simulasi. Uji asap mencoba di aplikasi yang berjalan: agen membalas, membuat tagihan, dan berhenti di Kartu Restu untuk diskon besar. Pemesanan kurir dan pengembalian uang diuji di `tests/integration/kurir.test.ts` dan `refund.test.ts`. Xendit dan Biteship sudah dicoba dalam mode uji dari laptop, tetapi situs demonya memakai simulasi.
- **Dari mana dua belas pekerjaannya?** Dari PRD §3.3, urutan satu pesanan yang dikerjakan dengan tangan. Berapa menit lamanya tidak ditulis, karena belum diukur ke penjual sungguhan.
- **Alat mana yang dimaksud di perbandingannya?** Tidak ada. Itu contoh untuk menjelaskan bedanya, dan ditulis begitu di bawahnya. Menyebut nama produk lain perlu bukti yang bisa berubah kapan saja.
- **Bagaimana kalau perambannya tidak mendukung coretan yang mengikuti gulungan?** Daftarnya langsung tampil tercoret, begitu juga bila pengunjung mengurangi gerak.
- **Kenapa video dari Google Drive tidak diputar di halaman?** Cara menyematkannya tidak ada di dokumentasi resmi Google, dan sebagian orang melaporkan sematannya ditolak. Tautannya dibuka di Drive.
- **Apa arti lencana di *footer*?** Keadaan layanan saat ini, dari [`/api/health`](status-layanan.md). Lencananya bertanya sesudah halaman tampil, jadi halaman depan tidak menunggunya.
