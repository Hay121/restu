# Catatan keputusan arsitektur (ADR)

Satu berkas untuk satu keputusan: konteks, keputusan, dan akibatnya. PRD tidak disunting; perbedaan dengan PRD dicatat di sini.

| No. | Keputusan | Status |
|---|---|---|
| [0001](0001-bawaan-m0.md) | Pilihan bawaan M0 yang berbeda dari PRD | Disetujui tim, 24 Des 2026 |
| [0002](0002-pekerjaan-lintas-toko.md) | Pekerjaan lintas toko lewat fungsi yang hanya mengembalikan id | Disetujui tim, 24 Des 2026 |
| [0003](0003-kunci-run.md) | Kunci run diperpanjang tiap langkah dan hanya dilepas pemegangnya | **Menunggu tim** |
| [0004](0004-niat-sebelum-layanan-luar.md) | Niat dicatat sebelum memanggil layanan luar, hasilnya sesudahnya | **Menunggu tim** |
| [0005](0005-penyederhanaan-m1.md) | Bagian PRD yang disederhanakan di M1 | **Menunggu tim** |
| [0006](0006-penyederhanaan-m2.md) | Bagian PRD yang disederhanakan atau diperjelas di M2 | **Menunggu tim** |
| [0007](0007-penyedia-luar.md) | Payment Session Xendit, jawaban yang hilang, *webhook*, dan kapan simulasi mengambil alih | **Menunggu tim** |
| [0008](0008-penyederhanaan-m3.md) | Kejadian dari luar, misi, dan evaluasi yang berbeda dari PRD | **Menunggu tim** |
| [0009](0009-header-dan-ketahanan-demo.md) | CSP tanpa skrip sisipan, *reset*, Kode Juri, cadangan jatah AI, status layanan, batas tombol pemilik, dan video demo | **Menunggu tim** |
| [0010](0010-restu-lewat-telegram.md) | Restu pemilik lewat Telegram, tanpa pustaka, dan apa yang tetap diputuskan di web | **Menunggu tim** |
| [0011](0011-berkas-di-basis-data.md) | Kuitansi, rekap, dan stok dari berkas | **Menunggu tim** |
| [0012](0012-naik-kepercayaan.md) | Naik Kepercayaan mengusulkan lewat kartu tanpa run, dan Catatan Pemilik | **Menunggu tim** |
| [0013](0013-mode-tur.md) | Mode Tur memutar data layar, bukan run di basis data | **Menunggu tim** |
| [0014](0014-audit-berantai.md) | Audit disambung saat transaksinya disimpan, dan angka di Dasbor Dampak | **Menunggu tim** |
| [0015](0015-uji-batas.md) | Uji Batas memakai AI yang sengaja dirusak | **Menunggu tim** |
| [0016](0016-tool-pesanan-m4.md) | Batalkan, lacak, dan tindak lanjuti pesanan | **Menunggu tim** |
| [0017](0017-bukti-transfer.md) | Bukti transfer dibaca, tetapi tidak dipercaya | **Menunggu tim** |
| [0018](0018-panduan-dan-presentasi.md) | Satu langkah berikutnya sebagai ganti deretan teks cepat, dan Mode Presentasi | **Menunggu tim** |
| [0019](0019-model-utama.md) | `gemini-3.5-flash-lite` sebagai model utama, dan hasil evaluasi pertamanya | **Menunggu tim** |
| [0020](0020-rupa-antarmuka.md) | Rupa antarmuka: meja, nota rangkap, cap, dan sosok Restu | **Menunggu tim** |
| [0021](0021-waktu-tautan-bayar.md) | Tingkat berpikir `minimal`, dan target waktu yang realistis untuk tautan bayar | **Menunggu tim** |
| [0022](0022-demo-tiga-babak.md) | Demo menjadi cerita tiga babak, dan menu toko tinggal delapan | **Menunggu tim** |

Yang menunggu tim sudah dipakai di cabang `m1/…` sampai `m5/…`. Menggabungkan cabang itu berarti menyetujuinya; kalau ada yang tidak disetujui, cabangnya diubah dulu.
