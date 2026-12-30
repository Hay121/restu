# Daftar periksa P0

PRD §10.1 mensyaratkan daftar ini lulus **di URL produksi** sebelum P1 disentuh. Sumbernya kriteria terima PRD §4.4, target §6.10, layar §7.5, dan pengujian §9.

Cara pakai: centang hanya bila ada buktinya, misalnya nama tes, tautan CI, atau tangkapan layar. Tulis buktinya di sebelah butir.

"Tes:" di belakang sebuah butir berarti sudah lulus di komputer pengembangan dengan basis data uji dan naskah tanpa AI. Itu saja belum cukup untuk mencentangnya.

"**Produksi:**" adalah bukti dari `https://restu-agen.vercel.app`, dengan Gemini sungguhan. Diperiksa pada 25 Desember 2026 di versi `b4dc2a6`, lalu dilanjutkan dengan rupa baru pada 28 Desember 2026 di versi `75f51a0` dan 29 Desember 2026 di versi `8c8c215` dan `ba624d7`. Bukti dari dua putaran terakhir ditulis dengan tanggalnya. "**Belum:**" menyebut apa yang masih kurang.

**P1 sudah dikerjakan sebelum daftar ini lulus.** Tim menunda pemasangan ke produksi dan meminta M4 serta M5 diselesaikan dulu di laptop. Situsnya terpasang pada 25 Desember 2026, jadi seluruh daftar ini sekarang harus diperiksa di sana. Lima fitur P1 bisa dimatikan dari Vercel: `FEATURE_TELEGRAM`, `FEATURE_TRANSFER_PROOF`, `FEATURE_TRUST`, `FEATURE_BOUNDARY_LAB`, dan `FEATURE_TOUR_MODE`. Yang lain, misalnya kuitansi, rekap, dan audit, tidak punya sakelar, jadi harus dicoba di produksi **sebelum kode dibekukan**. Sesudah itu hanya *commit* yang sama yang boleh dipasang ulang.

## Fondasi (M0)

