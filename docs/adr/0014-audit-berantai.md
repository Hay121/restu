# 0014. Audit disambung saat transaksinya disimpan, dan angka di Dasbor Dampak

**Status:** diusulkan 25 Desember 2026. Sudah dipakai di cabang `m4/4-audit`. Menunggu persetujuan tim.

## Konteks

PRD §6.4 meminta `hash = SHA-256(prev_hash || data kanonik)` dan *trigger* yang menolak perubahan. PRD tidak menyebut apa yang terjadi bila dua transaksi mencatat bersamaan, padahal itu biasa: pelanggan menulis selagi agen bekerja dan kabar pembayaran masuk.

Kalau disambung saat catatannya ditulis, keduanya membaca "catatan terakhir" yang sama dan rantainya bercabang. Mengunci sejak saat itu mencegah cabangnya, tetapi transaksi lain di toko itu harus menunggu sampai yang pertama selesai seluruhnya.

## Keputusan

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Kapan disambung | Tidak diatur | Saat `COMMIT`, lewat *trigger* yang ditunda, dengan satu kunci untuk tiap toko | Kuncinya hanya dipegang sesaat, dan yang menunggu pasti melihat catatan terakhir |
| Urutannya | `id` berurutan | Nomor sendiri (`chain_seq`) yang dibagikan saat disimpan | Id yang lebih kecil bisa tersimpan belakangan |
| Data kanonik | Tidak dirinci | Larik JSON dari kolom yang disebut satu per satu, dengan waktu dalam detik | Tidak bergantung pada zona waktu, dan kolom baru tidak mengubah kode lama |
| Yang menghitung | Tidak diatur | Satu fungsi basis data untuk mencatat dan memeriksa | Hanya ada satu rumus, dan catatan yang ditulis di luar aplikasi tetap berantai |
| Yang ditolak | `UPDATE` dan `DELETE` | Ditambah `TRUNCATE`, juga untuk pemilik tabelnya | Tanpa itu seluruh catatan bisa dikosongkan sekaligus |
| Menghapus toko | Tidak diatur | Toko demo dan toko juri boleh, toko sungguhan ditolak | Toko demo memang sementara. Catatannya ikut hilang bersama tokonya |
| Catatan yang sudah ada | Tidak diatur | Disambung menurut id saat migrasi | Isinya tidak berubah, dan sejak itu ikut terjaga |
| Tombol verifikasi | Tidak diatur | Rute `POST`, walau tidak mengubah apa pun | Pekerjaannya berat, jadi harus kena batas laju pemilik dan tidak boleh terpanggil sendiri oleh peramban |
| Ekspor CSV | Tidak dirinci | Paling banyak 10.000 catatan terbaru per berkas, beserta kodenya | Berkasnya tetap ringan, dan kodenya menjadi salinan di luar basis data |

## Kecepatan

Diukur di komputer pengembang dengan PostgreSQL 17.12 lokal dan `fsync` menyala. Di Supabase angkanya akan lain. Isinya nilai tengah, dan p95 di dalam kurung, dalam milidetik.

| Keadaan | Tanpa rantai | Dengan rantai |
|---|---|---|
| Satu catatan dalam satu transaksi | 1,31 (2,16) | 1,64 (2,62) |
| Lima catatan dalam satu transaksi | 1,86 (3,18) | 3,05 (4,04) |
| Delapan transaksi bersamaan di toko yang sama | 2,51 (3,48) | 5,28 (6,51) |
| Delapan transaksi bersamaan di toko berbeda | 2,80 (3,82) | 3,52 (4,68) |

Transaksi lain di toko yang sama yang belum selesai tidak menahan siapa pun: menyimpan satu catatan di sampingnya 2,22 (2,86). Verifikasi 1.000 catatan memakan 18 milidetik, 10.000 catatan 163 milidetik.

## Layar Pelanggan dan Dasbor Dampak

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Penanda diblokir | Hanya disebut (§7.5 S10) | Ditambah tombol blokir dan buka blokir untuk pemilik, dengan konfirmasi | Mesin kebijakan sudah memakainya, tetapi belum ada cara mengubahnya |
| Pesanan selesai tanpa sentuhan pemilik | Tidak dirinci (§12.1) | Paketnya sampai, tidak ada aksi atasnya yang direstui, dan selama pesanannya berjalan pemilik tidak memutuskan restu, membalas, atau mengambil alih di percakapannya | Yang meragukan dihitung sebagai campur tangan, supaya angkanya tidak berlebihan |
| Bentuknya | Persen | "3 dari 4" | Dengan sedikit pesanan, persen terlihat lebih pasti daripada kenyataannya |
| Menit per langkah | Dari uji waktu dengan penjual | **Anggapan sementara**, di `src/agent/console/impact.ts` | Uji waktunya belum ada. Layarnya menyebut angkanya masih anggapan |
| Langkah yang dihitung | Langkah yang dikerjakan agen | Tiap balasan agen. Hitungan, tagihan, kurir, dan *refund* sekali untuk tiap pesanan | Draf yang diperbarui lima kali bukan lima kali kerja. Pesan templat tidak dihitung |
| "7 hari" | Tidak diatur | Tujuh tanggal WIB, termasuk hari ini | Sama dengan cara nota hari ini menghitung |

Angkanya dihitung ulang setiap Beranda dibuka. Di toko dengan 700 pesanan sampai dalam seminggu dan 12.600 catatan audit, itu memakan 106 milidetik di komputer yang sama.

## Batas yang diketahui

- Orang yang menguasai basis datanya bisa mematikan penjaganya, lalu menghitung ulang seluruh rantai atau membuang catatan terbaru. Itu hanya ketahuan dari salinan kode di tempat lain, misalnya CSV yang pernah diunduh.
- Toko sungguhan yang `kind`-nya diubah lebih dulu tetap bisa dihapus.
- Migrasi berikutnya tidak bisa mengubah isi `audit_log`. Untuk kolom baru harus diputuskan ikut dihitung atau tidak, dan ada tes yang gagal sampai itu diputuskan.
- Transaksi `REPEATABLE READ` yang mencatat audit bisa ditolak bila potretnya sudah basi. Aplikasi mencatat dengan `READ COMMITTED`.
- CSV-nya memakai koma. Excel dengan setelan Indonesia memakai titik koma, jadi isinya bisa terkumpul di satu kolom sampai diimpor dengan pemisah koma.
- Perkiraan waktu yang dihemat belum dikurangi waktu pemilik memutuskan restu.
