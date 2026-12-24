# Halaman depan dan bukti versi

Berkas: `src/app/page.tsx`, `src/app/tertunda/page.tsx`, `src/app/api/health/route.ts`, `src/ui/`, `next.config.ts`. Tes: `scripts/smoke.ts`.

## Apa

Halaman depan menjelaskan Restu dan punya satu tombol, **Coba demo**. Tombol itu membuat toko untuk pengunjung, atau membuka lagi toko yang masih ia punya ([sesi-sandbox.md](sesi-sandbox.md)). Sesudah itu Panggung Demo terbuka ([panggung-demo.md](panggung-demo.md)).

## Kenapa

- Halaman depan dibuat statis saat *build*, jadi tetap tampil walau basis data mati.
- *Footer* menampilkan *commit* dan waktu *build*. Panitia bisa mencocokkannya dengan repositori.

## Keadaan halaman

Halaman depan selalu tampil sama. Tabel ini tentang `/demo` dan tombol **Coba demo**.

| Keadaan | Yang tampil |
|---|---|
| Memuat | Kerangka halaman, dikirim sebelum basis data menjawab |
| Belum punya toko, atau masa berlaku tokonya sudah habis | Penjelasan dan tombol **Coba demo** |
| Basis data tidak menjawab saat `/demo` dibuka | Pesan galat dan tombol **Coba lagi** |
| Jatah toko habis (bawaannya 5 toko baru per jam untuk satu alamat IP) | `/tertunda?alasan=batas` |
| Toko baru gagal dibuat, misalnya karena basis data mati | `/tertunda?alasan=gangguan` |

## Cara uji

Jalankan `pnpm build`, `pnpm start`, lalu `pnpm smoke` di terminal lain. Uji asap menekan **Coba demo** dua kali sebagai dua pengunjung, memastikan tokonya berbeda, lalu menjalankan skenario 1 sampai tagihannya lunas. CI melakukan hal yang sama untuk setiap *pull request*.

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kami tahu ini bukan data tempelan?** Di Panggung Demo, umur pesanan dihitung dari saat tokomu dibuat, dan kode tokonya berbeda untuk tiap pengunjung. Mengubah satu baris di basis data mengubah isinya. Tiga contoh di halaman depan memang ditulis tetap di kode.
- **Apakah semua janji di halaman depan sudah jalan?** Belum. Membalas pelanggan dan membuat tagihan sudah jalan. Tagihan di atas Rp2.000.000 sudah ditahan, dan Meja pemilik menulis "Perlu keputusanmu". Tombol untuk menyetujuinya menyusul di M2, begitu juga diskon dan pengembalian uang. Pemesanan kurir menyusul di M3.
- **Apa gunanya `/api/health`?** Alamat ini disiapkan untuk monitor yang memanggilnya tiap 5 menit. Monitornya belum dipasang. Jawabannya 503 bila basis data mati, atau bila aplikasi tersambung sebagai peran yang bisa melewati pemisah antartoko.
- **Kenapa pemeriksaan itu tidak memanggil AI?** Kuota gratis dihitung per permintaan, dan monitor akan menghabiskannya.
