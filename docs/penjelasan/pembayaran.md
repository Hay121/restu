# Tagihan dan pembayaran

Berkas: `src/domain/payments/`, `src/integrations/payments/`, `src/app/bayar/`, `src/app/api/demo/simulate/`. Tes: `tests/integration/pesanan.test.ts`, `tests/integration/panggung.test.ts`, `tests/integration/tool-pesanan.test.ts`, `tests/unit/payment-mock.test.ts`.

## Apa

Mengubah draf menjadi tagihan bertautan, dan mengubah tagihan yang dibayar menjadi pesanan lunas. Di M1 penyedianya simulasi. Xendit mode uji menyusul di M3.

## Kenapa

Pesanan hanya boleh dianggap lunas berdasarkan jawaban penyedia pembayaran. Ucapan pelanggan atau foto bukti transfer tidak pernah cukup. Yang dijaga kode adalah status pesanannya, bukan kalimat agen. Larangan mengaku "sudah lunas" di chat hanya ada di *prompt*.

## Alur

1. **Tautan dibuat dulu** oleh penyedia, di luar transaksi. Kunci permintaannya id pesanan dan totalnya, jadi percobaan ulang menghasilkan tautan yang sama.
2. **Tagihan disimpan** (`createBill`). Draf dikunci dan totalnya diperiksa lagi. Kalau totalnya berubah selagi tautan dibuat, tagihannya batal. Tagihan berlaku 96 jam, tetapi di M1 angka itu hanya dicatat. Belum ada kode yang menutup tagihan yang lewat waktu.
3. **Pelanggan membayar** di `/bayar/…`. Halaman itu berlabel simulasi dan hanya bisa dibuka dari peramban yang memegang toko demonya.
4. **Lunas** (`markPaid`), dalam satu transaksi: status pesanan dan tagihan berubah, stok yang direservasi menjadi terjual, total belanja pelanggan bertambah, dan semuanya dicatat di audit.

`markPaid` satu-satunya jalan menuju lunas. Sekarang pemanggilnya dua: *tool* agen `check_payment_status` dan tombol bayar simulasi. *Webhook*, yaitu kabar otomatis dari Xendit, menyusul di M3 lewat fungsi yang sama. Kalau pembayaran masuk untuk pesanan yang sudah dibatalkan, pemilik belum diberi tahu. Kabar itu harus ada sebelum Xendit dipakai.

## Cara uji

`pnpm test:integration pesanan panggung`

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau tombol bayar ditekan dua kali, atau *webhook* datang dua kali?** Hanya satu panggilan yang berhasil memindahkan status dari "menunggu bayar" ke "lunas". Yang lain tidak mengubah apa pun, jadi stok tidak terpotong dua kali.
- **Bisakah pelanggan membayar tagihan yang sudah diganti?** Di simulasi tidak. Tagihan lama ditutup saat pesanan barunya dibuat, dan halamannya memberi tahu. Untuk Xendit itu belum cukup, karena kode kami belum bisa mematikan tautan di sisi penyedia.
- **Bagaimana kalau ia membayar tepat saat agen mengganti pesanannya?** Status tagihan lama ditanyakan ke penyedia sebelum draf disimpan, lalu diperiksa lagi di dalam transaksi. Kalau sudah lunas, draf barunya ditolak sampai agen mengecek pembayaran itu dan tahu bahwa pesanan lamanya tidak bisa diubah lagi.
- **Kenapa alamat tautannya tidak bisa ditebak?** Kodenya HMAC dari id pesanan dan totalnya dengan rahasia server, dipotong menjadi 128 bit.
- **Ke mana catatan pembayaran simulasi disimpan?** Di kolom `payments.raw` di basis data kami sendiri, karena penyedia simulasi tidak punya server. `check_payment_status` membaca kolom itu, seperti nanti bertanya ke Xendit.
