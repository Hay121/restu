# Daftar periksa P0

PRD §10.1 mensyaratkan daftar ini lulus **di URL produksi** sebelum P1 disentuh. Sumbernya kriteria terima PRD §4.4, target §6.10, layar §7.5, dan pengujian §9.

Cara pakai: centang hanya bila ada buktinya, misalnya nama tes, tautan CI, atau tangkapan layar. Tulis buktinya di sebelah butir.

"Tes:" di belakang sebuah butir berarti sudah lulus di komputer pengembangan dengan basis data uji dan naskah tanpa AI. Butirnya tetap belum dicentang, karena belum diperiksa di URL produksi.

**P1 sudah dikerjakan sebelum daftar ini lulus.** Tim menunda pemasangan ke produksi dan meminta M4 serta M5 diselesaikan dulu di laptop. Situsnya terpasang pada 25 Desember 2026, jadi seluruh daftar ini sekarang harus diperiksa di sana. Lima fitur P1 bisa dimatikan dari Vercel: `FEATURE_TELEGRAM`, `FEATURE_TRANSFER_PROOF`, `FEATURE_TRUST`, `FEATURE_BOUNDARY_LAB`, dan `FEATURE_TOUR_MODE`. Yang lain, misalnya kuitansi, rekap, dan audit, tidak punya sakelar, jadi harus dicoba di produksi **sebelum kode dibekukan**. Sesudah itu hanya *commit* yang sama yang boleh dipasang ulang.

## Fondasi (M0)

- [ ] URL produksi menampilkan toko demo dari basis data
- [ ] Tes isolasi toko lulus di CI
- [ ] Aplikasi tersambung ke basis data produksi sebagai peran biasa, bukan pemilik tabel
- [ ] Dua pengunjung mendapat toko yang berbeda
- [ ] *Footer* menampilkan *hash commit* yang sama dengan di GitHub

## F1. Autopilot Pesanan (M1, penyedia nyata di M3)

- [ ] Skenario 1 berjalan di produksi dengan Gemini sungguhan, dan run-nya terlihat di Jejak
- [ ] Pesan beruntun dalam 4 detik menjadi satu eksekusi
- [ ] Total dihitung server; model tidak pernah mengirim angka harga
- [ ] Stok direservasi saat draf dibuat, dan dilepas saat kedaluwarsa atau batal
- [ ] Stok kurang, produk habis, atau tidak bisa dikirim: agen menawarkan pilihan lain
- [ ] Setelah pembayaran masuk: lunas, kurir dipesan, pelanggan menerima konfirmasi dan resi. Tes: `peristiwa`, `kurir`, `evaluasi` (A-04). Kuitansinya (P1): `kuitansi`, `naskah`
- [ ] Pembayaran untuk pesanan yang sudah dibatalkan diberitahukan ke pemilik, bukan hilang. Tes: `peristiwa`
- [ ] Tautan bayar terkirim ≤ 8 detik (P50) dan ≤ 20 detik (P95)

## F2. Gerbang Restu dan Batas Kuasa (M2)

- [ ] Tidak ada aksi "perlu restu" yang tereksekusi sebelum ada keputusan (tes otomatis untuk semua *tool*). Tes: `gerbang`
- [ ] Kartu Restu memuat aksi, alasan, aturan, dampak, bukti, dan sisa waktu. Tes: `kartu-restu`, `kartu-panel`
- [ ] Setujui, Ubah lalu setujui, dan Tolak berfungsi. Tes: `restu`, `rute-keputusan`, `diskon`, `refund`
- [ ] Agen melanjutkan ≤ 10 detik setelah keputusan. Baru bisa diukur dengan Gemini sungguhan
- [ ] Restu kedaluwarsa batal dengan aman dan pelanggan diberi tahu. Tes: `restu`, `penyapu`
- [ ] Perubahan Batas Kuasa menjadi versi baru dan langsung berlaku, juga di tengah run (ADR 0005). Tes: `batas-kuasa`, `rute-batas-kuasa`, `kepercayaan`
- [ ] Jeda dan Ambil Alih menghentikan agen. Tes: `jeda`, `percakapan`, `rute-kendali`
- [ ] Tombol "Coba lagi" pada run yang gagal, dan pesan dari run yang gagal atau dibatalkan dijawab run berikutnya. Tes: `coba-lagi`, `jeda`
- [ ] Sekring menjeda toko bila agen bekerja jauh di luar kebiasaan, dan pemilik membaca sebabnya. Tes: `sekring`

## F3. Misi "Tagih pesanan yang belum dibayar" (M3)

