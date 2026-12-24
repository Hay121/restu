# Tagihan dan pembayaran

Berkas: `src/domain/payments/`, `src/integrations/payments/`, `src/app/bayar/`, `src/app/api/demo/simulate/`. Tes: `tests/integration/pesanan.test.ts`, `tests/integration/refund.test.ts`, `tests/integration/panggung.test.ts`, `tests/unit/payment-mock.test.ts`.

## Apa

Mengubah draf menjadi tagihan bertautan, tagihan yang dibayar menjadi pesanan lunas, dan pembayaran menjadi *refund* bila pemilik merestuinya. Penyedianya simulasi atau Xendit mode uji, menurut konfigurasi ([integrasi.md](integrasi.md)).

## Kenapa

Pesanan hanya boleh dianggap lunas berdasarkan jawaban penyedia pembayaran. Ucapan pelanggan atau foto bukti transfer tidak pernah cukup. Yang dijaga kode adalah status pesanannya, bukan kalimat agen. Larangan mengaku "sudah lunas" di chat hanya ada di *prompt*.

## Alur

1. **Tautan dibuat dulu** oleh penyedia, di luar transaksi. Kunci permintaannya id pesanan dan totalnya, jadi percobaan ulang menghasilkan tautan yang sama.
2. **Tagihan disimpan** (`createBill`). Draf dikunci dan totalnya diperiksa lagi. Kalau totalnya berubah selagi tautan dibuat, tagihannya batal. Tagihan berlaku 96 jam, tetapi belum ada kode yang menutup tagihan yang lewat waktu (M3).
3. **Pelanggan membayar** di `/bayar/…`. Halaman itu berlabel simulasi dan hanya bisa dibuka dari peramban yang memegang toko demonya.
4. **Lunas** (`markPaid`), dalam satu transaksi: status pesanan dan tagihan berubah, stok yang direservasi menjadi terjual, total belanja pelanggan bertambah, dan semuanya dicatat di audit.

`markPaid` satu-satunya jalan menuju lunas. Sekarang pemanggilnya dua: *tool* agen `check_payment_status` dan tombol bayar simulasi. *Webhook*, yaitu kabar otomatis dari Xendit, menyusul di M3 lewat fungsi yang sama. Kalau pembayaran masuk untuk pesanan yang sudah dibatalkan, pemilik belum diberi tahu. Kabar itu harus ada sebelum Xendit dipakai.

**Refund** (`refund.ts`). Agen hanya menyebut kode pesanan dan, bila sebagian, barangnya. Jumlahnya dihitung server: harga barang sesudah diskon yang dulu diberikan, dan ongkir hanya ikut bila seluruh pesanannya dikembalikan. Bawaannya setiap *refund* perlu restu, dan pemilik boleh mengubah jumlahnya di kartu. Satu pembayaran hanya bisa dikembalikan satu kali. Kalau barangnya belum dikirim, stoknya kembali.

## Cara uji

`pnpm test:integration pesanan refund panggung`

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau tombol bayar ditekan dua kali, atau *webhook* datang dua kali?** Hanya satu panggilan yang berhasil memindahkan status dari "menunggu bayar" ke "lunas". Yang lain tidak mengubah apa pun, jadi stok tidak terpotong dua kali.
- **Bisakah pelanggan membayar tagihan yang sudah diganti?** Di simulasi tidak. Tagihan lama ditutup saat pesanan barunya dibuat, dan halamannya memberi tahu. Untuk Xendit itu belum cukup, karena tautannya belum ikut ditutup di sisi penyedia.
- **Bagaimana kalau ia membayar tepat saat agen mengganti pesanannya?** Status tagihan lama ditanyakan ke penyedia sebelum draf disimpan, lalu diperiksa lagi di dalam transaksi. Kalau sudah lunas, draf barunya ditolak sampai agen mengecek pembayaran itu dan tahu bahwa pesanan lamanya tidak bisa diubah lagi.
- **Bagaimana kalau pelanggan yang belum membayar meminta *refund*?** Ditolak dengan aturan INV-03, karena tidak ada pembayaran yang bisa dikembalikan. Pesanan orang lain dijawab dengan kalimat yang sama.
- **Bagaimana kalau prosesnya mati sesudah uangnya dikembalikan?** Kunci permintaannya id pembayaran, jadi penyedia simulasi mengembalikan *refund* yang sama, bukan yang kedua. Xendit tidak menjanjikan itu, jadi percobaan ulangnya harus dicegah dulu sebelum Xendit dipakai ([ADR 0007](../adr/0007-penyedia-luar.md)).
- **Kenapa alamat tautannya tidak bisa ditebak?** Kodenya HMAC dari id pesanan dan totalnya dengan rahasia server, dipotong menjadi 128 bit.
- **Ke mana catatan pembayaran simulasi disimpan?** Di kolom `payments.raw` di basis data kami sendiri, karena penyedia simulasi tidak punya server. `check_payment_status` membaca kolom itu, seperti nanti bertanya ke Xendit.
