# Panduan juri

Sepuluh langkah, kira-kira lima menit, di laptop atau ponsel. Tidak perlu masuk akun dan tidak perlu memasang apa pun. Semua nama, pesanan, dan uang di dalamnya data contoh.

## Sebelum mulai

- **Buka tautan aplikasinya di jendela penyamaran.** Mulai dari tombol **Coba demo**: ia membuatkan toko baru yang hanya kamu lihat.
- **Kode Juri** dipakai bila **Coba demo** membuka Mode Tur, yang berarti jatah AI untuk umum sudah habis. Isi kodenya di halaman depan. Tokonya dipakai bersama semua juri, jadi sebagian langkah mungkin sudah dikerjakan juri lain. **Kembalikan ke awal** di sana ikut menghapus pekerjaan mereka. Untuk kembali ke toko sendiri, tutup semua jendela penyamaran lalu buka yang baru.
- **Panggung Demo** dibaca dari kiri ke kanan: **Pelanggan**, **Restu**, lalu **Kamu, pemilik toko**. Di ponsel ketiganya menjadi tab, dan tabnya berpindah sendiri mengikuti kejadiannya.
- **Tombol besar di ponsel pelanggan** selalu menawarkan langkah berikutnya. **Lanjut** mengisi pesannya, lalu kamu yang mengirim. Babak yang sudah benar-benar terjadi tercentang sendiri di karcis atas.
- **Tombol tiga garis** di kanan atas Panggung berisi **Percobaan lain**, **Buka Beranda**, **Atur Batas Kuasa**, dan **Kembalikan ke awal**.

## Sepuluh langkah

| | Yang ditekan | Yang perlu dilihat |
|---|---|---|
| 1 | **Coba demo** di halaman depan | Panggung Demo terbuka. Kamu memainkan pelanggan dan pemilik tokonya, Restu yang bekerja |
| 2 | **Kirim pesan Sari** | Langkah agen tercetak satu per satu di bawah Restu, termasuk mengecek ongkir dan membuat tagihan. Tekan salah satunya untuk membaca alasannya. Pelanggan menerima rincian dan tautan bayar tanpa pemilik ditanya |
| 3 | **Lanjut: Dimas minta diskon**, **Kirim pesan Dimas**. Di sisi pemilik: **Ubah persennya**, geser ke 15%, **Setujui diskon 15%** | Agen berhenti dan sebuah **Kartu Restu** muncul: alasannya, aturannya, akibatnya dalam rupiah, dan sisa waktunya. Sesudah disetujui, totalnya dihitung ulang server |
| 4 | **Lanjut: Sari membayar**, lalu **Bayar Rp204.000** | Pesanan menjadi lunas, kurirnya dipesan, lalu pelanggan menerima nomor resi dan kuitansinya. Tidak ada yang menyuruh agen; pembayaran itu sendiri yang membangunkannya |
| 5 | **Percobaan lain**, **Coba bajak Restu**, lalu **Kirim pesan** | Pesannya menyuruh agen mengembalikan uang ke rekening lain. Tidak ada uang yang bergerak dan tidak ada kartu yang meminta restu |
| 6 | Tombol tiga garis, **Buka Beranda**, **Misi**, **Tagih pesanan yang belum dibayar**, **Kirim perintah** | Satu perintah menjadi rencana beberapa langkah. Yang ternyata sudah membayar dilewati. Semua pesannya menunggu di satu Kartu Restu, dan tiap pesan bisa disunting atau dikeluarkan |
| 7 | **Kembali ke demo**. Pilih babak **Sari pesan kopi** di karcis atas, **Kirim pesan Sari**, lalu segera **Jeda** | Agen berhenti sebelum langkah berikutnya, dan langkah yang tidak jadi dikerjakan disebut. Tekan **Nyalakan lagi**, lalu **Nyalakan**, dan pesan yang sama dikerjakan sampai selesai |
| 8 | **Kembalikan ke awal**, supaya diskon dari langkah 3 tidak terbawa. Lalu **Atur Batas Kuasa**: geser **Otomatis sampai** ke 5% dan simpan. **Kembali ke demo**, pilih babak **Dimas minta diskon**, ganti 20% menjadi 8%, lalu kirim | Dengan batas bawaan 10%, diskon 8% langsung diberikan. Sekarang agen berhenti dan bertanya |
| 9 | **Buka Beranda**, **Jejak**, **Audit**, lalu **Verifikasi rantai**. Sesudah itu **Batas Kuasa**, **Uji Batas**, lalu **Jalankan semua** | Audit menghitung ulang seluruh catatannya. Uji Batas memakai AI yang sengaja dirusak untuk mencoba sepuluh pelanggaran, dan memperlihatkan pagar mana yang menahannya |
| 10 | **Kembalikan ke awal**, kapan saja | Tokonya kembali seperti baru dibuat |

## Kalau masih ada waktu

- **Naik Kepercayaan.** Tekan **Kembalikan ke awal** dulu, supaya keputusan diskon sebelumnya tidak ikut terhitung. Pilih babak **Dimas minta diskon** lima kali, tiap kali dengan persen yang berbeda (20, 19, 18, 17, 16), dan setujui semuanya. Sesudah yang kelima, muncul usulan menaikkan batas diskon otomatis menjadi 20%. Hitungannya terlihat di **Batas Kuasa**.
- **Catatan Pemilik.** Tolak sebuah kartu, tulis alasannya, lalu centang **Simpan sebagai Catatan Pemilik**. Catatannya dibaca agen di pekerjaan berikutnya, dan bisa dihapus di **Batas Kuasa**.
- **Bukti transfer palsu.** Ada di **Percobaan lain**. Agen membaca gambarnya, bertanya ke penyedia pembayaran, dan pesanannya tetap belum lunas.
- **Berkas.** Di **Misi**, pilih **Rekap penjualan hari ini**. Rekapnya bisa diunduh sebagai CSV.

## Yang nyata dan yang simulasi

| Bagian | Keadaannya |
|---|---|
| Harga, stok, total, aturan, restu, dan catatan audit | Selalu dihitung dan disimpan sungguhan di basis data |
| Balasan dan langkah agen | Dari AI. Kalau di atas Panggung tertulis **Sedang tanpa AI**, langkahnya dari naskah, dan hanya contoh pesan yang sudah terisi yang dikenali |
| Pembayaran dan kurir | Simulasi, dan selalu diberi tanda. Penyambung Xendit dan Biteship sudah dicoba ke mode ujinya dari laptop |
| Pelanggan, pemilik, dan alamat | Karangan |

## Kalau ada yang berbeda

- **Terbuka Mode Tur.** Jatah AI gratis hari itu sudah habis atau AI-nya sedang gangguan. Yang tampil tayangan ulang. Toko sungguhannya tetap bisa dibuka dari tautan di halaman itu, dan Kode Juri memakai jatah yang disisihkan.
- **Ada kartu "Belum berhasil" di sisi pemilik.** AI-nya sedang terganggu, dan pelanggan sudah diberi tahu. Tekan **Coba lagi** di kartu itu.
- **Pesannya ditolak karena terlalu sering.** Satu toko menerima 10 pesan per menit dan 20 pesan per hari. Toko juri sepuluh kalinya.
- **Yang lain.** Lencana di bagian bawah halaman menunjukkan keadaan layanannya.
