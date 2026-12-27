# Audit berantai

Berkas: `src/domain/audit/`, `src/db/migrations/0016_audit_berantai.sql`, `src/app/(konsol)/audit/`, `src/app/api/audit/`, `src/ui/console/audit-*.tsx`. Tes: `tests/integration/audit-berantai.test.ts`, `tests/integration/layar-audit.test.ts`, `tests/unit/layar-audit.test.ts`, `tests/unit/rantai-audit.test.ts`, `tests/unit/saringan-audit.test.ts`, `tests/unit/csv.test.ts`.

## Apa

Setiap aksi tulis dicatat di `audit_log` dalam transaksi yang sama (INV-10). Tiap catatan membawa kode yang dihitung dari isinya dan dari kode catatan sebelumnya. Kalau ada catatan yang diubah, dihapus, atau diselipkan belakangan, kodenya tidak cocok lagi.

## Kenapa

Pemilik menitipkan uang dan stoknya ke agen. Catatan yang bisa diubah diam-diam tidak membuktikan apa pun, termasuk bila yang mengubahnya orang yang memegang basis datanya.

## Alur

1. **Mencatat** (`record.ts`). `recordAudit` hanya menerima aksi yang sudah punya sebutan di `actions.ts`. Aksi baru yang lupa diberi sebutan ditolak pemeriksa tipe.
2. **Menyambung.** Saat transaksinya disimpan, *trigger* basis data mengambil kunci milik toko itu, memberi nomor urut, menyalin kode catatan terakhir, lalu menghitung kode barunya dengan SHA-256. Transaksi lain di toko yang sama hanya menunggu di saat ini, bukan selama transaksinya bekerja. Toko lain tidak ikut menunggu.
3. **Menjaga.** *Trigger* lain menolak `UPDATE`, `DELETE`, dan `TRUNCATE`, juga dari pemilik tabelnya.
4. **Memeriksa** (`verify.ts`). Tombol "Verifikasi rantai" menghitung ulang semua kode, lalu menyebut catatan pertama yang tidak cocok: isinya berubah, ada yang hilang, tidak menyambung, atau ditulis tanpa rantai. Sesudah terbukti utuh, "Coba ubah satu" memperlihatkan jadinya bila satu catatan diubah. Itu contoh di layar saja: catatannya tidak disentuh.
5. **Membaca** (`list.ts`, `export.ts`). Halaman berikutnya dimulai dari nomor terakhir yang tampil, jadi catatan baru tidak menggeser isinya. Di CSV, sel yang diawali tanda rumus diberi petik supaya tidak dijalankan Excel. Kolom terakhirnya kode tiap catatan.

## Cara uji

`pnpm test:integration audit` dan `pnpm test:unit audit csv`. Tesnya merusak catatan sebagai pemilik tabel, menyimpan dua transaksi bersamaan, dan mencocokkan satu kode dengan hitungan di luar basis data.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa urutannya bukan menurut id?** Id dibagikan saat catatan ditulis, padahal transaksinya bisa selesai belakangan. Nomor rantai dibagikan saat disimpan, jadi rantainya tidak bisa bercabang.
- **Apakah semuanya jadi lambat?** Menyimpan satu catatan naik dari 1,3 menjadi 1,6 milidetik di komputer pengembang. Angka lengkapnya di [ADR 0014](../adr/0014-audit-berantai.md).
- **Bagaimana kalau yang mengubah menguasai basis datanya?** Ia bisa mematikan penjaganya, lalu menghitung ulang seluruh rantai atau membuang catatan terbaru. Yang membongkarnya salinan kode di luar basis data: kolom "Kode catatan" di CSV yang pernah diunduh, atau kode terakhir yang tampil sesudah verifikasi.
- **Kenapa toko demo masih bisa dihapus?** Toko pengunjung dan toko juri memang sementara, jadi catatannya ikut hilang. Toko sungguhan (`kind = 'real'`) tidak bisa dihapus.
- **Kenapa rumusnya di basis data, bukan di TypeScript?** Supaya hanya ada satu rumus, dan catatan yang ditulis lewat jalan lain tetap ikut berantai.
