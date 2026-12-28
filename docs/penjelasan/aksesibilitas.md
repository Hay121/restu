# Aksesibilitas

Berkas: komponen di `src/ui`, dan aturan `scroll-padding` di `src/app/globals.css`. Tes: `tests/e2e/jalur-emas.spec.ts` memutuskan satu Kartu Restu hanya dengan papan ketik.

## Yang diperiksa

Setiap layar dibuka di Edge pada lebar 1280 px dan 360 px, lalu diperiksa axe-core 4 dengan aturan WCAG 2.2 A dan AA beserta anjuran umumnya. Skripnya dijalankan di komputer pengembangan dan tidak ikut di repositori. Dengan rupa yang sekarang hasilnya bersih, 28 Desember 2026.

| Kelompok | Layar dan keadaannya |
|---|---|
| Umum | Halaman depan, halaman depan dengan pembuka presentasi, Mode Tur, status layanan, halaman tertunda, alamat yang tidak ada, dan halaman bayar |
| Konsol | Semua halaman di menu, ditambah satu rincian pesanan, percakapan, pelanggan, dan Jejak |
| Panggung Demo | Toko baru, Panduan terbuka, agen bekerja, Kartu Restu menunggu, mengubah diskon, dan menolak |

Yang juga dicoba:

- **Huruf yang dibesarkan.** Setelan huruf peramban 20, 24, dan 32 px (dua kali biasa) di lebar 390 dan 1280 px. Tidak ada teks yang terpotong atau bertumpuk.
- **Layar yang pendek.** Tinggi yang tersisa di ponsel dan laptop biasanya hanya kira-kira 660 px, jadi ukuran itu yang dipakai tes jalur emas.
- **Papan ketik di bawah bilah yang menempel.** Yang difokus tidak pernah tertutup bilah atas, navigasi bawah, atau tombol kartu, karena `scroll-padding` menyisakan tempat untuk ketiganya.
- **Di situs produksi**, 28 Desember 2026: lima belas halaman dan semua keadaan Kartu Restu, di kedua lebar. Lighthouse memberi 100 untuk halaman depan dan `/status`; layar konsol tidak bisa dibukanya karena perlu sesi.
- **Satu laporan axe yang keliru.** Panel tengah Mode Tur disebut tidak terjangkau papan ketik, karena axe menganggap semua isi `fieldset` yang dimatikan ikut mati. Di peramban, tombol Tab tetap sampai ke sana.
- **Tanpa gerak.** Dengan `prefers-reduced-motion`, capnya langsung tampak dan tidak ada yang bergerak sendiri.

## Yang belum

Pembaca layar belum pernah dicoba. Di ponsel sungguhan aplikasinya sudah dicoba satu orang, tetapi sebelum rupanya diganti.
