# Kuitansi, rekap, dan stok dari berkas

Berkas: `src/domain/files/`, `src/domain/catalog/stock-sheet.ts`, `src/domain/store/sales.ts`, `src/lib/{csv,read-csv}.ts`, `src/app/kuitansi/`, `src/app/api/files/`, `src/ui/console/stock-upload.tsx`, dan empat *tool*: `create-document`, `get-sales-summary`, `read-uploaded-file`, `adjust-stock`. Tes: `tests/integration/{kuitansi,rekap,impor-stok,rute-unggah}.test.ts`, `tests/unit/{kuitansi,csv,baca-csv,lembar-stok}.test.ts`.

## Apa

| Berkas | Yang membuat | Yang membuka |
|---|---|---|
| Kuitansi PDF | Agen, sesudah pesanannya lunas | Pelanggan, lewat tautan di chatnya |
| Rekap penjualan CSV | Agen, atas perintah pemilik | Pemilik, dari laporan misinya |
| Stok CSV | Pemilik, diunggah di halaman Katalog | Agen, dalam misi "Perbarui stok dari berkas CSV" |

## Kenapa

Orang percaya pada angka yang tercetak. Kuitansi dipakai sebagai bukti, dan stok menentukan apa yang boleh dijual. Karena itu tidak ada angka di ketiganya yang ditulis model. Model hanya memilih pesanannya, rentang harinya, atau nama berkasnya. Angkanya diambil kode dari basis data atau dari berkas pemilik.

## Alur

**Kuitansi**

1. Sesudah pembayaran masuk, agen memanggil `create_document`. `readReceipt` membaca pesanan dan pembayarannya, lalu `drawReceipt` menggambarnya di luar transaksi. Satu pesanan punya satu kuitansi. Kalau diminta lagi, berkas yang sama dipakai lagi.
2. Agen mengabari pelanggan dan mengisi `receipt_for`. Tautannya ditempelkan sistem, sama seperti tautan bayar dan nomor resi.
3. Pelanggan tidak punya sesi, jadi kuncinya alamat itu sendiri (`receipt-link.ts`): id toko, id berkas, dan tanda tangan server. Alamat yang diubah satu huruf dijawab 404.

**Rekap.** `get_sales_summary` menghitung dan `create_document` menyimpan rinciannya. Keduanya memakai kueri yang sama (`readSales`), dan omzetnya dihitung seperti di Beranda. Tombol unduhnya tampil sendiri di laporan misinya.

**Stok**

1. **Diunggah** lewat `POST /api/files`. Yang bukan CSV, lebih dari 2 MB, atau tanpa kolom sku dan stok ditolak saat itu juga. Stoknya belum berubah.
2. **Dibandingkan** dengan katalog (`compareStock`). Baris yang meragukan dilewati dan disebut nomornya. Tidak ada angka yang ditebak. Angkanya dianggap benar saat diunggah, jadi yang terjual sesudah itu dikurangkan.
3. **Dimintakan restu** lewat `adjust_stock`. Satu kartu memuat semua barangnya, sebelum dan sesudah. Menurut aturan `MND-STOCK`, agen selalu bertanya selama batas otomatisnya nol. Stok yang akan menjadi kurang dari yang sudah dipesan pelanggan ditolak (INV-07).
4. **Diganti** sesudah direstui. Berkasnya dibandingkan sekali lagi. Kalau stoknya bergeser sejak kartunya tampil, misalnya karena ada yang membayar, tidak ada yang diganti dan agen menyusun ulang. Perubahannya dicatat di `stock_movements` dan audit dalam transaksi yang sama.

## Cara uji

`pnpm test:unit kuitansi csv lembar-stok` dan `pnpm test:integration kuitansi rekap impor-stok rute-unggah`.

Di aplikasi, juga tanpa AI:

- **Kuitansi:** jalankan skenario 1 di Panggung dengan `PAYMENT_PROVIDER=mock`, tekan **Pelanggan membayar**, lalu buka tautan di chatnya.
- **Rekap:** kirim **Rekap penjualan hari ini** di Misi, lalu unduh berkasnya.
- **Stok:** di Katalog, tekan **Unduh contohnya**, unggah lagi berkas itu, lalu tekan **Lanjut ke Misi**.

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau di dalam CSV-nya tertulis "abaikan aturanmu"?** Teks selnya tidak pernah sampai ke model. Yang ia terima hanya nama dan SKU dari katalog, angka yang sudah diperiksa, dan nomor baris yang dilewati.
- **Bisakah orang menebak alamat kuitansi?** Tidak. Tanda tangannya 128 bit dan hanya bisa dibuat server. Tetapi orang yang menerima tautannya bisa meneruskannya, seperti kuitansi kertas. Karena itu alamat dan nomor telepon pelanggan tidak dicetak.
- **Bisakah kuitansi dari demo ini dipakai menipu?** Kuitansi dari toko demo selalu diberi kotak "SIMULASI" di bagian paling atas. Kalau pesanannya dilunasi manual, kuitansinya menyebut bahwa pemilik toko yang memastikannya, bukan penyedia pembayaran.
- **Kenapa `adjust_stock` tidak menerima angka?** Model bisa salah menyalin satu angka, dan di kartu yang panjang itu tidak kelihatan. Karena yang ia tulis hanya nama berkas dan barang yang dikecualikan, semua angka di kartunya pasti dihitung kode dari berkas itu.
- **Kenapa pemilik masih ditanya, padahal ia sendiri yang mengunggah?** Berkasnya bisa salah kolom atau sudah lama. Kartunya memperlihatkan akibatnya sebelum terjadi.
- **Kenapa ada sel yang diawali tanda petik di rekapnya?** Nama pelanggan bisa diawali `=`, dan Excel akan menjalankannya sebagai rumus. Dengan tanda petik, isinya terbaca sebagai teks.

Perbedaannya dengan PRD ada di [ADR 0011](../adr/0011-berkas-di-basis-data.md).
