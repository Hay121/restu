# Xendit dan Biteship

Berkas: `src/integrations/`, `scripts/try-providers.ts`. Tes: `permintaan-penyedia`, `xendit`, `biteship`, `webhook`, `pilih-penyedia`, dan `coba-penyedia` di `tests/unit/`.

## Apa

Penerjemah antara Restu dan dua layanan luar: Xendit untuk pembayaran, Biteship untuk kurir. Bagian lain aplikasi hanya mengenal perintah seperti "buat tautan" atau "pesan kurir" (`provider.ts`). Simulasi memenuhi perintah yang sama, jadi penyedianya bisa diganti lewat konfigurasi.

Kodenya ditulis dari dokumentasi resmi dan diuji dengan jawaban tiruan. Ke layanan aslinya **belum pernah dicoba**.

## Kenapa

Lewat internet ada kegagalan yang tidak ada di basis data: permintaannya sampai dan dikerjakan, tetapi jawabannya hilang. Kalau diulang begitu saja, uang bisa keluar dua kali atau dua kurir datang. Jadi setiap kegagalan harus diterjemahkan dulu: sudah dikerjakan, belum, atau tidak tahu.

## Alur

1. **Satu jalan** (`http.ts`), dipakai juga oleh [Telegram](telegram.md). Setiap permintaan ditunggu 10 detik, dan wajib menyebut akibatnya: hanya membaca, aman diulang, atau hanya boleh sekali.
2. **Mengulang.** Dua yang pertama dicoba lagi paling banyak dua kali, dan hanya untuk gangguan sesaat. *Refund* tidak pernah.
3. **Menerjemahkan kegagalan.** *Pasti belum dikerjakan*, misalnya kuncinya salah atau saldonya habis. *Ditolak*, misalnya metode bayarnya tidak mendukung *refund*. *Belum pasti*, bila tidak ada jawaban saat menulis sesuatu.
4. **Pindah ke simulasi** (`fallback.ts`), bila diizinkan `ALLOW_SIM_FALLBACK`. Kurir hanya diganti bila yang asli pasti belum dipesan, juga saat dicoba lagi. *Refund* tidak pernah diganti. Nama penyedia yang benar-benar mengerjakan ikut disimpan dan diberi label di layar.
5. **Membaca *webhook*** (`webhook.ts`), yaitu kabar yang dikirim penyedia. Rahasianya dicocokkan, lalu diambil nomor rujukannya saja.

Yang masuk galat dan log hanya kode galatnya. Isi jawaban dan kuncinya tidak pernah.

## Cara uji

`pnpm test:unit xendit biteship webhook penyedia`. Dengan kunci uji: `pnpm providers:try` ([PEMASANGAN.md](../PEMASANGAN.md) bagian 6).

## Pertanyaan yang mungkin diajukan juri

- **Kalau jawaban Xendit hilang saat *refund*, apa yang terjadi?** Permintaannya tidak dikirim lagi. Restu membaca daftar *refund* pembayaran itu. Kalau ada, itulah hasilnya. Kalau tidak ada, Restu tidak menebak dan melaporkannya sebagai belum pasti.
- **Kalau kurir sudah dipesan tetapi jawabannya hilang?** Permintaan yang sama dikirim lagi dengan nomor rujukan yang sama. Biteship menolak nomor yang sudah dipakai sambil menyebut pemesanan lamanya, dan itulah yang dipakai.
- **Kenapa isi *webhook* tidak dipercaya?** Siapa pun yang memegang rahasianya bisa mengarang isinya. Dengan bertanya balik ke penyedia, kabar palsu paling jauh membuat Restu bertanya sekali lagi.
- **Kenapa bukan Invoice, seperti di PRD?** Xendit sudah menyebutnya *legacy* dan menyarankan Payment Session ([ADR 0007](../adr/0007-penyedia-luar.md)).
- **Data pelanggan apa yang keluar dari Restu?** Xendit hanya menerima jumlah dan kode pesanan. Biteship menerima nama, telepon, dan alamat, karena kurir memerlukannya. Data yang disediakan demo fiktif, tetapi alamat yang diketik pengunjung ikut terkirim bila kurirnya Biteship.
- **Kenapa cold brew tidak bisa lewat Biteship?** Kurir instan membutuhkan titik peta, sedangkan Restu hanya menyimpan kode pos.
