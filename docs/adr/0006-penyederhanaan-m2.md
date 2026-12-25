# 0006. Penyederhanaan di M2

**Status:** diusulkan 25 Desember 2026. Sudah dipakai di cabang `m2/…`. Menunggu persetujuan tim.

## Konteks

M2 menambahkan Kartu Restu, *refund*, serah-terima, Jeda, Batas Kuasa, sekring, dan penyapu berkala. Di beberapa tempat PRD tidak menyebut apa yang terjadi, atau caranya lebih rumit daripada yang diperlukan. Pilihannya dicatat di sini.

## Restu dan run

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Kartu kedaluwarsa | Hasil `APPROVAL_EXPIRED` dikembalikan ke agen (§5.6, §5.11) | Run ditutup dengan status `cancelled`, dan pelanggan menerima satu kalimat tetap | Giliran model tambahan sesudah 30 menit tidak menghasilkan apa pun yang baru. Pesan berikutnya dari pelanggan dikerjakan run baru |
| Kartu yang ditarik karena Jeda atau Ambil Alih | Tidak diatur | Kartunya batal dan pesannya kembali ke antrean | Agen mulai lagi dari keadaan terbaru, bukan dari kartu yang mungkin sudah basi |
| Pertanyaan yang baru dijanjikan jawabannya | Tidak diatur | "Kucek dulu ya" belum dihitung sebagai jawaban. Pertanyaannya kembali ke antrean bila agen dihentikan sebelum selesai mengecek | Tanpa itu, pelanggan yang sudah dijanjikan jawaban harus menulis lagi |
| Percobaan otomatis | Tidak diatur | Tiga kali per pesan. Sesudah itu pemilik menekan "Coba lagi", yang memotong satu jatah pesan | Pesan yang selalu membuat agen gagal tidak boleh diulang tanpa akhir |
| Urutan pemeriksaan | Invarian, status agen, tingkat otonomi, baru aturan mandat (§5.5) | Larangan dari aturan *tool*, termasuk yang dari mandat, diperiksa sebelum status dan tingkat | Hasilnya sama ketat, karena yang paling ketat selalu menang. Yang berbeda hanya alasan yang dibaca pemilik: "melewati diskon tertinggi" lebih berguna daripada "di tingkat Pantau semua perlu restu" |
| Isi tabel `approvals` | Kolom untuk judul, alasan, dampak, bukti, dan risiko (§6.4) | Satu kolom `card`, sebagian dari `args` | Kartunya disegel sebagai satu kesatuan dan tidak pernah dicari per kolom |
| `args_hash`, `executed_at`, `execution_status` | Kolom (§6.4) | `args_hash` menjadi `seal` (HMAC atas seluruh kartu). Hasilnya dibaca dari `agent_steps` | HMAC tidak bisa dibuat ulang tanpa rahasia server. Hasil yang disimpan dua kali bisa berbeda |
| Siapa dan lewat apa (`decided_by`, `decided_via`) | Kolom (§6.4) | Hanya di audit | Baru ada satu pemilik dan satu kanal. Kolom `decided_via` menyusul bersama restu lewat Telegram ([ADR 0010](0010-restu-lewat-telegram.md)) |

## *Tool*

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Jenis risiko `ask_owner` dan `handover_to_human` | `meta` (§5.4) | `write_internal` dan `external_comm` | Keduanya mengubah sesuatu: yang satu menahan run, yang lain mengirim kabar ke pelanggan. Pada tingkat Pantau, serah-terima lewat kartu |
| `issue_refund` | Status dan alasan dari penyedia (§6.4), tersedia juga untuk peristiwa dan misi | Tanpa status, hanya dari percakapan, satu *refund* per pembayaran | Penyedia simulasi selalu langsung berhasil. Status ditambahkan bersama Xendit di M3 |
| Status pesanan sesudah *refund* | Tidak diatur | Barang yang menentukan, bukan nominalnya | Ongkir bisa tidak ikut dikembalikan. Pesanan ditutup bila semua barangnya dikembalikan, dan stoknya kembali selama belum dikirim |
| Umur sebuah keputusan pemilik | Tidak diatur | Diskon yang disetujui berlaku untuk barang yang sama walau tagihannya diganti. Penolakan diskon hanya mengikat pesanan itu. *Refund* yang pernah ditolak selalu ditanyakan lagi | Pemilik tidak ditanya dua kali untuk hal yang sama, dan yang sudah ia tolak tidak lolos lewat jumlah yang lebih kecil |
| Angka dalam jawaban pemilik | Tidak diatur | Dibaca agen, tetapi tidak boleh dijanjikan ke pelanggan | INV-01: harga dan total hanya dari server. Potongan tetap harus lewat *tool* diskon |
| Persen di pesan keluar | Hanya nominal yang diperiksa (§6.9) | Persen juga, dengan tanda `%` atau kata "persen" | Janji diskon sama mahalnya dengan nominal yang salah. "Diskon 20" tanpa tanda persen masih lolos |

