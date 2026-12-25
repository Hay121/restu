# Aksesibilitas

Berkas: komponen di `src/ui`, terutama `src/ui/stage`, `src/ui/console`, dan `src/ui/trace`. Tes: `tests/e2e/jalur-emas.spec.ts` memutuskan satu Kartu Restu hanya dengan papan ketik.

## Yang diperiksa

Setiap layar dibuka di Edge pada lebar 1280 px dan 360 px, lalu diperiksa axe-core 4 dengan aturan WCAG 2.2 A dan AA beserta anjuran umumnya. Skripnya dijalankan di komputer pengembangan dan tidak ikut di repositori.

| Kelompok | Layar dan keadaannya |
|---|---|
| Umum | Halaman depan, halaman depan dengan pembuka presentasi, Mode Tur, status layanan, halaman tertunda, alamat yang tidak ada, dan halaman bayar |
| Konsol | Semua halaman di menu, ditambah satu rincian pesanan, percakapan, pelanggan, dan Jejak |
| Panggung Demo | Toko baru, Panduan terbuka, agen bekerja, Kartu Restu menunggu, mengubah diskon, dan menolak |

## Dua alarm palsu

- **Panel Meja pemilik di `/tur` dilaporkan tidak bisa difokus.** Panelnya bisa difokus dan digulung dengan papan ketik. Alat ini salah menilai karena panelnya berada di dalam `fieldset` yang dimatikan.
- **Baris di Pesanan, Jejak, dan Pelanggan dilaporkan terlalu kecil di 360 px.** Yang terhitung hanya bagian yang tidak tertutup navigasi bawah. Begitu digulung, ukurannya penuh.

## Yang belum

Lighthouse (PRD §7.8 meminta ≥ 95), pembaca layar, dan ponsel sungguhan belum pernah dicoba.
