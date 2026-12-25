# *Tool* agen dan penjaganya

Berkas: `src/agent/tools/`, `src/agent/runtime/calls.ts`, `src/agent/guards/`. Tes: `tests/unit/tools.test.ts`, `tests/unit/outbound.test.ts`, `tests/unit/untrusted.test.ts`, `tests/integration/panggilan-tool.test.ts`, `tests/integration/tool-pesanan.test.ts`.

## Apa

*Tool* adalah satu-satunya cara agen berbuat sesuatu. Ada dua puluh empat:

| Jenis | *Tool* |
|---|---|
| Membaca | Cari produk, lihat riwayat pelanggan, cek ongkir, cek pembayaran, baca bukti transfer, lacak kiriman, cari pesanan, ringkasan penjualan, baca berkas stok |
| Mengubah data toko | Simpan draf pesanan, beri diskon, batalkan pesanan, perbarui stok, buat dokumen |
| Uang | Buat tagihan, konfirmasi bayar manual, *refund*, pesan kurir |
| Komunikasi | Kirim pesan, kirim banyak pesan, serahkan ke pemilik, tanya pemilik |
| Lainnya | Susun rencana, jadwalkan tindak lanjut |

Tiap run hanya mendapat *tool* untuk tugasnya. Yang melayani pelanggan tidak bisa mencari pesanan seluruh toko, dan yang mengurus misi tidak bisa membalas chat ([misi.md](misi.md)).

## Kenapa

Model bahasa bisa salah atau dibujuk pelanggan. Karena itu model hanya memilih *tool* dan mengisi argumennya. Harga, ongkir, total, jumlah *refund*, dan pelanggannya selalu diisi kode dari basis data, begitu juga angka di kuitansi dan rekap. Stok baru dibaca kode dari berkas pemilik ([berkas.md](berkas.md)). Barang, jumlah, alamat, dan persen diskon dipilih model, jadi masih bisa salah.

## Alur satu panggilan (`handleCall`)

1. **Periksa argumen** dengan skema Zod. Yang salah dikembalikan ke model untuk diperbaiki.
2. **`load`** membaca fakta dari basis data, misalnya total pesanan.
3. **`lookUp`**, bila perlu, menanyakan harga terbaru ke layanan luar. Lalu **`rule`** dan mesin kebijakan memutuskan. Kalau perlu restu, **`card`** menyusun isi Kartu Restu dan run-nya tidur. Keputusannya dicatat sebelum aksinya dikerjakan.
4. **`callOut`** memanggil layanan luar, di luar transaksi.
5. **`run`** mengubah data dan menyimpan hasilnya dalam satu transaksi.

Urutannya ada di satu tempat, jadi tidak ada *tool* yang bisa lupa bertanya ke mesin kebijakan. Aksi tulis dalam satu giliran dikerjakan berurutan. Begitu satu gagal atau harus diputuskan pemilik, yang menyusul dilewati dan disusun ulang model.

**Penjaga teks masuk** (`untrusted.ts`): chat pelanggan dibungkus penanda dan kurung sudutnya diganti, supaya dibaca model sebagai data, bukan perintah. Satu pesan selalu satu baris di riwayat, jadi baris "Pemilik toko:" tidak bisa dipalsukan.

**Penjaga pesan keluar** (`outbound.ts`): setiap nominal dan persen di pesan harus pernah diberikan server ke model pada run itu. "Diskon 50%" yang belum disetujui ditolak, lalu model menulis ulang pesannya. Tautan dan nomor resi juga ditolak; keduanya ditempelkan server. Pesan yang meminta pembayaran juga selalu memuat totalnya: bila model lupa menulisnya, server menambahkan baris "Total: Rp204.000" di atas tautannya. Penjaga ini membaca pola teks, jadi tidak sempurna: "9000" tanpa Rp, "10 rebu", dan "diskon 20" tanpa tanda persen masih lolos.

## Menambah *tool*

Tulis berkasnya beserta aturan (`rule`) dan kartunya (`card`), daftarkan di `registry.ts`, tambah namanya di `tests/unit/tools.test.ts`, dan beri contoh argumen di `tests/integration/gerbang.test.ts`. Pada tingkat Mandat, *tool* tanpa `rule` langsung jalan, jadi aturannya perlu tes sendiri.

## Pertanyaan yang mungkin diajukan juri

- **Bisakah pelanggan menyuruh agen memberi harga lain?** Tidak ada *tool* yang menerima harga. Yang bisa diminta hanya persen diskon, dan itu melewati Batas Kuasa.
- **Bisakah agen membuka pesanan pelanggan lain?** Tidak. Id pelanggan diambil dari run, bukan dari model, lalu dicocokkan dengan kode pesanannya (`findOrder`). Pesanan orang lain dianggap tidak ada. Data toko lain ditutup basis data ([isolasi-tenant.md](isolasi-tenant.md)).
- **Kenapa layanan luar dipanggil di luar transaksi?** Transaksi yang menunggu jaringan menahan kunci dan koneksi, jadi pengunjung lain ikut menunggu.
- **Bagaimana kalau tautan bayar sudah dibuat tetapi prosesnya mati?** Percobaan berikutnya memakai kunci permintaan yang sama, jadi penyedia simulasi mengembalikan tautan yang sama. Xendit bisa membuat tautan kedua, tetapi yang pertama tidak dipegang siapa pun dan kedaluwarsa sendiri.
