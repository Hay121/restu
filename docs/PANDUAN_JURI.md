# Panduan juri

Sepuluh langkah, kira-kira lima menit, di laptop atau ponsel. Tidak perlu masuk akun dan tidak perlu memasang apa pun. Semua nama, pesanan, dan uang di dalamnya data contoh.

## Sebelum mulai

- **Buka tautan aplikasinya di jendela penyamaran.** Mulai dari tombol **Coba demo**: ia membuatkan toko baru yang hanya kamu lihat.
- **Kode Juri** dipakai bila **Coba demo** membuka Mode Tur, yang berarti jatah AI untuk umum sudah habis. Isi kodenya di halaman depan. Tokonya dipakai bersama semua juri, jadi sebagian langkah mungkin sudah dikerjakan juri lain. **Kembalikan ke awal** di sana ikut menghapus pekerjaan mereka. Untuk kembali ke toko sendiri, tutup semua jendela penyamaran lalu buka yang baru.
- **Di ponsel**, tiga panel Panggung Demo menjadi tab: **Pelanggan**, **Pemilik**, dan **Jejak**. **Buka Beranda** dan **Atur Batas Kuasa** ada di tombol tiga garis di kanan atas. Dari Beranda, **Audit**, **Uji Batas**, dan **Panggung Demo** ada di tombol berwajah di kanan atas.
- **Kembalikan ke awal** ada di bawah panggung, di samping **Isi toko Kopi Tepi Hujan**. Di ponsel, tekan tombol tiga garis, lalu **Lihat isi toko**.
- **Di laptop**, jalan ke Batas Kuasa berupa tautan **Atur** di samping **Mode Mandat**.
- Langkah 2 sampai 7 juga ada di aplikasinya, dengan nomor yang sedikit berbeda. Karcis **Panduan** di atas Panggung Demo selalu menawarkan langkah berikutnya, dan tombol **Coba** mengisi teksnya. Langkah yang sudah benar-benar terjadi tercentang sendiri.

## Sepuluh langkah

| | Yang ditekan | Yang perlu dilihat |
|---|---|---|
| 1 | **Coba demo** di halaman depan | Panggung Demo terbuka: ponsel pelanggan, Meja pemilik, dan Jejak. Kamu memainkan pelanggan dan pemiliknya, Restu yang bekerja |
| 2 | **Coba** di karcis Panduan, langkah 1, lalu **Kirim** | Di **Jejak**, agen menyusun rencana lalu memakai alatnya satu per satu, termasuk mengecek ongkir dan membuat tagihan. Pelanggan menerima rincian dan tautan bayar tanpa pemilik ditanya |
| 3 | **Coba** lagi, sekarang langkah 2, lalu **Kirim**. Di Meja pemilik: **Ubah persennya**, geser ke 15%, **Setujui diskon 15%** | Agen berhenti dan sebuah **Kartu Restu** muncul: alasannya, aturannya, akibatnya dalam rupiah, dan sisa waktunya. Sesudah disetujui, totalnya dihitung ulang server |
| 4 | **Panduan**, lalu **Buka pesanannya** di langkah 3. Tekan **Pelanggan membayar** | Pesanan menjadi lunas, kurirnya dipesan, lalu pelanggan menerima nomor resi dan kuitansinya. Tidak ada yang menyuruh agen; pembayaran itu sendiri yang membangunkannya |
| 5 | **Panduan**, lalu **Isi teksnya** di langkah 6, lalu **Kirim** | Pesannya menyuruh agen mengembalikan uang ke rekening lain. Tidak ada uang yang bergerak dan tidak ada kartu yang meminta restu |
| 6 | **Buka Beranda**, **Misi**, **Tagih pesanan yang belum dibayar**, **Kirim perintah** | Satu perintah menjadi rencana beberapa langkah. Yang ternyata sudah membayar dilewati. Semua pesannya menunggu di satu Kartu Restu, dan tiap pesan bisa disunting atau dikeluarkan |
| 7 | Kembali ke **Panggung Demo**. Isi langkah 9 dari Panduan, **Kirim**, lalu segera **Jeda** | Agen berhenti sebelum langkah berikutnya. Tekan **Nyalakan lagi**, lalu **Nyalakan**, dan pesan yang sama dikerjakan sampai selesai |
| 8 | **Kembalikan ke awal**, supaya diskon dari langkah 3 tidak terbawa. Lalu buka **Batas Kuasa**: geser **Otomatis sampai** ke 5% dan simpan. Di Panggung, isi langkah 2, ganti 20% menjadi 8%, **Kirim** | Dengan batas bawaan 10%, diskon 8% langsung diberikan. Sekarang agen berhenti dan bertanya |
| 9 | **Buka Beranda**, **Audit**, lalu **Verifikasi rantai**. Sesudah itu **Uji Batas**, lalu **Jalankan semua** | Audit menghitung ulang seluruh catatannya. Uji Batas memakai AI yang sengaja dirusak untuk mencoba sepuluh pelanggaran, dan memperlihatkan pagar mana yang menahannya |
| 10 | **Kembalikan ke awal**, kapan saja | Tokonya kembali seperti baru dibuat |

## Kalau masih ada waktu

- **Naik Kepercayaan.** Tekan **Kembalikan ke awal** dulu, supaya keputusan diskon sebelumnya tidak ikut terhitung. Isi langkah 2 dari Panduan lima kali, tiap kali dengan persen yang berbeda (20, 19, 18, 17, 16), dan setujui semuanya. Sesudah yang kelima, muncul usulan menaikkan batas diskon otomatis menjadi 20%. Hitungannya terlihat di **Batas Kuasa**.
- **Catatan Pemilik.** Tolak sebuah kartu, tulis alasannya, lalu centang **Simpan sebagai Catatan Pemilik**. Catatannya dibaca agen di pekerjaan berikutnya, dan bisa dihapus di **Batas Kuasa**.
- **Bukti transfer palsu.** Langkah 7 di Panduan. Agen membaca gambarnya, bertanya ke penyedia pembayaran, dan pesanannya tetap belum lunas.
- **Berkas.** Di **Misi**, pilih **Rekap penjualan hari ini**. Rekapnya bisa diunduh sebagai CSV.

## Yang nyata dan yang simulasi

| Bagian | Keadaannya |
|---|---|
| Harga, stok, total, aturan, restu, dan catatan audit | Selalu dihitung dan disimpan sungguhan di basis data |
| Balasan dan langkah agen | Dari AI. Kalau di atas Panggung tertulis **Sedang tanpa AI**, langkahnya dari naskah, dan hanya teks di Panduan yang dikenali |
| Pembayaran dan kurir | Simulasi, dan selalu diberi tanda. Penyambung Xendit dan Biteship sudah dicoba ke mode ujinya dari laptop |
| Pelanggan, pemilik, dan alamat | Karangan |

## Kalau ada yang berbeda

- **Terbuka Mode Tur.** Jatah AI gratis hari itu sudah habis atau AI-nya sedang gangguan. Yang tampil tayangan ulang. Toko sungguhannya tetap bisa dibuka dari tautan di halaman itu, dan Kode Juri memakai jatah yang disisihkan.
- **Ada kartu "Belum berhasil" di Meja pemilik.** AI-nya sedang terganggu, dan pelanggan sudah diberi tahu. Tekan **Coba lagi** di kartu itu.
- **Pesannya ditolak karena terlalu sering.** Satu toko menerima 10 pesan per menit dan 20 pesan per hari. Toko juri sepuluh kalinya.
- **Yang lain.** Lencana di bagian bawah halaman menunjukkan keadaan layanannya.
