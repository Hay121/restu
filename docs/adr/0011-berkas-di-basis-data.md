# 0011. Kuitansi, rekap, dan stok dari berkas

**Status:** diusulkan 25 Desember 2026. Sudah dipakai di cabang `m4/6-dokumen`. Menunggu persetujuan tim.

## Konteks

PRD §5.4 menaruh `create_document`, `read_uploaded_file`, `adjust_stock`, dan `get_sales_summary` di P1. Berkasnya disimpan di tabel `files`, bukan di Supabase Storage. Alasannya ada di [ADR 0017](0017-bukti-transfer.md). Halaman ini hanya mencatat yang khusus untuk dokumen dan stok.

## Keputusan

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Alamat kuitansi | URL bertanda tangan, berlaku 10 menit (§6.7) | Bertanda tangan (HMAC dengan `SESSION_SECRET`) tanpa masa berlaku, di `/kuitansi/…` | Pelanggan bisa membuka kuitansinya besok. Alamatnya tidak bisa dikarang, jadi tidak perlu disimpan, dan tidak perlu fungsi basis data yang melewati RLS |
| Isi kuitansi | Tidak diatur | Tanpa catatan barang, nomor telepon, dan alamat pelanggan | Siapa pun yang menerima tautannya bisa membukanya |
| Kuitansi pesanan yang dilunasi manual | Tidak diatur | Cara bayarnya tertulis "Ke rekening, dipastikan pemilik toko" | Yang memastikannya bukan penyedia pembayaran (INV-05) |
| Kuitansi yang gagal dibuat atau tidak direstui | Tidak diatur | Kabar lunas dan nomor resinya tetap dikirim, tanpa tautan kuitansi | Kuitansi bisa menyusul, sedangkan kabarnya ditunggu pelanggan |
| Rekap di run peristiwa | `create_document` boleh dipakai di peristiwa dan misi (§5.4) | Di run peristiwa hanya kuitansi pelanggannya sendiri. Rekap ditolak saat faktanya dibaca | Cakupan di kode berlaku untuk satu *tool*, sedangkan run peristiwa hanya boleh menyentuh satu percakapan (INV-06) |
| Omzet di rekap | Tidak diatur | Sama dengan Beranda: menurut tanggal bayar, termasuk ongkir, dikurangi yang dikembalikan. Paling lama 31 hari | Dua layar tidak boleh menyebut omzet yang berbeda untuk hari yang sama |
| Isian `adjust_stock` | Tidak diatur | Nama berkas dan SKU yang dikecualikan. Angkanya dibaca kode dari berkasnya | Model bisa salah menyalin angka. Akibatnya stok belum bisa diubah dengan menulis angkanya di perintah misi |
| Isi berkas untuk model | Dibungkus `<isi_berkas>` (§5.12) | Teks selnya tidak dikirim sama sekali. Yang sampai ke model hanya nama dan SKU dari katalog, angka yang sudah diperiksa, dan nomor baris | Teks yang tidak pernah dibaca model tidak bisa memerintahnya |
| Batas bawah stok | Tidak boleh negatif (§5.5) | Tidak boleh kurang dari yang sudah dipesan pelanggan | Itu yang dijaga INV-07. Stok 1 dengan 2 yang sudah dipesan berarti tersedia −1 |
| Stok yang bergeser selagi kartunya menunggu | Tidak diatur | Semua perubahannya batal, lalu agen membaca ulang berkasnya | Kalau ditimpa, penjualan di antaranya hilang dari catatan |
| Penjualan sesudah berkasnya diunggah | Tidak diatur | Dikurangkan dari angka di berkasnya, dan yang dananya kembali sebelum dikirim ditambahkan. Kartunya menyebut barang yang angkanya disesuaikan | Angka di berkasnya benar saat diunggah. Kalau dipakai apa adanya, barang yang sudah laku kembali ke stok dan bisa terjual dua kali |
| Banyaknya perubahan | Tidak diatur | Paling banyak 50 barang untuk satu kartu | Kartu yang lebih panjang tidak akan dibaca |
| Pilihan di Batas Kuasa | Satu pilihan untuk tiap aksi (§7.5 S8) | "Buat dokumen" bisa dibatasi pemilik. "Perbarui stok" tidak masuk daftar, karena selalu bertanya. Batas `stock.auto_adjust_max_units` sudah ditegakkan, tetapi belum punya penggeser | §5.4 menulis "selalu perlu restu", sedangkan §5.5 memberi ambang. Selama ambangnya nol, keduanya sama |
| Pembaca CSV | `papaparse` (§6.2) | Ditulis sendiri, sekitar 40 baris | Yang diperlukan hanya pemisah, tanda petik, dan BOM |
| Jatah unggahan | Hanya jenis dan ukuran (§6.9) | Ditambah 10 berkas sehari untuk satu toko dan 50 untuk satu alamat IP | Ruang basis data gratisnya terbatas, dan satu orang bisa membuat beberapa toko |
| Templat misi | Skenario bernomor 1 sampai 8 (§8.4) | Dua templat baru tidak bernomor dan hanya tampil di kotak perintah | Nomor di Panggung mengikuti skenario PRD |
| Templat "Cek stok menipis dan usulkan pembelian" | Salah satu dari tiga templat P1 (§4.4) | Tidak dibuat | *Tool*-nya, `propose_purchase_order`, termasuk P2 |

## Batas yang diketahui

- Kuitansi (A-04) dan rekap (F-03) lulus sekali dengan Gemini asli. Impor stok belum punya skenario evaluasi, jadi **belum pernah dicoba dengan AI asli**.
- Kuitansi yang sudah dibuat tidak ikut berubah. Kalau dananya dikembalikan sesudah itu, kuitansinya tetap bertulisan LUNAS.
- Mengganti `SESSION_SECRET` mematikan semua tautan kuitansi yang sudah terkirim. Tautannya juga mati bersama tokonya; toko demo berumur 24 jam.
- CSV buatan Restu memakai koma. Excel dengan pengaturan wilayah Indonesia bisa menaruh satu baris di satu kolom; pakai Google Sheets, atau impor lewat menu Data. Berkas yang diunggah boleh memakai koma, titik koma, atau tab.
- `pdf-lib` terakhir dirilis November 2021. Di sini ia hanya menulis PDF, tidak pernah membaca berkas dari luar.
- PDF-nya belum diberi struktur untuk pembaca layar.
