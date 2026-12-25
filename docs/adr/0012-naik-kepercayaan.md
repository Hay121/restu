# 0012. Naik Kepercayaan dan Catatan Pemilik

**Status:** diusulkan 25 Desember 2026. Sudah dipakai di cabang `m4/7-kepercayaan`. Menunggu persetujuan tim.

## Konteks

PRD §5.7 dan §5.8 menulis algoritma Naik Kepercayaan dan aturan Catatan Pemilik. Beberapa hal tidak diatur, dan sebagian berbenturan dengan rancangan restu yang sudah ada: setiap Kartu Restu selama ini milik satu run agen.

## Keputusan

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Bentuk pola | `discount:10-15`, `refund:<=50000` | Selalu rentang: 5%, Rp500.000 untuk tagihan, Rp50.000 untuk *refund*, Rp5.000 untuk ongkir | Satu bentuk untuk empat batas, dan ujungnya selalu angka yang bisa digeser pemilik |
| Restu yang dihitung | Semua | Hanya yang diminta karena batas angkanya terlewati | Restu yang diminta karena sebab lain tidak akan hilang walau batasnya dinaikkan |
| Kapan diusulkan | Begitu hitungannya genap | Hanya bila aksinya boleh otomatis pada tingkat dan pilihan yang sedang dipakai. Hitungannya tetap berjalan | Selama aksinya selalu minta restu, batas yang lebih tinggi tidak berpengaruh |
| Usulan terbuka | Satu untuk tiap pola | Satu untuk tiap batas | Menyetujui salah satu membuat yang lain tidak cocok lagi |
| Penolakan 14 hari terakhir | Di pola itu | Di pola itu dan pola yang lebih kecil dari batas yang sama | Batas 20% juga membuka diskon 12%, yang mungkin baru saja ditolak |
| Angka tertinggi | Tidak diatur | Diskon: `discount.hard_max_pct`. Lainnya: ujung penggeser di halaman Batas Kuasa | Restu tidak mengusulkan yang tidak bisa dipilih pemilik sendiri |
| Kartu tanpa run | `approvals` punya `run_id`, dan `kind` berisi `action`, `question`, atau `mandate_change` (§6.4) | `run_id` hanya boleh kosong untuk `mandate_change`, dijaga `CHECK`. `question` tidak dipakai | Usulan bukan aksi agen. Run tiruan akan tampil di Jejak dan ikut dihitung sekring. Pertanyaan sudah dikenali dari isian kartunya |
| Pola sebuah kartu | Dihitung saat diputuskan | Dicatat saat kartunya dibuat, di `approvals.pattern_key` | Yang dihitung tetap permintaan yang ditanyakan, walau batasnya diubah selagi kartunya menunggu |
| Kapan keputusannya berlaku | Dikerjakan run yang dibangunkan | Langsung, di transaksi keputusannya | Tidak ada run yang menunggu |
| Usulan yang ditolak | Tidak diatur | Hitungannya kembali nol, tanpa masa tunggu 14 hari | Yang ditolak kenaikan batasnya, bukan permintaan pelanggan |
| Usulan yang kedaluwarsa | Tidak diatur | Hitungannya tetap, dan persetujuan berikutnya mengajukannya lagi | Tidak sempat memutuskan bukan berarti menolak |
| Batas yang berubah selagi kartunya menunggu | Tidak diatur | Persetujuannya ditolak dengan penjelasan. Kartunya tetap ada sampai ditolak atau kedaluwarsa | Yang dibaca pemilik bukan lagi yang akan terjadi |
| Jeda dan Ambil alih | Menarik kartu yang menunggu | Usulan tidak ikut ditarik | Tidak ada pekerjaan agen yang dihentikan |
| Usulan di Telegram | Tidak diatur | Dikabarkan tanpa tombol Setujui, dan diputuskan di web | Batas Kuasa hanya diubah dari web. Tanpa kabar, pemilik yang memakai Telegram tidak tahu ada usulan ([ADR 0010](0010-restu-lewat-telegram.md)) |
| Menghapus catatan | Bisa dihapus | Barisnya disimpan dengan `is_active = false` | Riwayatnya tetap ada, dan aplikasi tidak perlu hak `DELETE` |
| Alasan penolakan yang disimpan | Teksnya saja (§6.4) | Teksnya dan nama aksi yang ditolak, di kolom `about` | "Stok menipis" tanpa konteks bisa dibaca model sebagai kabar stok, lalu disampaikan ke pelanggan |
| Menyimpan di halaman Batas Kuasa | Setiap simpan menjadi versi baru (§7.5) | Catatan langsung berlaku tanpa versi baru, dan tercatat di audit | Catatan bukan wewenang. Riwayat versinya tetap hanya berisi perubahan batas |

## Batas yang diketahui

- Lima persetujuan dalam satu menit dihitung sama dengan lima dalam sebulan. PRD tidak meminta jeda di antaranya.
- Selama pesanannya belum dibayar, diskon yang sama untuk isi yang sama tidak ditanyakan lagi, jadi tidak menambah hitungan. Begitu juga persen yang lebih tinggi dari yang sudah ditetapkan pemilik untuk isi pesanan yang sama: kartunya muncul, tetapi bukan karena batas otomatisnya.
- Kartu kurir yang lebih mahal bisa sekaligus punya sebab lain, misalnya paket sebelumnya batal di jalan. Persetujuannya tetap dihitung untuk pola ongkirnya. Sesudah batasnya naik, sebab yang lain itu tetap meminta restu.
- Di toko yang diam, usulan yang waktunya habis baru ditutup saat ada layar yang dibuka atau agennya bekerja. Selama itu usulannya tidak bisa disetujui, karena waktunya diperiksa lagi saat tombolnya ditekan.
- Model bisa saja tidak mengikuti sebuah catatan. Belum ada skenario evaluasi untuk itu, dan belum pernah dicoba dengan model sungguhan.

## Belum dikerjakan

**Usulan penurunan batas** (`saatPemilikMembatalkanAksiOtomatis`, §5.7). Aksi di dalam batas tidak pernah ditanyakan, jadi pemilik tidak punya tombol untuk membatalkannya, dan tidak ada yang bisa dihitung. Untuk sekarang pemilik menurunkan batasnya sendiri di halaman Batas Kuasa.
