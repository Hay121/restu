# 0004. Mencatat niat sebelum memanggil layanan luar

**Status:** diusulkan 24 Desember 2026, disebut "ADR b" di rencana M0. Sudah dipakai di cabang `m1/…`. Menunggu persetujuan tim, karena menyangkut cara membaca INV-10.

## Konteks

INV-10 mensyaratkan setiap aksi tulis dicatat di audit dalam transaksi yang sama. Untuk perubahan di basis data sendiri, itu bisa dipenuhi. Untuk layanan luar tidak bisa: tautan bayar dibuat di server penyedia, dan prosesnya bisa mati sebelum hasilnya sempat dicatat. Memanggil layanan luar di dalam transaksi bukan jalan keluar, karena transaksi yang menunggu jaringan menahan kunci dan koneksi.

## Keputusan

1. Keputusan mesin kebijakan disimpan sebagai langkah Jejak **sebelum** layanan luar dipanggil. Isinya sudah menyebut *tool* dan aturannya, jadi niatnya tercatat walau prosesnya mati.
2. Hasilnya, perubahan datanya, dan catatan auditnya disimpan **sesudahnya** dalam satu transaksi.
3. Setiap permintaan yang membuat sesuatu di penyedia membawa kunci yang tetap, sehingga percobaan ulang tidak membuat aksi kedua. Yang hanya membaca, seperti cek ongkir, tidak memerlukannya.

Bunyi INV-10 tidak diubah. ADR ini hanya menyatakan artinya untuk layanan luar.

## Akibat

- Panggilan yang terputus terlihat di Jejak sebagai "sedang berjalan", bukan hilang.
- M3 harus memastikan Xendit dan Biteship menerima kunci seperti itu, atau mengecek dulu apakah aksinya sudah terjadi.
