# 0022. Demo menjadi cerita tiga babak, dan menu toko tinggal delapan

**Status:** diusulkan 30 Desember 2026, atas permintaan tim. Menunggu persetujuan tim.

## Konteks

Tim menilai tampilannya sudah bagus, tetapi terlalu rumit: anggota tim sendiri pusing saat pertama membuka demonya, dan menu tokonya terlalu banyak. Alasan Restu dibuat dan bedanya dengan alat lain juga belum tersampaikan.

Yang dihadapi pengunjung baru saat itu: tiga panel berisi teks, karcis Panduan dengan sembilan langkah, dua cara memilih pelanggan, dan 13 menu di konsol. Di halaman depan, alasannya hanya tiga angka persen.

## Keputusan

Fiturnya tidak dikurangi. Yang dikurangi pilihan yang harus dibaca sebelum bisa mulai.

| PRD | Sekarang | Sebabnya |
|---|---|---|
| Panggung: ponsel, Meja pemilik, Jejak (§7.5 S1, §7.9) | Satu layar, tiga pelaku menurut urutan kejadiannya: **Pelanggan**, **Restu**, lalu **Kamu, pemilik toko**. Langkah agen tercetak di bawah sosok Restu, satu baris tiap langkah | Orang mengikuti siapa berbuat apa, bukan membaca tiga panel sekaligus |
| Panduan sembilan langkah | Tiga babak: Sari pesan kopi, Dimas minta diskon, Sari membayar. Enam lainnya di **Percobaan lain** | Tiga babak itu sudah memuat inti produknya. Sisanya untuk yang penasaran |
| Tombol kirim, tombol bayar, dan tombol Panduan terpisah | Satu tombol besar di ponsel, yang tulisannya mengikuti cerita. Ia mengisi pesannya, tetapi pengunjung yang mengirim | Selalu ada satu hal yang jelas untuk ditekan |
| Pelanggan dipilih dari daftar | Dari wajahnya saja | Sebelumnya ada dua cara untuk hal yang sama |
| Di ponsel, tab dibuka sendiri oleh pengunjung | Tabnya berpindah mengikuti ceritanya, sampai pengunjung memilih tab sendiri | Kejadiannya tidak terlewat di tab yang tertutup |
| Menu konsol (§7.4) 13 butir | Delapan. Katalog dibuka dari Pesanan, Pelanggan dari Percakapan, Audit dari Jejak, dan Uji Batas dari Batas Kuasa. Alamat halamannya tetap | Yang dipakai tiap hari tidak bersaing dengan yang sesekali |
| Beranda (S2): aktivitas terbaru selalu tampil | Terlipat di dasar halaman | Yang harus diputuskan dan dibalas yang dicari pemilik |
| Batas Kuasa (S8): semua aturan terbuka | Tuas tingkat otonomi dan soal uang terbuka, tujuh bagian lain di laci. Sekring yang putus membuka lacinya sendiri | Batas uang yang paling sering diatur |
| Halaman depan | Ditambah dua bagian: dua belas pekerjaan untuk satu pesanan, dan satu permintaan diskon yang dijawab tiga cara | Kenapa penting dan apa bedanya terlihat, tanpa paragraf panjang |

Daftar isi toko di bawah Panggung dihapus. Isinya sama dengan Katalog dan Pesanan di konsol.

## Akibatnya

- Audit, Uji Batas, Katalog, dan Pelanggan sekarang satu tekanan lebih dalam. [Panduan juri](../PANDUAN_JURI.md) menyebut jalannya.
- Kalimat ceritanya ada di `src/ui/stage/story.ts`. Data, rute, aturan, dan cara menghitung langkah yang sudah dicoba tidak berubah.
- Perbandingan di halaman depan adalah contoh, dan ditulis begitu. Tidak ada produk lain yang disebut namanya.
- Belum dicoba ke orang yang belum pernah melihat Restu. Itu yang harus membuktikan keputusan ini.
- Kalau tim lebih menyukai susunan lama, versi sebelumnya adalah commit `a542bca`.
