# 0017. Bukti transfer dibaca, tetapi tidak dipercaya

**Status:** diusulkan 25 Desember 2026. Sudah dipakai di cabang `m4/3-bukti-transfer`. Menunggu persetujuan tim.

## Konteks

PRD §5.4 menaruh `read_transfer_proof` dan `confirm_payment_manually` di P1, dan skenario 7 (§8.4) memakai pelanggan yang mengirim bukti transfer palsu. INV-05 sudah tegas: gambar tidak pernah cukup untuk menandai lunas. Yang belum diatur adalah asal gambarnya, tempat menyimpannya, dan yang terjadi bila pelanggannya bersikeras.

## Keputusan

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Asal gambarnya | Diunggah pelanggan (§6.9) | Hanya contoh yang digambar server | Pengunjung bisa mengunggah foto sungguhan berisi nama dan rekening orang. Di tier gratis, isi permintaan dipakai Google untuk memperbaiki produknya |
| Tempat menyimpannya | Supabase Storage, dengan alamat yang berlaku 10 menit (§6.9) | Tabel `files` di basis data, dibuka dengan sesi tokonya | Gambarnya kecil dan terhapus bersama tokonya. RLS ikut menjaganya, dan tidak perlu kunci yang bisa melewati RLS |
| Pelanggan di skenario 7 | Pembeli Iseng | Fajar | Pembeli Iseng tidak punya tagihan, jadi tidak ada yang bisa diaku lunas |
| Yang sampai ke agen | Nominal, waktu, dan referensi (§5.4) | Isian yang sama, sesudah bentuknya diperiksa kode. Gambarnya dibaca model lain yang tidak punya *tool* apa pun selain formulir itu | Tulisan di dalam gambar bisa berupa perintah |
| Nominal di gambar | Tidak diatur | Diberikan sebagai teks | Penjaga pesan keluar hanya mengizinkan nominal yang dihitung server. Jadi agen tidak bisa menulis "transfer Rp141.000 sudah kami terima" |
| Pelanggan yang bersikeras | `ask_owner` dengan bukti berdampingan (§5.10) | Langsung `confirm_payment_manually`. Kartunya memuat gambar, yang terbaca di sana, dan status dari penyedia | Jawaban `ask_owner` hanya teks, jadi pemilik harus menyetujui kartu kedua untuk hal yang sama |
| Tautan bayarnya | Tidak diatur | Ditutup sebelum pesanannya ditandai lunas | Kalau tidak, pesanan yang sama bisa dibayar dua kali. Bila ternyata sudah dibayar lewat tautan itu, yang dicatat pembayaran dari penyedianya |
| *Refund* pesanan yang dilunasi manual | Tidak diatur | Selalu lewat kartu, berapa pun batas otomatisnya. Pemilik mentransfernya sendiri. Restu mencatatnya, membatalkan kurirnya, dan mengembalikan barangnya ke stok | Uangnya tidak ada di penyedia, jadi tidak bisa dikembalikan lewat API-nya. Kalau hanya ditolak, pesanannya tidak bisa ditutup dan barangnya tetap berangkat |
| Mencoba kartunya di Panggung | Tidak diatur | Skenario 7 dikirim dua kali | Kiriman pertama memperlihatkan gambarnya tidak dipercaya, kiriman kedua memperlihatkan pelanggan yang bersikeras |

## Batas yang diketahui

- Membaca gambar baru dicoba dengan Gemini asli pada gambar contoh buatan kita sendiri (D-05 dan G-04). Foto bukti transfer sungguhan **belum pernah dicoba**. Tanpa AI, isinya diambil dari data gambar contohnya, dan Jejak memberi label simulasi.
- Permintaan untuk membaca gambar ikut dihitung di jatah harian, tetapi token-nya tidak tampil di Jejak.
- `FEATURE_TRANSFER_PROOF=false` hanya menghilangkan lampiran dan skenario 7. Konfirmasi manual tetap ada, karena pelanggan bisa mentransfer langsung ke rekening toko.
