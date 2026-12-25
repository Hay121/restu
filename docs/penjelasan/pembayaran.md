# Tagihan dan pembayaran

Berkas: `src/domain/payments/`, `src/agent/runtime/bills.ts`, `src/integrations/payments/`, `src/app/bayar/`. Tes: `tests/integration/{pesanan,refund,peristiwa,sekali}.test.ts`, `tests/unit/payment-mock.test.ts`.

## Apa

Mengubah draf menjadi tagihan bertautan, tagihan yang dibayar menjadi pesanan lunas, dan pembayaran menjadi *refund* bila pemilik merestuinya. Penyedianya simulasi atau Xendit mode uji, menurut konfigurasi ([integrasi.md](integrasi.md)).

## Kenapa

Pesanan hanya boleh dianggap lunas berdasarkan jawaban penyedia pembayaran. Ucapan pelanggan atau foto bukti transfer tidak pernah cukup. Satu-satunya pengecualian adalah pemilik yang sudah mencocokkan rekeningnya sendiri ([bukti-transfer.md](bukti-transfer.md)). Yang dijaga kode adalah status pesanannya, bukan kalimat agen. Larangan mengaku "sudah lunas" di chat hanya ada di *prompt*.

## Alur

1. **Tautan dibuat dulu** oleh penyedia, di luar transaksi. Kunci permintaannya id pesanan dan totalnya, jadi percobaan ulang menghasilkan tautan yang sama.
2. **Tagihan disimpan** (`createBill`). Draf dikunci dan totalnya diperiksa lagi. Kalau totalnya berubah selagi tautan dibuat, tagihannya batal. Tagihan berlaku 96 jam. Sesudah itu penyapu berkala menutupnya.
3. **Pelanggan membayar** di halaman penyedianya. Halaman simulasi (`/bayar/…`) berlabel jelas dan hanya bisa dibuka dari peramban yang memegang toko demonya.
4. **Lunas** (`markPaid`), dalam satu transaksi: status pesanan dan tagihan berubah, stok yang direservasi menjadi terjual, total belanja pelanggan bertambah, dan semuanya dicatat di audit.

`markPaid` satu-satunya jalan menuju lunas, dan selalu didahului pertanyaan ke penyedianya. Pemicunya bisa *webhook*, *tool* `check_payment_status`, atau penyapu yang menutup tagihan lama. Lanjutannya diurus agen ([pengiriman.md](pengiriman.md)). Uang yang masuk untuk pesanan yang sudah dibatalkan tetap dicatat, lalu agen mengajukan *refund*-nya ke pemilik.

**Refund** (`refund.ts`). Agen hanya menyebut kode pesanan dan, bila sebagian, barangnya. Jumlahnya dihitung server: harga barang sesudah diskon yang dulu diberikan, dan ongkir hanya ikut bila seluruh pesanannya dikembalikan. Bawaannya setiap *refund* perlu restu, dan pemilik boleh mengubah jumlahnya di kartu. Satu pembayaran hanya bisa dikembalikan satu kali. Kalau barangnya belum dikirim, kurirnya dibatalkan dulu dan stoknya kembali. *Refund* tidak pernah diganti simulasi: bila penyedianya menolak, pemilik yang diberi tahu.

## Cara uji

`pnpm test:integration pesanan refund peristiwa sekali`

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau tombol bayar ditekan dua kali, atau *webhook* datang dua kali?** Hanya satu panggilan yang berhasil memindahkan status dari "menunggu bayar" ke "lunas". Yang lain tidak mengubah apa pun, jadi stok tidak terpotong dua kali.
- **Bisakah pelanggan membayar tagihan yang sudah diganti?** Di simulasi tidak. Tagihan lama ditutup saat pesanan barunya dibuat, dan halamannya memberi tahu. Di Xendit tautannya ditutup penyapu lewat API-nya. Kalau sempat dibayar sebelum itu, uangnya tetap tercatat dan diajukan untuk dikembalikan.
- **Bagaimana kalau ia membayar tepat saat agen mengganti pesanannya?** Status tagihan lama ditanyakan ke penyedia sebelum draf disimpan, lalu diperiksa lagi di dalam transaksi. Kalau sudah lunas, draf barunya ditolak sampai agen mengecek pembayaran itu dan tahu bahwa pesanan lamanya tidak bisa diubah lagi.
- **Bagaimana kalau pelanggan yang belum membayar meminta *refund*?** Ditolak dengan aturan INV-03, karena tidak ada pembayaran yang bisa dikembalikan. Pesanan orang lain dijawab dengan kalimat yang sama.
- **Bagaimana kalau prosesnya mati sesudah uangnya dikembalikan?** Permintaannya dicatat sebelum dikirim (`once.ts`). Kalau jawabannya belum tercatat saat run dilanjutkan, permintaannya tidak dikirim lagi, karena mungkin sudah dikerjakan. Pemilik diminta memeriksanya di penyedia. Kalau jawabannya sudah tercatat, nominal di jawaban itulah yang ditulis ke pesanan, juga bila kartu yang baru menyebut nominal lain.
- **Bagaimana kalau pelanggan membayar tepat saat tagihannya habis?** Di Xendit sesinya sudah tertutup, tetapi bisa punya nomor pembayaran. Restu menanyakan pembayaran itu. Baru bila jawabannya berhasil, pesanannya dilunasi.
- **Kenapa alamat tautannya tidak bisa ditebak?** Kodenya HMAC dari id pesanan dan totalnya dengan rahasia server, dipotong menjadi 128 bit.
- **Ke mana catatan pembayaran simulasi disimpan?** Di kolom `payments.raw` di basis data kami sendiri, karena penyedia simulasi tidak punya server. `check_payment_status` membaca kolom itu, seperti nanti bertanya ke Xendit.
