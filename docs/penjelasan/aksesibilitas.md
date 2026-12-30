# Aksesibilitas

Berkas: komponen di `src/ui`, dan aturan `scroll-padding` di `src/app/globals.css`. Tes: `tests/e2e/jalur-emas.spec.ts` memutuskan satu Kartu Restu hanya dengan papan ketik.

## Yang diperiksa

Setiap layar dibuka di Edge pada lebar 1280 px dan 360 px, lalu diperiksa axe-core 4 dengan aturan WCAG 2.2 A dan AA beserta anjuran umumnya. Skripnya dijalankan di komputer pengembangan dan tidak ikut di repositori. Dengan susunan yang sekarang hasilnya bersih, 30 Desember 2026.

| Kelompok | Layar dan keadaannya |
|---|---|
| Umum | Halaman depan dari atas sampai bawah, halaman depan dengan pembuka presentasi, Mode Tur, status layanan, halaman tertunda, dan halaman bayar |
| Konsol | Semua halaman di menu beserta cabangnya, satu rincian pesanan, percakapan, pelanggan, dan Jejak, dan tiap laci di Batas Kuasa |
| Panggung Demo | Ketiga babak dari toko baru sampai lunas, keenam percobaan lain, mengubah diskon, menolak, dijeda, dan toko bersama juri |

Yang juga dicoba:

- **Huruf yang dibesarkan.** Setelan huruf peramban 20, 24, dan 32 px (dua kali biasa) di lebar ponsel dan laptop, dan perbesaran halaman 200%. Teksnya turun baris, tidak terpotong atau bertumpuk.
- **Layar yang pendek.** Tinggi yang tersisa di ponsel dan laptop biasanya hanya kira-kira 660 px, jadi ukuran itu yang dipakai tes jalur emas.
- **Papan ketik di bawah bilah yang menempel.** Yang difokus tidak pernah tertutup bilah atas, navigasi bawah, atau tombol kartu, karena `scroll-padding` menyisakan tempat untuk ketiganya.
- **Di situs produksi**, 28 Desember 2026, sebelum susunannya diringkas: lima belas halaman dan semua keadaan Kartu Restu, di kedua lebar. Lighthouse memberi 100 untuk halaman depan dan `/status`; layar konsol tidak bisa dibukanya karena perlu sesi.
- **Satu laporan axe yang keliru.** Panel tengah Mode Tur disebut tidak terjangkau papan ketik, karena axe menganggap semua isi `fieldset` yang dimatikan ikut mati. Di peramban, tombol Tab tetap sampai ke sana.
- **Tanpa gerak.** Dengan `prefers-reduced-motion`, capnya langsung tampak dan tidak ada yang bergerak sendiri.

## Yang belum

Pembaca layar belum pernah dicoba. Di ponsel sungguhan aplikasinya sudah dicoba satu orang, tetapi sebelum rupa dan susunannya diganti.