## Batas Kuasa dan sekring

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Tingkat Dampingi | Semua aksi selain membaca perlu restu (§5.5), tetapi agen boleh menjawab otomatis (§5.7) | Mengikuti §5.7: membaca dan membalas chat otomatis, sisanya perlu restu | Kedua bagian itu bertentangan. Agen yang minta restu untuk setiap balasan sudah ada, yaitu Pantau |
| Pilihan per aksi | Matriks bebas (§5.5) | Hanya bisa memperketat. Aksi yang sudah disetujui lewat kartu tetap jalan walau pilihannya kemudian "Dilarang" | Matriks yang bisa melonggarkan membuat ambang tidak berarti |
| Mengirim pesan | Bisa dilarang | Bisa minta restu, tidak bisa dilarang | Agen yang tidak boleh menjawab membuat pelanggan menunggu tanpa kabar. Untuk itu ada Jeda |
| Yang dihitung sekring | Tidak diatur | Hanya aksi otomatis. Diskon dihitung sekali per pesanan, yang terbaru. Pesan dihitung 60 menit terakhir, sisanya per hari WIB | Yang sudah ditimbang pemilik bukan tanda agen yang lepas kendali |
| Sesudah sekring putus | Tidak diatur | Seluruh toko dijeda. Hitungannya mulai dari nol sesudah pemilik menyalakan lagi | PRD §5.5 meminta agen berhenti. Tanpa hitungan baru, sekringnya langsung putus lagi |
| Ketepatan | Tidak diatur | Bisa terlewat satu aksi bila dua percakapan dikerjakan bersamaan | Kunci untuk seluruh toko membuat semua percakapan bergantian. Batas yang tidak boleh meleset dijaga invarian |

**Yang perlu diputuskan tim:** satu pelanggan yang sangat cerewet bisa membuat agen berhenti untuk semua pelanggan. Pilihan yang lebih lunak: sekring pesan hanya menghentikan percakapan itu dan menyerahkannya ke pemilik. Yang dipakai sekarang mengikuti PRD.

## Penyapu berkala (`/api/internal/tick`)

- Satu panggilan mengurus paling banyak 20 toko dan mengerjakan tiga percakapan. Urutannya acak supaya toko yang selalu gagal tidak menghalangi yang lain. Sisanya dikerjakan menit berikutnya.
- Rute `/api/internal/advance` tidak dibuat; alasannya di [ADR 0003](0003-kunci-run.md).
- Tabel `scheduled_jobs` tidak dibuat. Semua pekerjaan berkala bisa dibaca dari keadaan datanya: waktu kedaluwarsa, kunci run, dan antrean pesan.
- Tagihan yang melewati batas waktunya belum ditutup. Statusnya harus ditanyakan ke penyedia dulu, jadi menunggu Xendit di M3.
- Run yang prosesnya selalu mati sebelum menulis satu langkah pun tidak punya batas percobaan sendiri. Yang menahannya jatah permintaan harian.

## Lain-lain

- `GET /api/mandate` (§6.5) tidak dibuat. Halamannya membaca langsung di server.
- `LLM_FAKE_TURN_MS` memberi jeda buatan di mode naskah, supaya tombol Jeda sempat dicoba. Bawaannya 600 milidetik dan tidak berlaku untuk Gemini.
- Cabang `m2/2` sampai `m2/4` harus dipasang bersama. Gerbang tanpa layar keputusan membuat pelanggan menunggu 30 menit.
