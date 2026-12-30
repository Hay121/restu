# Pembayaran masuk sampai paket tiba

Berkas: `src/agent/runtime/{events,inbox,bills,parcels,once}.ts`, `src/domain/shipping/`, `src/domain/events/`, `src/agent/tools/{book-courier,track-shipment}.ts`, `src/app/api/webhooks/`. Tes: `peristiwa`, `kurir`, `lacak-kiriman`, `refund-kurir`, `sekali`, dan `rute-webhook` di `tests/integration/`.

## Apa

Yang terjadi sesudah pelanggan membayar: pesanannya dilunasi, kurirnya dipesan agen, pelanggan menerima nomor resi, lalu kabar paketnya sampai tiba. Tidak ada orang yang perlu menekan apa pun, kecuali aturannya meminta restu.

## Kenapa

Kabar dari luar bisa datang dua kali, terlambat, atau palsu. AI-nya pun bisa sedang mati. Karena itu faktanya dicatat kode lebih dulu, dan agen hanya mengurus lanjutannya. Uang yang sudah masuk tetap tercatat walau tidak ada model yang bisa dipanggil.

## Alur

1. **Kabar diterima.** Xendit atau Biteship memanggil `/api/webhooks/…`. Rahasianya dicocokkan, tokonya dicari dari nomor rujukan, kabarnya disimpan di `webhook_events`, lalu penyedianya langsung dijawab.
2. **Isinya tidak dipercaya.** `processInbox` bertanya balik ke penyedia: tagihan ini sudah dibayar atau belum? Hanya jawaban itu yang dipakai (INV-05).
3. **Pelunasan dan tugas agen satu transaksi** (`settlePayment`). Pesanan menjadi lunas, stoknya terjual, dan satu run berjenis *event* antre di percakapan pelanggannya.
4. **Agen bekerja**: memastikan pembayaran, memanggil `book_courier`, membuat kuitansi ([berkas.md](berkas.md)), lalu mengabari pelanggan. Nomor resi dan tautan kuitansinya ditempelkan sistem. Pesan yang memuat nomor resi tulisan model ditolak.
5. **Kabar paket** (`settleParcel`) disampaikan dengan kalimat tetap, tanpa AI, walau pelanggannya sudah berhari-hari tidak menulis. Begitu juga bila kabarnya baru ketahuan lewat misi atau tindak lanjut. Agen baru dipanggil lagi bila kurirnya batal, karena di situ ada yang harus diputuskan.

**Kapan kurir perlu restu.** Bila ongkirnya sekarang lebih mahal dari yang dibayar pelanggan melebihi toleransi, paketnya pernah dibawa lalu batal, kurirnya sudah batal dua kali, atau kurirnya dibatalkan toko karena uangnya akan dikembalikan. Pesanan yang belum lunas selalu ditolak (INV-04).

**Tagihan yang lewat waktu.** Penyapu berkala menutup tautannya di penyedia dulu. Bila ternyata sudah dibayar, pesanannya dilunasi. Bila belum, pesanannya dibatalkan dan stoknya kembali. Uang yang tetap masuk sesudah pesanan batal diajukan agen sebagai *refund*.

## Cara uji

`pnpm test:integration peristiwa kurir sekali webhook`. Di Panggung Demo, dengan pembayaran dan kurir simulasi: mainkan babak 1 dan 3, lalu buka **Mainkan kelanjutannya** di bawah nota pesanannya dan tekan **Paketnya diantar**.

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau *webhook* yang sama datang dua kali?** Barisnya hanya tersimpan sekali. Kalaupun nomornya berbeda, perpindahan ke "lunas" hanya berhasil satu kali, jadi hanya ada satu run dan satu kurir. Tesnya mengirim kabar yang sama tiga kali sekaligus.
- **Bagaimana kalau *webhook* palsu?** Tanpa rahasianya, ditolak. Dengan rahasianya pun yang terjadi hanya satu pertanyaan ke penyedia.
- **Bagaimana kalau prosesnya mati sesudah kurir dipesan?** Kunci permintaannya id pesanan dan nomor percobaannya. Percobaan ulang mendapat pemesanan yang sama, bukan kurir kedua.
- **Bagaimana kalau agennya gagal sesudah pembayaran masuk?** Pesanannya tetap lunas. Percakapannya tampil sebagai "Belum selesai" beserta sebabnya, dan "Coba lagi" melanjutkan dari situ. Kabar dari penyedia yang gagal diurus dicoba lagi sendiri, dengan jeda yang makin panjang sampai kira-kira 34 jam.
- **Kenapa *refund* tidak memakai cara itu?** Xendit tidak menjanjikan bahwa permintaan kembar dikenali. Jadi kuncinya disimpan di basis data sebelum memanggil (`once.ts`). Bila jawabannya hilang, permintaannya tidak pernah dikirim lagi dan pemilik yang memeriksa.
- **Bagaimana kalau *webhook*-nya tidak pernah datang?** Pembayaran masih ketahuan saat tagihannya lewat waktu, atau saat pelanggan bertanya dan agen memanggil `check_payment_status`. Kabar paket juga ketahuan saat pelanggan bertanya, karena `track_shipment` menanyakannya ke kurir dan menyimpan jawabannya.
- **Bagaimana kalau pelanggan punya beberapa pesanan dan tidak menyebut kodenya?** Model yang memilih dari daftar pesanan aktifnya. Kalau yang dipilih belum dikirim, penolakannya menyebut pesanan lain milik pelanggan itu yang sedang di jalan, supaya model bisa memperbaiki pilihannya.
