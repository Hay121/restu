# 0018. Panduan tiga menit dan Mode Presentasi

**Status:** diusulkan 25 Desember 2026. Menunggu persetujuan tim.

## Konteks

PRD §7.5 meminta *chip* skenario bernomor dan tautan "Panduan 3 menit" di Panggung, serta Mode Presentasi untuk video demo (`?presentasi=1`). Dengan sembilan langkah, deretan *chip* memakan tiga baris di layar 1280 px dan mendorong panelnya ke bawah.

## Keputusan

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| *Chip* skenario | Semuanya berderet | Satu karcis untuk langkah berikutnya. Sisanya di dalam Panduan | Ketiga panelnya terlihat tanpa menggulung di layar 1280 × 800 |
| Tanda selesai | Tidak disebut | Dibaca dari catatan tokonya, misalnya diskon yang diputuskan atau tagihan yang lunas | Tetap benar bila layarnya dimuat ulang atau dibuka dari perangkat lain. Menekan tombolnya saja tidak memberi centang |
| Teks penjelas | Ditampilkan di Mode Presentasi | Dirakit dari Jejak yang sama. Satu kalimat untuk tiap *tool*, paling cepat berganti tiap 1,5 detik | Yang gagal, belum pasti, atau masih menunggu disebut begitu, dan langkah simulasi diberi "(simulasi)" |
| Pembuka di halaman depan | Angka BPS di video | Kalimat besarnya hanya tampil dengan `?presentasi=1`. Sejak 29 Desember angkanya juga ada di satu bagian pendek di bawah meja | Pengunjung biasa tetap melihat produknya lebih dulu, tetapi peninjau pertama tidak menemukan alasan kenapa Restu dibuat |

## Yang perlu diketahui

- Langkah 5 baru tercentang sesudah pemilik memutuskan pesan massalnya. Misi menagih yang tidak menemukan penerima tidak memberi centang.
- Langkah 4 dan 6 dikenali dari pelanggannya, dan langkah 9 dari tombol Jeda. Jadi pesan lain dari pelanggan yang sama ikut mencentangnya.
- Tanpa AI, satu giliran hanya 0,6 detik, jadi sebagian teks penjelas terlewat. Untuk merekam tanpa AI, naikkan `LLM_FAKE_TURN_MS` menjadi 1500.
- *Tool* baru wajib punya kalimatnya sendiri. Tes `mode-presentasi` gagal bila ada yang belum.
