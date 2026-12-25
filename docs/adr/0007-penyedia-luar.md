# 0007. Xendit dan Biteship

**Status:** diusulkan 25 Desember 2026. Menunggu persetujuan tim.

Semuanya ditulis dari dokumentasi resmi dan diuji dengan jawaban tiruan. Tim belum punya kunci, jadi **belum ada satu pun yang pernah dicoba ke layanan aslinya**.

## Konteks

PRD §6.7 memilih Xendit dan Biteship, dan meminta "cek dulu sebelum mengulang" bila penyedianya tidak mengenali permintaan yang dikirim dua kali. [ADR 0004](0004-niat-sebelum-layanan-luar.md) menunda pertanyaan itu ke M3. Dokumentasi keduanya dibaca lagi pada 25 Desember 2026: Biteship mengenalinya lewat `reference_id`, sedangkan Xendit tidak menyebut apa-apa. Beberapa hal lain juga sudah berbeda dari yang tertulis di PRD.

## Keputusan

### 1. Payment Session menggantikan Invoice

PRD memakai Invoice API. Xendit kini menyebutnya *legacy* dan menyediakan [panduan pindah ke Payment Session](https://docs.xendit.co/docs/migrate-to-payment-session.md). Yang dibutuhkan Restu ada semua di sana: tautan bayar, masa berlaku, status, dan pembatalan. *Refund* lewat `/v3/refunds`, dengan nomor pembayaran yang dibaca dari sesinya.

### 2. Kegagalan dibedakan menjadi tiga

| Keadaan | Contoh | Boleh pindah ke simulasi |
|---|---|---|
| Pasti belum dikerjakan | Kunci ditolak, saldo atau jatah habis, layanan mati saat ditanya | Ya |
| Ditolak | Metode bayarnya tidak mendukung *refund*, alamatnya tidak lengkap | Hanya untuk membuat tautan bayar |
| Belum pasti | Tidak ada jawaban saat menulis sesuatu | Hanya untuk membuat tautan bayar |

Pindah ke simulasi hanya terjadi bila `ALLOW_SIM_FALLBACK=true`, dan hanya untuk cek ongkir, membuat tautan bayar, dan memesan kurir. Tautan yang jawabannya hilang belum pernah dikirim ke siapa pun, jadi aman diganti. Kurir yang belum pasti dipesan tidak diganti, juga pada percobaan berikutnya, karena yang asli mungkin sudah berangkat. *Refund*, status, dan pembatalan selalu ditanyakan ke penyedia yang menerbitkannya.

PRD §6.7 mengizinkan simulasi berlabel untuk metode bayar yang tidak mendukung *refund*. Restu tidak memakainya: pesanannya akan tercatat "dana kembali", padahal uangnya belum bergerak. Pemilik diberi tahu bahwa penyedianya menolak.

### 3. Yang jawabannya hilang

| Aksi | Janji penyedianya | Yang dilakukan |
|---|---|---|
| Membuat tautan | Tidak ada, dan tidak ada cara mencari tagihan menurut rujukannya | Dikirim lagi. Paling buruk ada tagihan yang tautannya tidak dipegang siapa pun, lalu kedaluwarsa sendiri |
| *Refund* | Tidak ada | **Tidak pernah dikirim lagi.** [Daftar *refund*](https://docs.xendit.co/apidocs/list-refunds-for-a-payment.md) pembayaran itu dibaca. Bila tidak ditemukan, keadaannya tetap belum pasti dan pemilik yang harus memeriksa di dasbor Xendit |
| Memesan kurir | [`reference_id` harus unik](https://biteship.com/id/docs/api/orders/create) | Dikirim lagi. Kode 40002060 berarti pemesanannya sudah ada, dan itulah yang dipakai. Bila nomornya tidak disebut, keadaannya belum pasti dan pemilik yang mencarinya di dasbor Biteship |
| Menutup tagihan, membatalkan kurir | Ditolak bila statusnya sudah lain | Statusnya ditanyakan, baru disimpulkan |

### 4. *Webhook* hanya pemicu

Bukti pengirim yang didokumentasikan keduanya hanya rahasia di *header*, tanpa tanda tangan atas isinya ([Xendit](https://docs.xendit.co/docs/handling-webhooks.md), [Biteship](https://biteship.com/id/docs/api/webhook/overview)). Karena itu yang dipakai hanya nomor rujukannya. Lunas atau belumnya selalu ditanyakan balik ke penyedia (INV-05).

Dokumentasi Xendit hanya menyebut `payment_id` untuk sesi yang selesai. Kalau sesi yang kedaluwarsa atau dibatalkan ternyata memilikinya, nomor itu belum membuktikan uangnya masuk. Restu menanyakan [pembayarannya](https://docs.xendit.co/apidocs/get-payment.md), dan hanya status `SUCCEEDED` yang dianggap lunas.

### 5. Kunci mode asli ditolak

Pengunjung demo bisa menerbitkan tagihan dan memesan kurir. Karena itu aplikasinya tidak mau menyala dengan kunci mode asli, yang dikenali dari awalannya: `xnd_production_` dan [`biteship_live.`](https://biteship.com/en/docs/api/authentication). Kunci dengan awalan lain diterima, supaya bentuk kunci uji yang berubah tidak mematikan aplikasi sesudah kode dibekukan. Awalan milik Xendit tidak tertulis di [halaman kuncinya](https://docs.xendit.co/docs/api-keys), jadi pastikan sendiri saat membuatnya.

## Batas yang diketahui

- Kurir instan Biteship membutuhkan titik peta, sedangkan Restu hanya menyimpan kode pos. Cold brew hanya boleh lewat kurir instan, jadi hanya bisa dikirim di simulasi.
- *Refund* Xendit didukung untuk kartu, dompet digital, debit langsung, dan QR, tergantung kanalnya. *Virtual account* dan gerai tidak disebut. Bila ditolak, pemilik diberi tahu apa adanya, tidak disamarkan dengan simulasi.
- Xendit hanya menerima jumlah dan kode pesanan. Biteship menerima nama, telepon, dan alamat, karena kurirnya memerlukan itu.

## Menunggu tim

**Penyedia mana yang dipakai di situs yang dibuka juri?** Pembayarannya harus simulasi: tombol **Pelanggan membayar** hanya melunasi tagihan simulasi, dan tagihan uji Xendit hanya bisa dilunasi lewat API-nya. Untuk kurir, Biteship mode uji sudah terbukti sampai resinya keluar, tetapi simulasi tetap disarankan: tombol demo yang membuat paketnya sampai hanya bekerja untuk kurir simulasi. Akibatnya, layanan luar yang asli (PRD §10.3 M3) ditunjukkan terpisah, misalnya di video.

## Yang sudah terjawab

Dicoba ke Xendit dan Biteship mode uji pada 25 Desember 2026, lewat kode yang dipakai aplikasi.

| Pertanyaan | Jawabannya |
|---|---|
| Apakah tautan yang berlaku 96 jam diterima? | Ya |
| Bagaimana membayar tagihan Payment Session di mode uji? | Pilih QRIS di halaman bayarnya, lalu kirim [simulasi](https://docs.xendit.co/apidocs/simulate-payment-test-mode.md) dengan `latest_payment_request_id` dari sesinya. Statusnya menjadi `COMPLETED` dalam hitungan detik |
| Apakah *refund* jalan di mode uji? | Ya, untuk QRIS. Jawaban pertamanya `PENDING`, lalu `SUCCEEDED` beberapa detik kemudian. Yang melebihi sisanya ditolak dengan `REFUND_AMOUNT_EXCEEDED` |
| Apakah *refund* dengan rujukan yang sama dikenali? | **Tidak.** Dua permintaan yang sama persis menghasilkan dua *refund*. Jadi larangan mengirim ulang di bagian 3 memang diperlukan |
| Apakah tagihan dengan rujukan yang sama ditolak? | Tidak. Terbentuk tagihan kedua |
| Kapan resi Biteship keluar? | Langsung saat kurirnya dipesan, untuk JNE di mode uji |
| Apakah pemesanan kurir yang sama dikenali? | Ya, ditolak dengan kode 40002060. Tetapi nomor pemesanan yang lama **tidak disebut**, padahal dokumentasinya menjanjikannya |
| Apa jawaban untuk pembatalan kurir yang kedua? | Ditolak **tanpa kode galat**. Restu menanyakan statusnya, dan yang sudah batal tetap terbaca batal |
| Apakah kurir yang tidak tersedia menggagalkan semua tarif? | Tidak. Dari empat kurir yang diminta, hanya JNE yang dijawab, tanpa galat. Sebab tiga lainnya tidak muncul belum diketahui |
| Apakah kunci yang salah membuat aplikasinya pindah ke simulasi? | Ya, untuk keduanya. Pesanannya tetap selesai dengan tagihan dan kurir berlabel simulasi |

## Yang belum diketahui

Dokumentasinya tidak menjawab hal-hal ini.

| Pertanyaan | Kenapa penting |
|---|---|
| Bisakah sesi yang sudah ditutup punya pembayaran yang berhasil? | Misalnya pelanggan membayar tepat saat tagihannya habis. Restu menanyakan pembayarannya, jadi uangnya tetap tercatat, apa pun jawabannya |
| Apakah mengecek ongkir di mode uji berbayar? | PRD menyebut berbayar. [Halaman mode uji](https://biteship.com/id/docs/sandbox) kini menyebut tidak dihitung ke kuota bulanan, dan halaman biayanya tidak bisa dibuka |
| Apakah kunci asli Xendit selalu diawali `xnd_production_`? | Hanya awalan itu yang ditolak, dan ia tidak ditemukan di halaman yang dibaca |

## Akibat

- Penyedia yang tidak mengenali *refund* kembar diberi tanda `recognizesRepeatedRefund: false`. Untuk mereka permintaannya dicatat sebelum dikirim (`src/agent/runtime/once.ts`), jadi tidak pernah terkirim dua kali walau prosesnya mati di tengah jalan.
- *Refund* Xendit bisa dijawab "masih diproses". Berhasil atau gagalnya baru diketahui lewat *webhook* atau `getRefund`. Sebelum itu, pelanggan belum boleh diberi tahu bahwa uangnya sudah kembali.
- Tarif Biteship memuat beberapa layanan dari beberapa kurir. Daftar kurirnya diatur `SHIPPING_COURIERS`, supaya bisa diubah setelah kode dibekukan.
- Kode galat baru dari penyedia tidak merusak apa pun: yang tidak dikenal dinilai dari status HTTP-nya, dan status pesanan yang tidak dikenal dianggap tidak terbaca, bukan ditebak.
