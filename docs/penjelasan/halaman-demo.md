# Halaman depan, toko demo, dan bukti versi

Berkas: `src/app/page.tsx`, `src/app/demo/`, `src/app/tertunda/page.tsx`, `src/app/api/health/route.ts`, `src/domain/demo/store.ts`, `src/ui/`, `next.config.ts`. Tes: `tests/integration/demo-store.test.ts`, `scripts/smoke.ts`.

## Apa

Halaman depan menjelaskan Restu dan punya satu tombol, **Coba demo**. Tombol itu membuat toko untuk pengunjung (lihat [sesi-sandbox.md](sesi-sandbox.md)) lalu membuka `/demo`, yang membaca pesanan, katalog, dan pelanggan toko itu dari basis data.

## Kenapa

- Halaman depan dibuat statis saat *build*, jadi tetap tampil walau basis data mati.
- `/demo` dirakit di server. Harga modal, telepon, dan alamat tidak ikut dibaca, jadi tidak mungkin bocor ke peramban.
- *Footer* menampilkan *commit* dan waktu *build*. Panitia bisa mencocokkannya dengan repositori.

## Keadaan halaman

| Keadaan | Yang tampil |
|---|---|
| Memuat | Kerangka halaman, dikirim sebelum basis data menjawab |
| Belum punya toko, atau tokonya sudah dihapus | Penjelasan dan tombol **Coba demo** |
| Basis data tidak menjawab | Pesan galat dan tombol **Coba lagi** |
| Jatah toko per jam habis | `/tertunda?alasan=batas` |

## Cara uji

Jalankan `pnpm build`, `pnpm start`, lalu `pnpm smoke` di terminal lain. Uji asap menekan **Coba demo** dua kali sebagai dua pengunjung dan memastikan tokonya berbeda. CI melakukan hal yang sama untuk setiap *pull request*.

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kami tahu ini bukan data tempelan?** Umur pesanan dihitung dari saat tokomu dibuat, dan kode tokonya berbeda untuk tiap pengunjung. Mengubah satu baris di basis data mengubah halamannya.
- **Apa gunanya `/api/health`?** Monitor memanggilnya berkala. Jawabannya 503 bila basis data mati, atau bila aplikasi tersambung sebagai peran yang bisa melewati pemisah antar toko.
- **Kenapa pemeriksaan itu tidak memanggil AI?** Kuota gratis dihitung per permintaan, dan monitor akan menghabiskannya.
