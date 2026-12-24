# *Tool* agen dan penjaganya

Berkas: `src/agent/tools/`, `src/agent/runtime/calls.ts`, `src/agent/guards/`. Tes: `tests/unit/tools.test.ts`, `tests/unit/outbound.test.ts`, `tests/unit/untrusted.test.ts`, `tests/integration/panggilan-tool.test.ts`, `tests/integration/tool-pesanan.test.ts`.

## Apa

*Tool* adalah satu-satunya cara agen berbuat sesuatu. Ada delapan di M1: menyusun rencana, mencari produk, melihat riwayat pelanggan, cek ongkir, membuat draf, membuat tagihan, cek pembayaran, dan mengirim pesan.

## Kenapa

Model bahasa bisa salah atau dibujuk pelanggan. Karena itu model hanya memilih *tool* dan mengisi argumennya. Harga, total, dan siapa pelanggannya selalu diisi kode dari basis data.

## Alur satu panggilan (`handleCall`)

1. **Periksa argumen** dengan skema Zod. Yang salah dikembalikan ke model untuk diperbaiki.
2. **`load`** membaca fakta dari basis data, misalnya total pesanan.
3. **`rule`** dan mesin kebijakan memutuskan: otomatis, perlu restu, atau dilarang. Keputusannya dicatat sebelum apa pun dikerjakan.
4. **`callOut`** memanggil layanan luar, di luar transaksi.
5. **`run`** mengubah data dan menyimpan hasilnya dalam satu transaksi.

Urutan ini ada di satu tempat, bukan di tiap *tool*, jadi tidak ada *tool* yang bisa lupa bertanya ke mesin kebijakan.

Satu giliran model bisa berisi beberapa aksi tulis. Semuanya dikerjakan berurutan, dan yang menyusul kegagalan dilewati. Permintaan kembar tidak menghasilkan dua draf, dua tagihan, atau dua pesan yang sama.

**Penjaga teks masuk** (`untrusted.ts`): chat pelanggan dibungkus penanda dan kurung sudutnya diganti, supaya dibaca model sebagai data, bukan perintah. Di riwayat (`prompts/context.ts`), satu pesan selalu satu baris, jadi pelanggan tidak bisa menambah baris palsu yang diawali "Pemilik toko:".

**Penjaga pesan keluar** (`outbound.ts`): setiap nominal di pesan harus pernah diberikan server ke model pada run itu, entah ditulis "Rp85.000", "85 ribu", atau "85000". Nominal yang ditulis dengan kata, misalnya "dua ratus ribu", ditolak. Tautan tidak boleh ditulis model; tautan bayar ditempelkan server.

Penjaga ini membaca pola teks, jadi tidak sempurna. Tulisan seperti "9000" tanpa Rp, "10 rebu", "seribu", "cepek", dan "diskon 50%" masih lolos. Sebaliknya, kode pos berakhiran 00 disangka nominal, dan "Jl.Mawar/Gang 2" tanpa spasi disangka tautan. Yang dijamin benar adalah pesanan dan tagihannya, karena angkanya tidak pernah datang dari model.

## Menambah *tool*

Tulis berkasnya, daftarkan di `registry.ts`, tambah namanya di `tests/unit/tools.test.ts`, dan beri contoh argumen di `tests/integration/gerbang.test.ts`. Tes itu otomatis memeriksa bahwa *tool* baru tidak jalan tanpa restu.

## Pertanyaan yang mungkin diajukan juri

- **Bisakah pelanggan menyuruh agen memberi harga lain?** Tidak ada *tool* yang menerima harga, jadi pesanan dan tagihannya selalu memakai harga katalog. Nominal karangan di dalam pesan disaring penjaga pesan keluar.
- **Bisakah agen membuka pesanan pelanggan lain?** Tidak. Id pelanggan diambil dari run, bukan dari model. Kode pesanan milik orang lain dijawab sama seperti pesanan yang tidak ada.
- **Kenapa layanan luar dipanggil di luar transaksi?** Transaksi yang menunggu jawaban jaringan menahan kunci dan koneksi. Akibatnya semua pengunjung lain ikut menunggu.
- **Bagaimana kalau tautan bayar sudah dibuat tetapi prosesnya mati?** Percobaan berikutnya memakai kunci yang sama (id pesanan dan totalnya), jadi penyedia mengembalikan tautan yang sama.
