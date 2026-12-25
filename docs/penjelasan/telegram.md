# Restu lewat Telegram

Berkas: `src/integrations/telegram/`, `src/domain/telegram/link.ts`, `src/agent/approvals/telegram-card.ts`, `src/agent/runtime/{telegram,telegram-updates}.ts`, `src/app/api/webhooks/telegram/`, `src/app/api/telegram/`, `src/app/(konsol)/pengaturan/`, `scripts/telegram-webhook.ts`. Tes: `rute-telegram`, `pengaturan`, dan yang berawalan `telegram-` di `tests/integration/`; `telegram`, `kartu-telegram`, `layar-pengaturan`, dan `daftar-webhook` di `tests/unit/`.

## Apa

Pemilik menautkan akun Telegram-nya di halaman Pengaturan. Sesudah itu setiap Kartu Restu juga datang ke sana, dengan tombol **Setujui** dan **Tolak**. Kartunya tetap satu: yang diputuskan di Telegram ikut berubah di web, dan sebaliknya.

Kodenya ditulis dari dokumentasi resmi dan diuji dengan jawaban tiruan. Pada 25 Desember 2026 satu putaran penuh dicoba dengan bot asli di situs produksi: akun ditautkan, Kartu Restu diskon 20% datang, disetujui dari Telegram, dan pelanggannya menerima total yang baru tiga detik kemudian. Tombol **Tolak**, **Buka di Restu**, dan kartu pesan massal **belum dicoba** di sana.

## Kenapa

Agen berhenti sampai pemilik memutuskan, sedangkan pemilik tidak selalu membuka konsol. Kartu yang tidak terbaca selama 30 menit kedaluwarsa, dan pekerjaannya batal.

## Alur

1. **Menautkan** (`link.ts`). "Tautkan Telegram" membuat kode acak untuk satu kali, berlaku 10 menit. Telegram mengirimkannya ke bot sebagai `/start <kode>`, dan akun pengirimnya menjadi pemutus. Akun sebelumnya terlepas bersama semua kartunya.
2. **Menyamakan** (`runtime/telegram.ts`). `syncTelegram` membandingkan kartu dengan pesan yang sudah terkirim. Yang belum ada dikirim, yang sudah berubah disunting. Fungsi ini dipanggil sesudah agen bekerja, sesudah pemilik menekan tombol, dan oleh penyapu tiap menit.
3. **Menerima kabar** (`webhooks/telegram/route.ts`). Rahasia di *header*-nya dicocokkan, kabarnya dijawab, baru sesudah itu dikerjakan.
4. **Memeriksa wewenang** (`telegram-updates.ts`). Pesannya masih tercatat sebagai kartu, yang menekan adalah akun yang tertaut, dan tanda tangan tombolnya cocok dengan isi kartu yang sedang tampil.
5. **Memutuskan.** Lewat `decideApproval`, fungsi yang sama dengan di web ([restu.md](restu.md)). Tombolnya selalu dijawab, juga saat ditolak. Sesudah itu pesannya disunting menjadi hasilnya, tanpa tombol.

Yang perlu diketik tetap di web: mengubah nilai, menjawab pertanyaan agen, dan menyunting pesan massal. Pertanyaan, pesan massal, usulan kenaikan batas, dan kartu yang tidak bisa ditampilkan utuh, misalnya yang bergambar, hanya datang dengan tombol **Buka di Restu**.

Tanpa bot (`FEATURE_TELEGRAM=false`) halaman Pengaturan mengatakan belum disiapkan, dan kartunya hanya menunggu di web. Mengembalikan toko ke awal ikut melepas tautannya, jadi pemilik menautkan lagi.

## Cara uji

`pnpm test:integration telegram pengaturan` dan `pnpm test:unit telegram pengaturan webhook`. Dengan bot sungguhan: [PEMASANGAN.md](../PEMASANGAN.md) bagian 10.

## Pertanyaan yang mungkin diajukan juri

- **Bisakah orang lain menyetujui kartuku?** Tidak. Id penekan tombol diisi Telegram, lalu dicocokkan dengan akun yang tertaut. Tombolnya juga bertanda tangan rahasia server, jadi tidak bisa dikarang.
- **Bisakah agen menekan tombolnya sendiri?** Tidak. Tidak ada *tool* untuk itu, dan ESLint menolak berkas *tool* yang mengimpor bagian ini (INV-09).
- **Bagaimana kalau kartunya diputuskan di web dan di Telegram bersamaan, atau Telegram mengirim kabar yang sama dua kali?** Baris run dikunci dulu. Yang pertama berlaku, dan yang kedua dijawab "Kartu ini sudah diputuskan atau dibatalkan."
- **Pelanggan menulis lagi saat kartunya menunggu?** Pesannya diperbarui dengan tulisan itu dan tombol baru. Tombol lama ditolak, supaya pemilik tidak menyetujui sesuatu yang belum ia baca.
- **Kalau Telegram mati?** Agen dan web tetap jalan. Penyapu mencoba pesannya lagi, paling cepat dua menit kemudian.
- **Data pelanggan apa yang sampai ke Telegram?** Yang tertulis di kartu yang masih menunggu: nama, kutipan chat, riwayat belanja, dan alamat kirim di kartu tagihan dan kurir. Begitu kartunya selesai, pesannya tinggal judul dan hasilnya. Data yang disediakan demo fiktif, tetapi chat dan alamat yang diketik pengunjung ikut terkirim.
- **Kenapa toko juri tidak bisa ditautkan?** Toko itu dipakai bersama. Satu akun akan memutuskan kartu untuk semua juri.
- **Kenapa tidak memakai `grammy`, seperti di PRD?** Yang dipakai hanya enam metode, dan jalan ke layanan luar sudah ada ([ADR 0010](../adr/0010-restu-lewat-telegram.md)).