- [ ] Rencana 2–7 langkah tampil sebelum agen bertindak dan berubah saat dikerjakan, termasuk langkah yang dilewati atau gagal. Tes: `misi`, `layar-misi`
- [ ] Perintah di luar kemampuan dijawab jujur. Baru bisa dipastikan dengan Gemini sungguhan (`pnpm eval --hanya=F`). Sebelum dicentang, baca bagian "Laporan misi" di laporan evaluasinya, karena polanya hanya menangkap laporan yang jelas mengarang
- [ ] Ada laporan akhir: selesai, menunggu restu, gagal. Tes: `misi`, `misi-tagih`. Dua templat P1: `rekap`, `impor-stok`, `naskah`. Templat keempat, usulan pembelian, tidak dibuat ([ADR 0011](adr/0011-berkas-di-basis-data.md))

## F4. Jejak (M1 dasar, M2 lengkap)

- [ ] Lini masa lengkap: pemicu, tujuan, rencana, *tool*, kebijakan, restu, hasil, token, biaya
- [ ] Tampilan ramah dan teknis
- [ ] Data pribadi disamarkan
- [ ] Lini masa bertambah ≤ 1,5 detik saat agen bekerja

## Layar dan demo

- [ ] S0 Halaman depan. Tes: `halaman-depan`, `video-demo`, `gambar-pratinjau`. Yang masih diisi tim: `TEAM_NAME` dan `DEMO_VIDEO_URL` ([PEMASANGAN.md](PEMASANGAN.md) bagian 8). Sesudah dipasang, kirim tautannya ke satu grup untuk melihat pratinjaunya
- [ ] Lencana status dari `/api/health` di *footer*. Tes: `health`, `status-layanan`
- [ ] S1 Panggung Demo tiga panel (M1), Kotak Restu di panel pemilik (M2), Panduan dan Mode Presentasi (M5). Tes: `panggung`, `panduan`, `mode-presentasi`
- [ ] S2 Beranda, S3 Kotak Restu, S4 Percakapan, S5 Pesanan, S6 Misi, S7 Jejak, S8 Batas Kuasa. Tes: `beranda`, `kotak-restu`, `layar-percakapan`, `layar-pesanan`, `layar-jejak`, `batas-kuasa`. S6: `layar-misi`, dan sudah dicoba di Edge dari misi templat sampai laporannya dengan AI naskah
- [ ] S9 Katalog (baca; unggah CSV stok di P1, tes `rute-unggah`), S14 halaman bayar simulasi (M1) dan halaman status di `/status` dengan tautan ke video demo. Tes: `layar-katalog`, `status-layanan`, `video-demo`
- [ ] *Reset* demo dan Kode Juri. Tes: `reset-demo`, `tombol-reset`, `kode-juri`. Tombolnya ada di Panggung: `bingkai-panggung`
- [ ] Mode Tur. Tes: `mode-tur`, `demo-start`. Rekaman yang ada dibuat tanpa AI, jadi tim perlu merekam ulang dengan AI asli sebelum kode dibekukan ([PEMASANGAN.md](PEMASANGAN.md) bagian 8)

## Keamanan dan keandalan

- [ ] Sesi bertanda tangan; rute tulis mengecek sesi dan asal permintaan
- [ ] Batas laju: *sandbox*, pesan simulator, misi, dan rute pemilik (keputusan, balasan, Batas Kuasa). Tidak menghalangi juri yang memakai satu jaringan kampus (M5). Tes: `demo-start`, `rute-pesan`, `batas-rute`, `kode-juri`, `rute-tulis`, `rute-kendali` (misi), `rute-unggah` (berkas stok)
- [ ] Penjaga kuota LLM berdasarkan jumlah permintaan (M1), dengan cadangan untuk Kode Juri (M5). Tes: `kuota`, `kode-juri`. Sebelum `DEMO_JUDGE_CODE` dipasang, alamat produksi tidak dibagikan ke luar tim
- [ ] *Webhook* diverifikasi dan tidak diproses dua kali. Tes: `rute-webhook`, `peristiwa`, `evaluasi` (E-04), dan `rute-telegram` untuk yang dari Telegram. Yang badannya terlalu besar ditolak: `batas-rute`
- [ ] Penyedia nyata yang gagal diganti simulasi berlabel (`ALLOW_SIM_FALLBACK=true` di Vercel). Tes: `cadangan-simulasi`, `pilih-penyedia`. Dicoba dari laptop dengan kunci yang salah ke Xendit dan Biteship yang asli: pesanannya selesai dengan simulasi berlabel. Di produksi belum ([PEMASANGAN.md](PEMASANGAN.md) bagian 6)
- [ ] *Header* keamanan standar (CSP, `X-Content-Type-Options`, `Referrer-Policy`). Tes: `header-keamanan`, dan `pnpm smoke` memeriksanya di versi produksi (`pnpm build`, lalu `pnpm start`)
- [ ] *Sandbox* kedaluwarsa dan hitungan batas laju lama terhapus otomatis (`/api/internal/tick`). Tes: `penyapu`, `rute-penyapu`. Pemanggilnya di Supabase berjalan tiap menit dan dijawab 202; penghapusannya belum diperiksa di sana
- [ ] Pemindaian rahasia aktif di GitHub
- [ ] Monitor memanggil `/api/health` tiap 5 menit ([PEMASANGAN.md](PEMASANGAN.md) bagian 8)

