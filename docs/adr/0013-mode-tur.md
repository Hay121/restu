# 0013. Mode Tur memutar data layar, bukan run di basis data

**Status:** diusulkan 25 Desember 2026. Menunggu persetujuan tim.

## Konteks

PRD §5.11, §6.12, dan §8.5 meminta tayangan ulang eksekusi nyata yang aktif sendiri saat jatah AI habis atau semua model gagal. PRD menyebut run-nya disimpan sebagai *seed*.

## Keputusan

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Yang disimpan | Run sebagai *seed* di basis data | Isi layar beserta waktunya, sebagai berkas di `src/app/tur/rekaman` | *Seed* perlu basis data yang hidup dan server yang memutarnya langkah demi langkah. Berkas statis tetap jalan saat keduanya mati |
| Kapan aktif | Otomatis saat anggaran habis atau semua model gagal | Sama, tetapi hanya untuk pengunjung yang belum punya toko | Orang yang sedang bekerja di tokonya tidak boleh diusir. Di Panggung ia melihat pemberitahuan dan tautannya |
| Sesudah dialihkan | Tidak disebut | Tokonya tetap bisa dibuka dari halaman yang sama | Konsol, katalog, dan Batas Kuasa tetap berguna tanpa AI |
| Label | "Tayangan ulang eksekusi nyata" | Ditentukan model yang tercatat di rekaman | Rekaman dari mode naskah tidak boleh mengaku eksekusi nyata |
| Skenario | 1, 2, 3, dan 5 | Sama | |
| Halaman depan | Tidak disebut | Tidak ada tautannya | Yang pertama dicoba pengunjung sebaiknya yang asli |

Kegagalan AI sekarang dihitung 15 menit, sebelumnya 60 ([ADR 0009](0009-header-dan-ketahanan-demo.md) bagian 5). Selama pengunjung dialihkan tidak ada yang memanggil AI, jadi batas yang panjang membuat satu gangguan sesaat menutup demo selama sejam.

## Yang perlu diketahui

- **Rekaman yang sekarang ada dibuat tanpa AI**, karena kunci Gemini belum ada. Halamannya mengatakan begitu. Tim perlu merekam ulang di situs yang memakai AI asli sebelum kode dibekukan ([PEMASANGAN.md](../PEMASANGAN.md) bagian 8), karena sesudah itu berkasnya tidak boleh berubah.
- Kalau `StageView` berubah, rekamannya harus dibuat ulang. Tes `mode-tur` gagal bila bentuknya sudah tidak cocok.
- Halamannya 458 KB, atau 26 KB sesudah dimampatkan.
- Jatah yang habis di tengah percakapan tetap berakhir dengan pesan maaf ke pelanggan. Di Meja pemilik muncul tautan ke tayangan ulang.
