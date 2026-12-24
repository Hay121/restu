# Pesanan, ongkir, dan stok

Berkas: `src/domain/catalog/`, `src/domain/shipping/`, `src/domain/orders/`, `src/integrations/shipping/`. Tes: `tests/integration/katalog.test.ts`, `tests/integration/pesanan.test.ts`, `tests/unit/shipping-mock.test.ts`.

## Apa

Aturan toko yang mengubah "2 Halimun dan 1 keripik ke Tebet" menjadi draf pesanan dengan harga, ongkir, dan stok yang benar.

## Kenapa

Angka uang dan stok tidak boleh bergantung pada model AI. Model hanya menyebut SKU, jumlah, dan nomor kutipan ongkir. Sisanya dihitung di sini.

## Alur

1. **Cari produk.** Hasilnya harga dan stok yang tersedia, yaitu stok dikurangi yang sudah direservasi. Harga modal tidak pernah dibaca.
2. **Cek ongkir.** Berat paket dihitung dari katalog, lalu ditanyakan ke penyedia kurir. Setiap pilihan disimpan sebagai kutipan yang berlaku 24 jam.
3. **Simpan draf** (`upsertDraftOrder`), semuanya dalam satu transaksi:
   - harga diambil dari katalog dan ongkir dari kutipan yang tujuan serta beratnya sama persis;
   - baris produk dikunci, lalu stoknya direservasi. Kalau kurang, seluruh draf batal;
   - setiap perubahan stok dicatat di `stock_movements`, dan drafnya dicatat di audit.
4. **Ditinggal.** Draf yang tidak ditagih dalam 2 jam dibatalkan dan stoknya dilepas. Di M1 itu terjadi saat run berikutnya di toko yang sama dimulai; penyapu berkala menyusul di M2.

Satu pelanggan punya paling banyak satu pesanan yang belum dibayar. Kalau ia berubah pikiran sesudah ditagih, tagihan lama dibatalkan dan diganti draf baru dalam transaksi yang sama. Sebelum itu penyedia pembayaran ditanya dulu. Bila pesanan yang terakhir dibaca agen sebagai belum dibayar ternyata sudah lunas, draf barunya ditolak sampai agen mengecek pembayaran itu. Sesudahnya draf itu menjadi pesanan tambahan, dan hasil *tool*-nya mengingatkan agen supaya barang yang sudah dibayar tidak ditagih lagi.

Perpindahan status hanya lewat `moveOrder` (`status.ts`). Fungsi itu memeriksa status lama dan menulis yang baru dalam satu perintah basis data, jadi dua proses yang bersamaan tidak bisa sama-sama berhasil.

## Cara uji

`pnpm test:integration pesanan katalog`

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau dua pembeli berebut barang terakhir?** Baris produknya dikunci, jadi yang kedua menunggu lalu melihat stok yang sudah berkurang. Basis data juga menolak reservasi yang melebihi stok.
- **Kenapa stok direservasi sejak draf, bukan sejak dibayar?** Supaya tagihan yang sudah dikirim pasti bisa dipenuhi.
- **Apa yang terjadi bila isi pesanan berubah sesudah ongkir dicek?** Beratnya tidak cocok lagi dengan kutipan, jadi draf ditolak dan agen disuruh mengecek ongkir ulang.
- **Kenapa baris produk dikunci berurutan menurut id?** Dua transaksi yang mengunci barang sama dengan urutan berbeda bisa saling menunggu selamanya.