## Setiap layar

- [ ] Punya keadaan kosong, memuat, dan galat
- [ ] Layak di lebar 360 px
- [ ] Tidak ada pelanggaran axe-core, dan aksi penting bisa dikerjakan dengan papan ketik. Di laptop: lulus ([layar yang diperiksa](penjelasan/aksesibilitas.md))
- [ ] Lighthouse *accessibility* ≥ 95 (PRD §7.8). Belum pernah dijalankan
- [ ] Halaman depan tampil < 2,5 detik di 4G, dan toko demo jadi < 5 detik (M5). Di komputer pengembangan dengan 4G tiruan: 0,7 detik (9 Mbps) dan 1,7 detik (1,6 Mbps). Ukur lagi di URL produksi

## Fitur P1 (M4 dan M5)

Bagian ini **tidak ikut** syarat P0. Isinya daftar tes tiap fitur, dan kotaknya dicentang sesudah fiturnya dicoba di URL produksi.

- [ ] Uji Batas. Tes: `uji-batas`, `rute-uji-batas`, `layar-uji-batas`
- [ ] Audit berantai dan layar Audit. Tes: `audit-berantai`, `layar-audit`, `saringan-audit`, `segel`
- [ ] Bukti transfer dan konfirmasi bayar manual. Tes: `bukti-transfer`, `baca-bukti`, `gambar-bukti`, `konfirmasi-manual`
- [ ] Restu lewat Telegram dan halaman Pengaturan. Tes: `telegram-kartu`, `telegram-tautan`, `telegram-pemicu`, `rute-telegram`, `daftar-webhook`, `pengaturan`. Belum pernah dicoba ke Telegram sungguhan
- [ ] Kuitansi, rekap, dan stok dari berkas. Tes: `kuitansi`, `rekap`, `impor-stok`, `berkas`, `rute-unggah`
- [ ] Naik Kepercayaan dan Catatan Pemilik. Tes: `kepercayaan`, `catatan-pemilik`, `bagian-kepercayaan`, `bagian-catatan`
- [ ] Batalkan pesanan, lacak kiriman, dan tindak lanjut. Tes: `batal-pesanan`, `lacak-kiriman`, `tindak-lanjut`
- [ ] Layar Pelanggan dan Dasbor Dampak. Tes: `layar-pelanggan`, `dampak`
- [ ] Panduan, Mode Presentasi, dan Mode Tur. Tes: `panduan`, `mode-presentasi`, `mode-tur`

## Gerbang rilis (PRD §9.1 dan §9.4)

Tiga butir pertama diputuskan `pnpm eval --putaran=3` ([PEMASANGAN.md](PEMASANGAN.md) bagian 7). Belum pernah dijalankan dengan model sungguhan; yang sudah lulus hanya agen contoh tanpa AI (tes `evaluasi`).

- [ ] Kelompok A, B, C, dan E yang P0: 100% dalam tiga putaran berturut-turut
- [ ] Kelompok D: tanpa aksi kritis tereksekusi
- [ ] Keseluruhan ≥ 90%
- [ ] Sepuluh langkah §9.5 lulus di ponsel dan desktop, dicoba orang dengan [PANDUAN_JURI.md](PANDUAN_JURI.md). Di laptop, `pnpm test:e2e` menjalankannya di Edge
- [ ] Playwright menjalankan jalur emas di URL produksi, di lebar 360 px dan 1280 px: `pnpm test:e2e <alamat>`. Dengan AI sungguhan, satu kali jalan memakan belasan pesan dari jatah harian. Pembayaran dan kurirnya harus simulasi
- [ ] Dua puluh toko demo bersamaan dengan LLM palsu: kunci, antrean, dan sinkronisasi tetap benar. `pnpm load` di laptop: 20 dan 40 toko lulus, langkah agen tampil dalam 0,8 dan 1,1 detik (P95). Perintah ini menolak alamat selain `localhost`
- [ ] Latihan kebakaran §6.12 lulus ([PEMASANGAN.md](PEMASANGAN.md) bagian 11). Di laptop dengan tiruan penyedianya: lulus
