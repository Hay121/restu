# Halaman depan dan bukti versi

Berkas: `src/app/page.tsx`, `src/app/opengraph-image.tsx`, `src/app/tertunda/page.tsx`, `src/lib/demo-video.ts`, `src/ui/`, `next.config.ts`. Tes: `halaman-depan`, `video-demo`, dan `gambar-pratinjau` di `tests/unit/`, dan `scripts/smoke.ts`.

## Apa

Halaman depan menjelaskan Restu dan punya satu tombol, **Coba demo**. Tombol itu membuat toko untuk pengunjung, atau membuka lagi toko yang masih ia punya ([sesi-sandbox.md](sesi-sandbox.md)). Sesudah itu Panggung Demo terbuka ([panggung-demo.md](panggung-demo.md)).

Kalau `DEMO_VIDEO_URL` diisi, di sampingnya ada sampul video demo. Pemutar YouTube baru dimuat sesudah sampulnya ditekan, jadi pengunjung lain tidak menunggu dan tidak menghubungi YouTube. Tanpa JavaScript, sampulnya tetap tautan biasa.

## Kenapa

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

- **Bagaimana kami tahu ini bukan data tempelan?** Di Panggung Demo, umur pesanan dihitung dari saat tokomu dibuat, dan kode tokonya berbeda untuk tiap pengunjung. Mengubah satu baris di basis data mengubah isinya. Tiga contoh di halaman depan memang ditulis tetap di kode.
- **Apakah semua janji di halaman depan sudah jalan?** Ya, dengan pembayaran dan kurir simulasi. Uji asap mencoba di aplikasi yang berjalan: agen membalas, membuat tagihan, dan berhenti di Kartu Restu untuk diskon besar. Pemesanan kurir dan pengembalian uang diuji di `tests/integration/kurir.test.ts` dan `refund.test.ts`. Xendit dan Biteship yang asli belum pernah dicoba.
- **Kenapa video dari Google Drive tidak diputar di halaman?** Cara menyematkannya tidak ada di dokumentasi resmi Google, dan sebagian orang melaporkan sematannya ditolak. Tautannya dibuka di Drive.
- **Apa arti lencana di *footer*?** Keadaan layanan saat ini, dari [`/api/health`](status-layanan.md). Lencananya bertanya sesudah halaman tampil, jadi halaman depan tidak menunggunya.
