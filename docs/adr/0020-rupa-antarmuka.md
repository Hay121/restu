# 0020. Meja kerja juragan digambar sebagai meja sungguhan

**Status:** diusulkan 27 Desember 2026, atas permintaan tim untuk membuat tampilannya jauh lebih ramah. Menunggu persetujuan tim.

## Konteks

PRD §7.1 menetapkan konsep "meja kerja juragan", lalu §7.2 menerjemahkannya menjadi latar krem, kartu putih seragam, dan panel Jejak gelap berhuruf mesin. Wujud pertamanya rapi dan lulus uji aksesibilitas, tetapi mirip dasbor pada umumnya: pemilik toko harus membaca dulu untuk tahu mana yang perlu disentuh.

Lima aplikasi dipelajari polanya (Mercury, Ramp, Intercom, Linear, dan GoPay Merchant), tanpa memakai gambar, logo, atau hurufnya. Dari situ empat arah dibuat sebagai purwarupa, dan arah yang dipilih justru yang paling setia pada konsep PRD: mejanya benar-benar digambar.

## Keputusan

Bendanya yang menentukan artinya, jadi layarnya terbaca sebelum teksnya dibaca.

| Benda | Artinya |
|---|---|
| Meja hijau telur asin | Tempat semuanya tergeletak. Tidak ada data yang ditulis langsung di atasnya, kecuali judul |
| Pagar kayu | Yang ditahan aturan di server, di Panggung dan di Uji Batas |
| Nota putih bergaris sobek | Milik pemilik: yang harus diputuskan, dan rincian uangnya |
| Salinan merah muda | Milik pelanggan: tagihan, halaman bayar, pengiriman |
| Kertas sambung kuning | Arsip: Jejak, aktivitas, dan Audit |
| Cap | Keputusan pemilik. Di kuitansi dan halaman bayar, tanda LUNAS dari toko |
| Mistar tiga warna | Batas: biru otomatis, kuning perlu restu, merah dilarang |
| Tombol tebal | Yang bisa ditekan |
| Sosok Restu, cap kayu bercelemek | Restu yang menyapa, bertanya, atau tidur saat dijeda |

Yang berbeda dari PRD §7:

| PRD | Sekarang | Sebabnya |
|---|---|---|
| Latar krem, kartu putih bersudut 12 px | Meja `#63baab`, kertas bersudut tajam. Sudut bulat hanya untuk tombol dan gelembung chat | Kertas dan tombol langsung terbedakan |
| Jejak gelap, huruf mesin | Kertas kuning, huruf biasa. Huruf mesin hanya di Tampilan teknis | Jejak dibaca pemilik toko, bukan hanya juri teknis |
| Model, token, dan versi Batas Kuasa di kepala Jejak (§7.5) | Hanya di Tampilan teknis, bersama nama alat, nomor aturan, isian, dan hasilnya | Pemilik toko mencari apa yang dikerjakan dan kenapa. Juri teknis menyalakan satu sakelar |
| Skala huruf sampai 36 px | Sampai 58 px untuk jumlah uang, dan 46 px untuk judul halaman depan | Uang adalah isi keputusannya |
| Animasi cap 400 ms | Sosok Restu melompat, mengecap di 420 ms, lalu kembali. Seluruhnya 1 detik | Momen khas produk ini, hanya sesudah pemilik memutuskan |
| Teks menyebut "pemilik" | Di layar pemilik disapa "kamu". Catatan yang tersimpan (Audit, sebab berhenti) kalimatnya netral | Yang membaca layar itu pemiliknya sendiri. Catatan bisa dibaca siapa saja |
| Tanpa sosok | Sosok Restu, paling banyak satu tiap layar | Restu bertanya dengan sopan, dan pemilik tahu siapa yang bertanya |
| Tanpa gambar | Barang dan wajah pelanggan digambar sendiri sebagai SVG | Rak dan daftar lebih cepat dikenali lewat gambar daripada nama |
| Pesanan disaring per status (S5) | Disaring menurut siapa yang harus berbuat: perlu dikemas, belum dibayar, dikirim, selesai | Pemilik mencari pekerjaannya, bukan nama statusnya. Alamat lama dengan `?status=` tetap membuka kelompoknya |

Yang tetap: bahasa warna kendali §7.3 beserta ikon dan teksnya, susunan menu §7.4, isi tiap layar §7.5 selain yang disebut di atas, kalimat tetap §7.7, dan syarat aksesibilitas §7.8.

## Akibatnya

- Tidak ada pustaka, huruf, atau gambar baru dari luar. CSP tidak berubah.
- Warna mejanya lebih gelap daripada krem, jadi di atasnya teks hanya boleh memakai `tinta` (6,6:1). Warna kendali selalu ditaruh di atas kertas. Aturannya ada di [penjelasan tampilan](../penjelasan/tampilan.md).
- Gambar di README dan rekaman Mode Tur dibuat ulang.
- Skema, migrasi, izin, dan batas di mesin kebijakan tidak berubah. Di luar tampilan yang berubah kalimatnya, data bacaan untuk layar, dan kapan langkah terakhir sebuah rencana ditutup ([siklus agen](../penjelasan/siklus-agen.md)).
- Kalau tim lebih menyukai rupa lama, versi sebelum perombakan ini adalah commit `159d8f0`.
