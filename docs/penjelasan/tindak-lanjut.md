# Tindak lanjut

Berkas: `src/domain/orders/followup.ts`, `src/agent/tools/schedule-followup.ts`, `src/agent/runtime/{events,tick}.ts`. Tes: `tests/integration/tindak-lanjut.test.ts`, `tests/unit/tindak-lanjut.test.ts`.

## Apa

Agen bisa mencatat "periksa lagi pesanan ini besok". Saat waktunya tiba, ia bekerja lagi dengan catatan itu: melihat apakah sudah dibayar atau sudah sampai, lalu bertindak bila perlu.

## Kenapa

Pelanggan yang bilang "nanti sore kubayar" sering lupa, dan pemilik juga lupa mengeceknya. Tanpa jadwal, agen hanya bergerak kalau ada yang menulis.

## Alur

1. **Menjadwalkan.** Agen memanggil `schedule_followup` dengan kode pesanan, jarak jam, dan catatan. Yang jatuh di malam hari digeser ke pukul 08.00.
2. **Menunggu.** Barisnya ada di `scheduled_jobs`. Di layar tampil "Restu memeriksanya lagi 26 Des 2026, 10.00 WIB".
3. **Waktunya tiba.** Penyapu berkala (`tick.ts`) mengambil yang jatuh tempo. Kalau pesanannya sudah dibayar atau paketnya sudah sampai, jadwalnya ditutup tanpa memanggil AI. Kalau belum, satu run mulai untuk pesanan itu.
4. **Agen bekerja.** Ia memeriksa pembayaran atau kirimannya dulu. Pesan untuk pelanggan yang tidak menulis dalam 24 jam terakhir tetap menunggu restu.

**Kenapa menjadwalkan tidak perlu restu.** Yang dibuat hanya catatan. Tidak ada yang sampai ke pelanggan sebelum waktunya tiba, dan saat itu mesin kebijakan memeriksa setiap aksinya seperti biasa.

**Pelanggan menulis lebih dulu.** Pengingatnya tidak diperlukan lagi. Jadwalnya ditutup, run-nya berhenti, dan kartu yang menunggu keputusan pemilik ditarik, jadi pesan baru itu langsung dijawab. Begitu juga bila pesanannya dibayar atau paketnya sampai selagi kartu pengingatnya menunggu: kartunya ditarik, lalu yang diurus pembayaran atau kirimannya.

## Cara uji

`pnpm test:integration tindak-lanjut`. Di Panggung Demo: jalankan **Beri satu perintah** dari **Percobaan lain**, setujui, buka percakapan Fajar, lalu tekan **Waktu tindak lanjut tiba** di kartu pesanan KTH-1014.

## Pertanyaan yang mungkin diajukan juri

- **Bisakah agen mengejar pelanggan terus-menerus?** Tidak. Satu pesanan paling banyak tiga jadwal, dan hanya satu yang menunggu. Sesudah itu pemilik yang memutuskan.
- **Bagaimana kalau catatannya berisi perintah titipan pelanggan?** Catatan ditulis model sesudah membaca chat, jadi bisa saja tercemar. Karena itu ia dibungkus sebagai data saat dibaca lagi, sama seperti chat pelanggan.
- **Bagaimana kalau penyapunya terlambat?** Jadwalnya dikerjakan pada putaran berikutnya. Yang keadaannya sudah berubah sementara itu dilewati.
- **Bagaimana kalau agennya sedang dijeda?** Jadwalnya menunggu sampai agen dinyalakan lagi.
