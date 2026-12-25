# Pesanan, ongkir, dan stok

Berkas: `src/domain/catalog/`, `src/domain/shipping/`, `src/domain/orders/`, `src/integrations/shipping/`. Tes: `tests/integration/katalog.test.ts`, `tests/integration/pesanan.test.ts`, `tests/unit/shipping-mock.test.ts`.

## Apa

Aturan toko yang mengubah "2 Halimun dan 1 keripik ke Tebet" menjadi draf pesanan dengan harga, ongkir, dan stok yang benar.

## Kenapa

Angka uang dan stok tidak boleh bergantung pada model AI. Model mengisi SKU (kode barang), jumlah, catatan, alamat tujuan, dan nomor kutipan ongkir, tetapi tidak punya isian untuk harga atau total. Semua angka uang dihitung di sini.

## Alur

1. **Cari produk.** Hasilnya harga dan stok yang tersedia, yaitu stok dikurangi yang sudah direservasi. Harga modal tidak pernah dikirim ke agen.
2. **Cek ongkir.** Berat paket dihitung dari katalog, lalu ditanyakan ke penyedia kurir. Setiap pilihan disimpan sebagai kutipan yang berlaku 24 jam.
3. **Simpan draf** (`upsertDraftOrder` di `draft.ts`), semuanya dalam satu transaksi:
   - harga diambil dari katalog dan ongkir dari kutipan yang kode pos serta beratnya sama persis;
   - totalnya harga barang dikurangi diskon, lalu ditambah ongkir (`calculateTotals` di `src/lib/money.ts`). Diskon baru diberikan sesudah draf tersimpan, lewat *tool*-nya sendiri;
   - baris produk dikunci, lalu stoknya direservasi. Kalau kurang, tidak ada yang tersimpan dan draf sebelumnya tetap seperti semula;
   - setiap perubahan stok dicatat di `stock_movements`, dan drafnya dicatat di audit.
4. **Ditinggal.** Draf yang tidak ditagih dalam 2 jam sejak terakhir disimpan atau didiskon dibatalkan dan stoknya dilepas, kecuali percakapannya masih dikerjakan agen atau menunggu keputusan pemilik. Itu dikerjakan penyapu berkala tiap menit, dan juga saat run berikutnya di toko yang sama dimulai. Pesanan yang sudah ditagih baru dibatalkan sesudah tagihannya lewat waktu **dan** penyedia pembayaran memastikan uangnya memang belum masuk. Sampai saat itu stoknya tetap tertahan (`closeOldBills`).

**Dibatalkan.** Pelanggan atau pemilik bisa meminta agen membatalkan pesanan yang belum dibayar (`cancel_order`). Penyedia pembayaran ditanya dulu, lalu stoknya dilepas dan tautannya ditutup. Yang sudah dibayar tidak lewat sini: membatalkannya berarti mengeluarkan uang, jadi jalannya hanya *refund* ([ADR 0016](../adr/0016-tool-pesanan-m4.md)).

**Stok hasil hitungan pemilik** masuk lewat berkas CSV, dan baru berlaku sesudah direstui. Angkanya tidak pernah boleh kurang dari yang sudah dipesan ([berkas.md](berkas.md)).

Satu pelanggan punya paling banyak satu pesanan yang belum dibayar. Kalau ia berubah pikiran sesudah ditagih, tagihan lama dibatalkan dan diganti draf baru dalam transaksi yang sama. Sebelum itu penyedia pembayaran ditanya dulu. Dari langkah yang tersimpan di run itu, kode tahu pesanan mana yang dikira agen belum dibayar. Kalau ternyata sudah lunas, draf barunya ditolak sampai agen mengecek pembayarannya. Sesudah itu drafnya menjadi pesanan tambahan, dan hasil *tool*-nya mengingatkan agen supaya barang yang sudah dibayar tidak ditagih lagi. Itu hanya pengingat, bukan larangan di kode.

Perpindahan status hanya lewat `moveOrder` (`status.ts`). Fungsi itu memeriksa status lama dan menulis yang baru dalam satu perintah basis data, jadi dua proses yang bersamaan tidak bisa sama-sama berhasil.

## Cara uji

`pnpm test:integration pesanan katalog`

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau dua pembeli berebut barang terakhir?** Baris produknya dikunci, jadi yang kedua menunggu lalu melihat stok yang sudah berkurang. Basis data juga menolak reservasi yang melebihi stok (`products_stock_available` di `schema.ts`). Tes "dua percakapan yang berebut barang terakhir tidak bisa sama-sama menang" menjalankan dua draf serentak.
- **Kenapa stok direservasi sejak draf, bukan sejak dibayar?** Supaya tagihan yang sudah dikirim pasti bisa dipenuhi.
- **Apa yang terjadi bila isi pesanan berubah sesudah ongkir dicek?** Kalau berat total atau kode posnya berubah, kutipannya ditolak dan agen disuruh mengecek ongkir ulang. Kalau beratnya sama, misalnya Halimun diganti Gayo, kutipannya tetap berlaku karena ongkirnya juga sama.
- **Kenapa baris produk dikunci berurutan menurut id?** Dua transaksi yang mengunci barang sama dengan urutan berbeda bisa saling menunggu, lalu PostgreSQL menggagalkan salah satunya. Dengan urutan yang sama, itu tidak terjadi.
