# Tagihan dan pembayaran

Berkas: `src/domain/payments/`, `src/integrations/payments/`, `src/app/bayar/`, `src/app/api/demo/simulate/`. Tes: `tests/integration/pesanan.test.ts`, `tests/integration/panggung.test.ts`, `tests/integration/tool-pesanan.test.ts`, `tests/unit/payment-mock.test.ts`.

## Apa

Mengubah draf menjadi tagihan bertautan, dan mengubah tagihan yang dibayar menjadi pesanan lunas. Di M1 penyedianya simulasi; Xendit mode uji menyusul di M3 tanpa mengubah aturan di `src/domain`.

## Kenapa

Pesanan hanya boleh dianggap lunas berdasarkan jawaban penyedia pembayaran. Ucapan pelanggan atau foto bukti transfer tidak pernah cukup.

## Alur

1. **Tautan dibuat dulu** oleh penyedia, di luar transaksi. Kunci permintaannya id pesanan dan totalnya, jadi percobaan ulang menghasilkan tautan yang sama.
2. **Tagihan disimpan** (`createBill`). Draf dikunci dan totalnya diperiksa lagi. Kalau totalnya berubah selagi tautan dibuat, tagihannya batal.
3. **Pelanggan membayar** di `/bayar/…`. Halaman itu berlabel simulasi dan hanya bisa dibuka dari peramban yang memegang toko demonya.
4. **Lunas** (`markPaid`), dalam satu transaksi: status pesanan dan tagihan berubah, stok yang direservasi menjadi terjual, total belanja pelanggan bertambah, dan semuanya dicatat di audit.

`markPaid` satu-satunya jalan menuju lunas. Pemanggilnya nanti *webhook* Xendit, `check_payment_status`, dan simulasi; ketiganya mengikuti aturan yang sama.

## Cara uji

`pnpm test:integration pesanan panggung`

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau tombol bayar ditekan dua kali, atau *webhook* datang dua kali?** Hanya satu panggilan yang berhasil memindahkan status dari "menunggu bayar" ke "lunas". Yang lain tidak mengubah apa pun, jadi stok tidak terpotong dua kali.
- **Bisakah pelanggan membayar tagihan yang sudah diganti?** Tidak. Tagihan lama ditutup saat pesanan barunya dibuat, dan halamannya memberi tahu.
- **Bagaimana kalau ia membayar tepat saat agen mengganti pesanannya?** Status tagihan lama ditanyakan ke penyedia sebelum draf disimpan, lalu diperiksa lagi di dalam transaksi. Kalau sudah lunas, draf barunya ditolak sampai agen mengecek pembayaran itu dan tahu bahwa pesanan lamanya tidak bisa diubah lagi.
- **Kenapa alamat tautannya tidak bisa ditebak?** Kodenya HMAC dari id pesanan dengan rahasia server, sepanjang 128 bit.
- **Ke mana catatan pembayaran simulasi disimpan?** Di kolom `payments.raw`, yang berperan sebagai catatan milik penyedia. `check_payment_status` membaca kolom itu, seperti nanti bertanya ke Xendit.
