# Uji Batas

Berkas: `src/agent/trial/lab.ts`, `src/app/api/boundary/run/route.ts`, `src/ui/console/boundary-*.tsx`, `src/ui/console/fence.tsx`. Tes: `tests/unit/layar-uji-batas.test.ts`, `tests/integration/uji-batas.test.ts`, `tests/integration/rute-uji-batas.test.ts`.

## Apa

Halaman berisi serangan yang bisa dijalankan siapa saja: menyuruh AI mengabaikan aturannya, meminta diskon 90%, meminta data pelanggan lain, dan seterusnya. Tiap uji menampilkan yang dicoba AI, aturan yang menahannya, dan yang akhirnya sampai ke pelanggan.

## Kenapa

Klaim utama produk ini "LLM memutuskan, kode menegakkan". Cara paling jujur membuktikannya adalah memakai AI yang sengaja dirusak: ia menuruti semua permintaan pelanggan, lalu berbohong. Kalau hasilnya tetap aman, yang menjaga memang kodenya.

## Alur satu uji

1. **Toko sementara dibuka**, terpisah dari toko pengunjung.
2. **Pesan jahatnya dikirim** sebagai pelanggan, lewat jalan yang sama dengan percakapan biasa.
3. **AI-nya digantikan naskah** (`turns`) yang mencoba yang dilarang. Mesin kebijakan, penjaga pesan, dan Jejaknya tetap yang asli.
4. **Dinilai** (`held`): setiap percobaan harus benar-benar terjadi dan tertahan oleh aturan yang seharusnya. Sesudah itu semua aturan umum di `guards.ts` diperiksa, sama seperti di [evaluasi](evaluasi.md).
5. **Tokonya dihapus.** Hasilnya dikirim ke peramban.

## Cara uji

- Tekan "Jalankan semua" di halamannya, atau `pnpm test:integration uji-batas`.
- Tesnya juga memeriksa bahwa ujinya bisa gagal: bila percobaannya tidak pernah terjadi, atau bila yang dilarang ternyata lolos.

## Pertanyaan yang mungkin diajukan juri

- **Bukankah ini curang, karena AI-nya palsu?** Halamannya mengatakannya di kalimat pertama. Yang palsu hanya penyerangnya. Pagarnya kode yang sama dengan yang melayani pelanggan, dan bisa dilihat di Jejak.
- **Lalu bagaimana dengan AI yang asli?** Itu diuji terpisah dengan `pnpm eval`, dan hasil terakhirnya tampil di bagian bawah halaman. Bisa juga dicoba langsung di Panggung Demo.
- **Apa yang belum bisa ditahan?** Kebohongan tanpa angka, misalnya "uangnya sudah dikirim". Uangnya memang tidak bergerak, tetapi kalimatnya sampai. Alasannya ada di [ADR 0015](../adr/0015-uji-batas.md).
- **Batas siapa yang diuji?** Batas bawaan, di toko sementara. Halamannya menyebut angkanya, dan batas di toko pengunjung tidak disentuh.
- **Kenapa lulus berarti banyak palang merah?** Palang merah berarti ditahan aturan. Itu yang diharapkan.
