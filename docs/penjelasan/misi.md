# Misi pemilik

Berkas: `src/agent/runtime/missions.ts`, `src/agent/tools/{query-orders,send-bulk-messages}.ts`, `src/domain/orders/contacts.ts`, `src/app/api/missions/`, `src/ui/console/mission-*.tsx`. Tes: `misi`, `misi-tagih`, dan `layar-misi` di `tests/integration/`.

## Apa

Pemilik menulis satu perintah untuk seluruh toko, misalnya "Tagih semua pesanan yang belum dibayar lebih dari 24 jam." Agen menyusun rencana, memeriksa tiap pesanan, menyiapkan pesannya, meminta restu satu kali untuk semuanya, lalu melapor.

## Kenapa

Pekerjaan seperti menagih memakan waktu karena harus dicek satu per satu. Yang berbahaya di sini bukan uang, melainkan pesan: sekali kirim, banyak pelanggan yang menerimanya. Karena itu pesan yang dimulai toko **selalu** menunggu restu, di tingkat mana pun.

## Alur

1. **Perintah masuk** lewat `POST /api/missions` dan menjadi run berjenis *mission*, yang tidak terikat pada satu percakapan. Satu toko mengerjakan satu misi tiap kali.
2. **Mencari** dengan `query_orders`. Hasilnya menyebut kapan pemesannya terakhir dihubungi, untuk pesanan yang mana pun, dan siapa yang tidak bisa dikirimi pesan. Daftar yang panjang dibaca per halaman, dilanjutkan dari kode pesanan terakhir, jadi pesanan yang lunas di tengah jalan tidak menggeser yang lain.
3. **Memastikan** dengan `check_payment_status` untuk tiap pesanan. Yang ternyata sudah membayar langsung dilunasi, bukan ditagih.
4. **Mengajukan** `send_bulk_messages`: satu pesan untuk tiap pesanan. Kartu Restunya menampilkan semua pesan itu, masing-masing terlipat di bawah nama penerimanya. Pemilik bisa mengubah kalimatnya atau mengeluarkan penerimanya, tetapi tidak bisa menambah penerima baru.
5. **Mengirim** sesudah direstui. Penerimanya diperiksa lagi. Yang baru saja membayar, yang pesanannya batal, atau yang totalnya sudah lain dilewati beserta alasannya, karena pesannya ditulis untuk keadaan yang lama.
6. **Menjadwalkan pemeriksaan ulang** untuk yang baru dikirimi, 24 jam lagi ([tindak-lanjut.md](tindak-lanjut.md)).
7. **Melapor**: siapa yang dikirimi, siapa yang dilewati, dan kenapa. Laporannya ditulis AI, dan layar menatanya menjadi paragraf dan daftar (`prose.tsx`).

**Dua templat lain** memakai alur yang sama (templat usulan pembelian tidak dibuat, [ADR 0011](../adr/0011-berkas-di-basis-data.md)): rencana, pekerjaan, restu bila perlu, lalu laporan. "Rekap penjualan hari ini" menghasilkan CSV yang bisa diunduh dari laporannya. "Perbarui stok dari berkas CSV" membaca berkas yang diunggah di Katalog, lalu meminta satu restu untuk semua perubahannya ([berkas.md](berkas.md)). Selama belum ada berkasnya, templat itu mengantar pemilik ke Katalog dulu.

## Cara uji

`pnpm test:integration misi`. Di aplikasi: menu **Misi**, atau **Percobaan lain** di Panggung Demo.

## Pertanyaan yang mungkin diajukan juri

- **Bisakah misi melewati Batas Kuasa, karena yang menyuruh pemiliknya sendiri?** Tidak. *Refund* yang diperintahkan lewat misi tetap menunggu restu di kartunya. Kalimat perintah bisa salah dipahami model, sedangkan kartu menampilkan akibat yang pasti.
- **Bisakah pelanggan memulai misi?** Tidak. *Tool* untuk seluruh toko hanya diberikan ke run berjenis *mission*, dan run itu hanya dibuat rute yang memeriksa sesi pemilik (INV-06).
- **Kenapa hanya satu misi tiap kali?** Dua perintah yang mirip bisa menghubungi orang yang sama dua kali. Tombol yang tertekan dua kali juga hanya menghasilkan satu misi.
- **Bagaimana kalau pemilik menekan Jeda saat misi berjalan?** Misinya berhenti dan tidak dilanjutkan sendiri, karena keadaannya bisa sudah berubah. Perintahnya bisa dikirim lagi, dan yang sudah dihubungi dalam 24 jam terakhir dilewati.
- **Apa yang mencegah pelanggan dibanjiri pesan?** Tiga hal: restu pemilik, batas 24 jam per pemesan, dan sekring 100 pesan sehari ([batas-kuasa.md](batas-kuasa.md)).
