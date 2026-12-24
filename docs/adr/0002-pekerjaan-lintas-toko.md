# 0002. Pekerjaan lintas toko

**Status:** disetujui tim pada 24 Desember 2026 (disebut "ADR a" di rencana M0).

## Konteks

RLS memberi nol baris bila toko belum diketahui (PRD §6.4). Padahal dua jenis pekerjaan mulai tanpa tahu tokonya:

- penyapu tiap menit (`tick`): restu kedaluwarsa, reservasi stok, *sandbox* lama;
- *webhook* pembayaran dan kurir, yang hanya membawa nomor rujukan penyedia.

Bila dibiarkan, restu tidak pernah kedaluwarsa dan pembayaran tidak tercatat, tanpa pesan galat apa pun.

## Keputusan

1. Pencarian lintas toko dilakukan fungsi basis data `SECURITY DEFINER`, yang berjalan dengan hak pemilik tabel.
2. Fungsi itu hanya mengembalikan id toko dan id baris, tidak pernah isi datanya.
3. Setelah id toko diketahui, kode masuk lewat `withTenant` seperti biasa.
4. Semua fungsi jenis ini ada di skema `internal`, dengan `search_path` tetap, dan hanya bisa dipanggil peran `restu_app`.

Fungsi pertama adalah `internal.expired_sandboxes(max_rows)`.

## Pilihan lain

- **Koneksi kedua dengan peran pemilik:** satu kesalahan pemakaian membuka data semua toko.
- **Mengulang semua toko satu per satu:** lambat, dan daftar tokonya sendiri tertutup RLS.

## Akibat

- Tes `isolasi-tenant` memeriksa daftar fungsi di skema `internal`. Menambah fungsi berarti memperbarui tes itu, sehingga selalu ada yang membacanya.
