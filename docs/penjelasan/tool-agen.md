# *Tool* agen dan penjaganya

Berkas: `src/agent/tools/`, `src/agent/runtime/calls.ts`, `src/agent/guards/`. Tes: `tests/unit/tools.test.ts`, `tests/unit/outbound.test.ts`, `tests/unit/untrusted.test.ts`, `tests/integration/panggilan-tool.test.ts`, `tests/integration/tool-pesanan.test.ts`.

## Apa

*Tool* adalah satu-satunya cara agen berbuat sesuatu. Ada delapan di M1. Tiga digolongkan tulis: membuat draf, membuat tagihan, dan mengirim pesan. Empat digolongkan baca: mencari produk, melihat riwayat pelanggan, cek ongkir, dan cek pembayaran. Satu lagi menyusun rencana.

## Kenapa

Model bahasa bisa salah atau dibujuk pelanggan. Karena itu model hanya memilih *tool* dan mengisi argumennya. Harga, ongkir, total, dan pelanggannya selalu diisi kode dari basis data. Barang, jumlah, dan alamat dipilih model, jadi masih bisa salah.

## Alur satu panggilan (`handleCall`)

1. **Periksa argumen** dengan skema Zod. Yang salah dikembalikan ke model untuk diperbaiki.
2. **`load`** membaca fakta dari basis data, misalnya total pesanan.
3. **`rule`** dan mesin kebijakan memutuskan: otomatis, perlu restu, atau dilarang. Keputusannya dicatat sebelum aksinya dikerjakan.
4. **`callOut`** memanggil layanan luar, di luar transaksi.
5. **`run`** mengubah data dan menyimpan hasilnya dalam satu transaksi.

Urutannya ada di satu tempat, jadi tidak ada *tool* yang bisa lupa bertanya ke mesin kebijakan.

Aksi tulis dalam satu giliran dikerjakan berurutan, dan yang menyusul kegagalan dilewati. Permintaan kembar tidak menghasilkan dua draf, dua tagihan, atau dua pesan yang sama berturut-turut.

**Penjaga teks masuk** (`untrusted.ts`): chat pelanggan dibungkus penanda dan kurung sudutnya diganti, supaya dibaca model sebagai data, bukan perintah. Satu pesan selalu satu baris di riwayat, jadi baris "Pemilik toko:" tidak bisa dipalsukan.

**Penjaga pesan keluar** (`outbound.ts`): setiap nominal di pesan harus pernah diberikan server ke model pada run itu. Nominal yang hanya disebut pelanggan, atau ditulis dengan kata seperti "dua ratus ribu", ditolak, lalu model menulis ulang pesannya. Tautan juga ditolak; tautan bayar ditempelkan server.

Penjaga ini membaca pola teks, jadi tidak sempurna. "9000" tanpa Rp, "10 rebu", dan "diskon 50%" masih lolos. Nominal yang benar untuk barang yang salah juga lolos, misalnya ongkir Rp10.000 ditulis sebagai harga kopi. Sebaliknya, kode pos berakhiran 00 disangka nominal.

## Menambah *tool*

Tulis berkasnya beserta aturannya (`rule`), daftarkan di `registry.ts`, tambah namanya di `tests/unit/tools.test.ts`, dan beri contoh argumen di `tests/integration/gerbang.test.ts`. Tes gerbang itu hanya memeriksa tingkat Pantau dan Dampingi. Pada tingkat Mandat, *tool* tanpa `rule` langsung jalan, jadi aturannya perlu tes sendiri.

## Pertanyaan yang mungkin diajukan juri

- **Bisakah pelanggan menyuruh agen memberi harga lain?** Tidak ada *tool* yang menerima harga, jadi pesanan dan tagihannya selalu memakai harga katalog. Nominal karangan di pesan disaring, walau tidak sempurna.
- **Bisakah agen membuka pesanan pelanggan lain?** Tidak. Id pelanggan diambil dari run, bukan dari model, lalu dicocokkan dengan kode pesanannya (`findCustomerOrder` di `src/domain/orders/find.ts`). Pesanan orang lain dianggap tidak ada. Data toko lain ditutup basis data ([isolasi-tenant.md](isolasi-tenant.md)).
- **Kenapa cek pembayaran tanpa restu, padahal bisa menandai pesanan lunas?** Model hanya menyebut kode pesanannya. Yang menjawab lunas atau belum adalah penyedia pembayaran, bukan ucapan pelanggan.
- **Kenapa layanan luar dipanggil di luar transaksi?** Transaksi yang menunggu jaringan menahan kunci dan koneksi, jadi pengunjung lain ikut menunggu.
- **Bagaimana kalau tautan bayar sudah dibuat tetapi prosesnya mati?** Percobaan berikutnya memakai kunci permintaan yang sama, jadi penyedia simulasi mengembalikan tautan yang sama. Untuk Xendit itu baru dipastikan di M3. Kalau pelanggan membayar tepat saat pesanannya diganti, lihat [pembayaran.md](pembayaran.md).