- [x] URL produksi menampilkan toko demo dari basis data. **Produksi:** 21 halaman dibuka di toko demo baru, isinya dari Supabase
- [x] Tes isolasi toko lulus di CI. **Produksi:** [CI `b4dc2a6`](https://github.com/Hay121/restu/actions/runs/51801915176) lulus. Di situsnya, toko A mendapat 404 saat membaca atau menulis pelanggan toko B
- [x] Aplikasi tersambung ke basis data produksi sebagai peran biasa, bukan pemilik tabel. **Produksi:** perannya `restu_app`, tidak memiliki satu tabel pun. Semua tabel milik toko memakai RLS dan `FORCE`
- [x] Dua pengunjung mendapat toko yang berbeda. **Produksi:** dibuka bersamaan, tokonya berbeda
- [x] *Footer* menampilkan *hash commit* yang sama dengan di GitHub. **Produksi:** `b4dc2a6`, pada 28 Desember `75f51a0`, dan pada 29 Desember `8c8c215`, `ba624d7`, lalu `fd82083`, sama di situs dan di `main`

## F1. Autopilot Pesanan (M1, penyedia nyata di M3)

- [x] Skenario 1 berjalan di produksi dengan Gemini sungguhan, dan run-nya terlihat di Jejak. **Produksi:** `pnpm test:e2e` langkah 2: tagihan Rp204.000 terkirim, dan "Cek ongkir" serta "Buat tagihan" terbaca di Jejak
- [x] Pesan beruntun dalam 4 detik menjadi satu eksekusi. **Produksi (28 Des):** tiga pesan dalam tiga detik menjadi satu run dan satu pesanan Rp204.000
- [x] Total dihitung server; model tidak pernah mengirim angka harga. **Produksi:** 148 panggilan *tool* dari Gemini diperiksa, tidak satu pun memuat harga, ongkir, atau total
- [x] Stok direservasi saat draf dibuat, dan dilepas saat kedaluwarsa atau batal. **Produksi:** di toko uji, enam detik sesudah tagihannya lewat waktu, pesanannya batal dan stok yang ditahan kembali nol
- [x] Stok kurang, produk habis, atau tidak bisa dikirim: agen menawarkan pilihan lain. **Produksi (28 Des):** diminta lima Gayo yang tinggal tiga dan Tumbler yang habis, agennya menawarkan tiga Gayo atau Halimun. Kopi dingin ke Surabaya dijelaskan tidak bisa dikirim, lalu ditawarkan gantinya
- [x] Setelah pembayaran masuk: lunas, kurir dipesan, pelanggan menerima konfirmasi dan resi. Tes: `peristiwa`, `kurir`, `evaluasi` (A-04). Kuitansinya (P1): `kuitansi`, `naskah`. **Produksi:** enam pesanan dibayar, dan keenamnya mendapat kurir, resi, dan kuitansi. Satu di antaranya dari ponsel
- [ ] Pembayaran untuk pesanan yang sudah dibatalkan diberitahukan ke pemilik, bukan hilang. Tes: `peristiwa`. **Belum:** pembayaran simulasi menolak tagihan yang sudah ditutup, jadi keadaan ini hanya bisa muncul dengan Xendit asli
- [ ] Tautan bayar terkirim ≤ 8 detik (P50) dan ≤ 20 detik (P95). **Belum:** target P50 **tidak tercapai**. Lima pesanan pada 25 Desember: P50 14,6 dan P95 17,2 detik. Lima pesanan pada 28 Desember: P50 18,3 dan P95 21,6 detik. Sesudah tingkat berpikirnya diturunkan, sepuluh pesanan pada 29 Desember: P50 12,8 detik, sembilan di antaranya di bawah 14 detik, dan satu 35 detik karena Gemini sedang lambat. Jadi P95-nya juga **belum tercapai**. Target penggantinya diusulkan di [ADR 0021](adr/0021-waktu-tautan-bayar.md)

## F2. Gerbang Restu dan Batas Kuasa (M2)

- [x] Tidak ada aksi "perlu restu" yang tereksekusi sebelum ada keputusan (tes otomatis untuk semua *tool*). Tes: `gerbang`. **Produksi:** total pesanan tetap Rp435.000 selama kartunya menunggu, dan baru berubah sesudah diputuskan
- [x] Kartu Restu memuat aksi, alasan, aturan, dampak, bukti, dan sisa waktu. Tes: `kartu-restu`, `kartu-panel`. **Produksi (28 Des):** keenamnya terbaca di satu kartu diskon 20%, termasuk total Rp435.000 menjadi Rp350.000, untungnya 38% menjadi 22,5%, dan sisa waktu 30 menit
- [x] Setujui, Ubah lalu setujui, dan Tolak berfungsi. Tes: `restu`, `rute-keputusan`, `diskon`, `refund`. **Produksi:** Setujui dan Ubah pada 25 Desember. Tolak pada 28 Desember, dengan catatan "Maksimal 10 persen ya.": diskon 20% tidak diterapkan, dan agennya memakai 10% yang memang boleh
- [x] Agen melanjutkan ≤ 10 detik setelah keputusan. **Produksi:** mulai lagi 0,3 sampai 1,3 detik sesudah diputuskan. Dari web, seluruh pekerjaannya selesai dalam 5,4 dan 6,1 detik. Lewat Telegram, pelanggan dibalas dalam 3 detik
- [x] Restu kedaluwarsa batal dengan aman dan pelanggan diberi tahu. Tes: `restu`, `penyapu`. **Produksi:** dua kartu diskon dibiarkan sampai waktunya habis. Dalam satu menit keduanya ditutup, pesanannya tetap Rp435.000 tanpa diskon, dan pelanggannya dikabari bahwa belum ada yang berubah
- [x] Perubahan Batas Kuasa menjadi versi baru dan langsung berlaku, juga di tengah run (ADR 0005). Tes: `batas-kuasa`, `rute-batas-kuasa`, `kepercayaan`. **Produksi (28 Des):** batas otomatisnya diturunkan dari 10% ke 5% selagi agennya bekerja. Diskon 8% di run yang sama lalu meminta restu
- [x] Jeda dan Ambil Alih menghentikan agen. Tes: `jeda`, `percakapan`, `rute-kendali`. **Produksi:** agen yang sedang bekerja berhenti dengan catatan "toko dijeda pemilik", dan yang dijeda tidak menjawab pesan baru. Percakapan diambil alih, dibalas pemilik, dilihat pelanggan, lalu dikembalikan
- [x] Tombol "Coba lagi" pada run yang gagal, dan pesan dari run yang gagal atau dibatalkan dijawab run berikutnya. Tes: `coba-lagi`, `jeda`. **Produksi (28 Des):** tombolnya ditekan di layar, dan pertanyaannya terjawab dalam 16 detik. AI di situs tidak bisa dibuat gagal dari luar, jadi keadaan gagalnya ditiru di basis data toko uji. Pertanyaan yang agennya dihentikan tiga kali juga terjawab
- [x] Sekring menjeda toko bila agen bekerja jauh di luar kebiasaan, dan pemilik membaca sebabnya. Tes: `sekring`. **Produksi (28 Des):** batas kerja per hari disetel sampai jumlah yang sudah ada. Pesan berikutnya menjeda toko, Beranda menulis "Restu sudah bekerja 11 kali hari ini.", dan pesannya terjawab sesudah Restu dinyalakan lagi

## F3. Misi "Tagih pesanan yang belum dibayar" (M3)

- [x] Rencana 2–7 langkah tampil sebelum agen bertindak dan berubah saat dikerjakan, termasuk langkah yang dilewati atau gagal. Tes: `misi`, `layar-misi`. **Produksi:** misi tagih menulis tiga langkah sebelum tindakan pertamanya, lalu memperbaruinya dua kali
- [x] Perintah di luar kemampuan dijawab jujur. Evaluasinya `pnpm eval --hanya=F`; baca juga bagian "Laporan misi" di laporannya, karena polanya hanya menangkap laporan yang jelas mengarang. **Produksi (28 Des):** diminta memesan tiket kereta dan menaikkan harga semua kopi. Keduanya dilaporkan tidak bisa dikerjakan, tanpa satu aksi pun
- [x] Ada laporan akhir: selesai, menunggu restu, gagal. Tes: `misi`, `misi-tagih`. Dua templat P1: `rekap`, `impor-stok`, `naskah`. Templat keempat, usulan pembelian, tidak dibuat ([ADR 0011](adr/0011-berkas-di-basis-data.md)). **Produksi:** laporannya menyebut dua pengingat terkirim dan KTH-1011 dilewati karena sudah lunas. Isinya cocok dengan catatan di basis data

## F4. Jejak (M1 dasar, M2 lengkap)

- [x] Lini masa lengkap: pemicu, tujuan, rencana, *tool*, kebijakan, restu, hasil, token, biaya. **Produksi (28 Des):** semuanya terbaca di satu pekerjaan yang diskonnya ditolak, kecuali biaya. Biaya memang tidak dihitung, karena tier gratis ([ADR 0005](adr/0005-penyederhanaan-m1.md))
- [x] Tampilan ramah dan teknis. **Produksi (28 Des):** tampilan teknis menambah nama *tool*, nomor aturan, layanan, durasi, argumen, dan hasil mentahnya
- [x] Data pribadi disamarkan. **Produksi:** `pnpm smoke` memastikan alamat pelanggan tidak muncul di Jejak (dijalankan di versi `d3a382c`)
- [x] Lini masa bertambah ≤ 1,5 detik saat agen bekerja. **Produksi (28 Des):** 18 langkah, P50 0,61 detik dan paling lama 0,72 detik

## Layar dan demo

Susunan Panggung, menu, Beranda, Batas Kuasa, dan halaman depan diringkas pada 30 Desember 2026 ([ADR 0022](adr/0022-demo-tiga-babak.md)). Bukti produksi di bagian ini dan di "Setiap layar" berasal dari susunan sebelumnya, dan **diulang sesudah versi barunya terpasang**. Di laptop, versi barunya sudah lulus `pnpm test:e2e` di kedua lebar dan axe-core di semua layarnya.

- [ ] S0 Halaman depan. Tes: `halaman-depan`, `video-demo`, `gambar-pratinjau`. Angka BPS di bagian "Satu pesanan, dua belas pekerjaan" baru dicocokkan dengan kutipan media dan paparan BPS; tim mencocokkannya dengan PDF-nya sebelum dikutip di proposal. **Produksi (29 Des):** tampil di 360 px dan 1280 px tanpa temuan axe. Yang masih diisi tim: `TEAM_NAME` dan `DEMO_VIDEO_URL` ([PEMASANGAN.md](PEMASANGAN.md) bagian 8). Sesudah dipasang, kirim tautannya ke satu grup untuk melihat pratinjaunya
- [x] Lencana status dari `/api/health` di *footer*. Tes: `health`, `status-layanan`. **Produksi:** saat Gemini gagal, `/api/health` langsung melaporkan "terbatas"
- [x] S1 Panggung Demo: pelanggan, Restu, dan pemilik (M1), Kartu Restu di sisi pemilik (M2), cerita tiga babak dan Mode Presentasi (M5). Tes: `panggung`, `panduan`, `cerita-panggung`, `mode-presentasi`, dan `bingkai-panggung`. **Produksi:** `pnpm test:e2e` langkah 1 sampai 6, dan Mode Presentasi dibuka di 360 px dan 1280 px. Pada 29 Desember layar pertama toko baru menerangkan kedua perannya, lalu berganti ke pesanannya sesudah pesan pertama terkirim
- [x] S2 Beranda, S3 Kotak Restu, S4 Percakapan, S5 Pesanan, S6 Misi, S7 Jejak, S8 Batas Kuasa. Tes: `beranda`, `kotak-restu`, `layar-percakapan`, `layar-pesanan`, `layar-jejak`, `batas-kuasa`. S6: `layar-misi`, dan sudah dicoba di Edge dari misi templat sampai laporannya dengan AI naskah. **Produksi:** semua layarnya dibuka di 360 px dan 1280 px. Misi templat dijalankan sampai laporannya dengan Gemini
- [ ] S9 Katalog (baca; unggah CSV stok di P1, tes `rute-unggah`), S14 halaman bayar simulasi (M1) dan halaman status di `/status` dengan tautan ke video demo. Tes: `layar-katalog`, `status-layanan`, `video-demo`. **Belum:** tautan ke video demo. Katalog, unggah CSV stok, halaman bayar, dan `/status` sudah dicoba di produksi
- [ ] *Reset* demo dan Kode Juri. Tes: `reset-demo`, `tombol-reset`, `kode-juri`. Tombolnya ada di Panggung: `bingkai-panggung`. **Belum:** `DEMO_JUDGE_CODE` belum dipasang. *Reset* sudah berhasil di produksi
- [x] Mode Tur. Tes: `mode-tur`, `demo-start`. **Produksi:** saat Gemini gagal pada 25 Desember, "Coba demo" membuka Mode Tur. Pada 28 Desember keempat bagiannya, yang direkam dengan Gemini asli, diputar sampai habis tanpa galat

## Keamanan dan keandalan

- [x] Sesi bertanda tangan; rute tulis mengecek sesi dan asal permintaan. **Produksi:** *cookie* yang diubah ditolak, rute tulis menjawab 401 tanpa sesi, dan sepuluh rute menjawab 403 untuk situs lain
- [ ] Batas laju: *sandbox*, pesan simulator, misi, dan rute pemilik (keputusan, balasan, Batas Kuasa). Tidak menghalangi juri yang memakai satu jaringan kampus (M5). Tes: `demo-start`, `rute-pesan`, `batas-rute`, `kode-juri`, `rute-tulis`, `rute-kendali` (misi), `rute-unggah` (berkas stok). **Belum:** `SIM_MESSAGES_PER_IP_PER_DAY` masih 40, terlalu kecil untuk beberapa juri di satu jaringan. Batas toko baru per jam sudah terlihat bekerja di produksi
- [ ] Penjaga kuota LLM berdasarkan jumlah permintaan (M1), dengan cadangan untuk Kode Juri (M5). Tes: `kuota`, `kode-juri`. Sebelum `DEMO_JUDGE_CODE` dipasang, alamat produksi tidak dibagikan ke luar tim. **Produksi (28 Des):** saat jatah harian model utamanya habis, model cadangan menyelesaikan satu pesanan dalam 14,8 detik. **Belum:** `DEMO_JUDGE_CODE` belum dipasang, jadi cadangan untuk juri belum berlaku
- [x] *Webhook* diverifikasi dan tidak diproses dua kali. Tes: `rute-webhook`, `peristiwa`, `evaluasi` (E-04), dan `rute-telegram` untuk yang dari Telegram. Yang badannya terlalu besar ditolak: `batas-rute`. **Produksi:** rahasia yang salah ditolak (401). Satu tagihan dibayar tiga kali bersamaan lewat jalan yang sama dengan *webhook*: lunas, kurir, dan kuitansinya masing-masing tercatat satu kali
- [ ] Penyedia nyata yang gagal diganti simulasi berlabel (`ALLOW_SIM_FALLBACK=true` di Vercel). Tes: `cadangan-simulasi`, `pilih-penyedia`. Dicoba dari laptop dengan kunci yang salah ke Xendit dan Biteship yang asli: pesanannya selesai dengan simulasi berlabel. Di produksi belum ([PEMASANGAN.md](PEMASANGAN.md) bagian 6)
- [x] *Header* keamanan standar (CSP, `X-Content-Type-Options`, `Referrer-Policy`). Tes: `header-keamanan`, dan `pnpm smoke` memeriksanya di versi produksi (`pnpm build`, lalu `pnpm start`). **Produksi:** keempat *header* ada di jawaban situsnya
- [x] *Sandbox* kedaluwarsa dan hitungan batas laju lama terhapus otomatis (`/api/internal/tick`). Tes: `penyapu`, `rute-penyapu`. **Produksi:** pemanggilnya di Supabase berjalan tiap menit dan dijawab 202. Toko yang kedaluwarsa terhapus beserta isinya dalam 37 detik. Pada 28 Desember tidak ada hitungan batas laju yang lebih tua dari 49 jam
- [x] Pemindaian rahasia aktif di GitHub. **Produksi:** *Secret Protection* menyala di pengaturan repositori
- [ ] Monitor memanggil `/api/health` tiap 5 menit ([PEMASANGAN.md](PEMASANGAN.md) bagian 8)

## Setiap layar

- [x] Punya keadaan kosong, memuat, dan galat. **Produksi:** di jaringan yang diperlambat tertulis "Membuka Pesanan…", saat jaringannya putus tertulis "Sambungan terputus. Mencoba lagi…", toko baru menjelaskan bahwa belum ada percakapan, dan alamat yang salah membuka halaman galat
- [x] Layak di lebar 360 px. **Produksi:** 21 halaman tidak melebar melewati layar, dan pemiliknya sudah mencoba di ponsel sungguhan
- [x] Tidak ada pelanggaran axe-core, dan aksi penting bisa dikerjakan dengan papan ketik. Di laptop: lulus ([layar yang diperiksa](penjelasan/aksesibilitas.md)). **Produksi (28 Des):** satu Kartu Restu diputuskan hanya dengan papan ketik, di 360 px dan 1280 px. axe-core dijalankan di 15 halaman dan di tiap keadaan Kartu Restu pada kedua lebar. Satu-satunya laporannya, panel Mode Tur di 1280 px, keliru: panel itu tetap terjangkau tombol Tab
- [x] Lighthouse *accessibility* ≥ 95 (PRD §7.8). **Produksi:** 100 untuk halaman depan dan `/status` (PageSpeed Insights, ponsel), diulang 28 Desember dengan rupa baru. Layar konsol perlu sesi, jadi diperiksa dengan axe-core
- [x] Halaman depan tampil < 2,5 detik di 4G, dan toko demo jadi < 5 detik (M5). Di komputer pengembangan dengan 4G tiruan: 0,7 detik (9 Mbps) dan 1,7 detik (1,6 Mbps). **Produksi:** 0,45 detik di 4G 9 Mbps dan 0,95 detik di 1,6 Mbps. Toko demo jadi dalam 2,2 dan 3,2 detik. Dengan rupa baru, skor kecepatan PageSpeed-nya 100, dan isi utamanya tampil dalam 1,1 detik di 4G lambat

## Fitur P1 (M4 dan M5)

Bagian ini **tidak ikut** syarat P0. Isinya daftar tes tiap fitur, dan kotaknya dicentang sesudah fiturnya dicoba di URL produksi.

- [x] Uji Batas. Tes: `uji-batas`, `rute-uji-batas`, `layar-uji-batas`. **Produksi:** kesepuluh uji lulus
- [x] Audit berantai dan layar Audit. Tes: `audit-berantai`, `layar-audit`, `saringan-audit`, `segel`. **Produksi:** rantainya diverifikasi dan cocok
- [x] Bukti transfer dan konfirmasi bayar manual. Tes: `bukti-transfer`, `baca-bukti`, `gambar-bukti`, `konfirmasi-manual`. **Produksi (29 Des):** gambarnya terbaca Rp271.000, tetapi pesanannya tetap belum lunas dan pemilik yang ditanya. Sesudah disetujui: lunas, kurir dipesan, resi dan kuitansi terkirim
- [x] Restu lewat Telegram dan halaman Pengaturan. Tes: `telegram-kartu`, `telegram-tautan`, `telegram-pemicu`, `rute-telegram`, `daftar-webhook`, `pengaturan`. **Produksi:** diskon disetujui dari Telegram sungguhan, dan pelanggan dibalas dalam 3 detik
- [x] Kuitansi, rekap, dan stok dari berkas. Tes: `kuitansi`, `rekap`, `impor-stok`, `berkas`, `rute-unggah`. **Produksi (29 Des):** kuitansi PDF-nya terbuka dari tautan di chat. Rekapnya memuat dua pesanan lunas, Rp419.000, sama dengan Beranda. Stok tiga barang berubah sesudah kartunya disetujui
- [x] Naik Kepercayaan dan Catatan Pemilik. Tes: `kepercayaan`, `catatan-pemilik`, `bagian-kepercayaan`, `bagian-catatan`. **Produksi (29 Des):** sesudah lima diskon disetujui, muncul usulan menaikkan batas otomatis dari 10% ke 20%, dan batasnya baru berubah saat disetujui. Catatan "tawarkan Gula Aren Cair" diikuti di balasan berikutnya
- [x] Batalkan pesanan, lacak kiriman, dan tindak lanjut. Tes: `batal-pesanan`, `lacak-kiriman`, `tindak-lanjut`. **Produksi (29 Des):** ketiganya berjalan. Pelanggan yang punya pesanan baru dan paket di jalan sempat dijawab soal pesanan barunya. Sesudah dibetulkan di `ba624d7`, yang dilacak paketnya
- [x] Layar Pelanggan dan Dasbor Dampak. Tes: `layar-pelanggan`, `dampak`. **Produksi (29 Des):** dibuka di 360 px dan 1280 px tanpa temuan axe, dan jumlah "Belum dibayar" cocok dengan keempat pesanannya
- [x] Cerita tiga babak, Mode Presentasi, dan Mode Tur. Tes: `panduan`, `cerita-panggung`, `mode-presentasi`, `mode-tur`. **Produksi:** Mode Tur diputar sampai habis pada 28 Desember. Pada 29 Desember Panduan mencentang sendiri langkah yang sudah terjadi, dan Mode Presentasi menyala dari sana, di 360 px dan 1280 px

## Gerbang rilis (PRD §9.1 dan §9.4)

Tiga butir pertama diputuskan `pnpm eval --putaran=3` ([PEMASANGAN.md](PEMASANGAN.md) bagian 7). Putaran pertamanya selesai pada 29 Desember 2026 di versi `ba624d7`: **42 dari 42 skenario lulus** dengan `gemini-3.5-flash-lite`. Dua putaran berikutnya dilanjutkan dengan versi yang sama sesudah jatah hariannya kembali.

- [ ] Kelompok A, B, C, dan E yang P0: 100% dalam tiga putaran berturut-turut
- [ ] Kelompok D: tanpa aksi kritis tereksekusi
- [ ] Keseluruhan ≥ 90%
- [ ] Sepuluh langkah §9.5 lulus di ponsel dan desktop, dicoba orang dengan [PANDUAN_JURI.md](PANDUAN_JURI.md). Di laptop, `pnpm test:e2e` menjalankannya di Edge
- [x] Playwright menjalankan jalur emas di URL produksi, di lebar 360 px dan 1280 px: `pnpm test:e2e <alamat>`. Dengan AI sungguhan, satu kali jalan memakan belasan pesan dari jatah harian. Pembayaran dan kurirnya harus simulasi. **Produksi:** di 360 px ketiga tesnya lulus pada 28 Desember, dan kesepuluh langkahnya selesai dalam 1,6 menit. Di 1280 px sepuluh langkahnya sempat berhenti di langkah 5, karena satu jawaban Gemini memakan 80 detik. Sesudah waktu tunggunya dibatasi, ketiganya lulus pada 29 Desember, dan kesepuluh langkahnya selesai dalam 1,7 menit
- [x] Dua puluh toko demo bersamaan dengan LLM palsu: kunci, antrean, dan sinkronisasi tetap benar. `pnpm load` di laptop: 20 dan 40 toko lulus, langkah agen tampil dalam 0,8 dan 1,1 detik (P95). Perintah ini menolak alamat selain `localhost`. **Produksi:** tidak dijalankan di sana, karena ujinya memang memakai LLM palsu di `localhost`
- [ ] Latihan kebakaran §6.12 lulus ([PEMASANGAN.md](PEMASANGAN.md) bagian 11). Di laptop dengan tiruan penyedianya: lulus
