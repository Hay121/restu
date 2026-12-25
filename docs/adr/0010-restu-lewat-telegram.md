# 0010. Restu pemilik lewat Telegram

**Status:** diusulkan 25 Desember 2026. Menunggu persetujuan tim.

## Konteks

PRD §4.4 menaruh restu lewat Telegram di P1. Garis besarnya ada di §5.6 dan §6.7: pemilik menautkan akunnya dengan `/start <kode>`, kartunya datang dengan tombol, dan keputusannya hanya diterima dari akun yang tertaut.

Saat keputusan ini dibuat belum ada bot sungguhan. Semuanya ditulis dari [dokumentasi resmi](https://core.telegram.org/bots/api) dan diuji dengan jawaban tiruan, jadi waktu itu **belum pernah dicoba ke Telegram sungguhan**. Percobaan pertamanya dicatat di [telegram.md](../penjelasan/telegram.md).

## Keputusan

### 1. Pesannya disamakan dengan kartunya, bukan dikirim dari tiap kejadian

Kartu berubah dari banyak tempat: diputuskan di web, lewat waktu, ditarik karena Jeda atau Ambil alih, atau pelanggannya menulis lagi. Kalau tiap tempat itu harus ingat mengabari Telegram, satu yang terlupa meninggalkan tombol yang tampak masih berlaku.

Dipakai satu fungsi, `syncTelegram`. Ia membandingkan kartu di basis data dengan pesan yang sudah terkirim, lalu mengirim atau menyunting yang berbeda. Pemanggilnya empat: agen yang selesai bekerja, tombol pemilik di web, tombol atau penautan di Telegram, dan penyapu tiap menit. Panggilan yang terlewat hanya membuat pesannya terlambat.

Tiap toko punya satu giliran (`busy_until`), jadi dua pemanggil yang datang bersamaan tidak mengirim kartu yang sama dua kali. Kalau Telegram tidak menjawab, gilirannya dibiarkan habis sendiri, jadi percobaan berikutnya paling cepat dua menit kemudian.

### 2. Wewenang diperiksa dari data di server

| Yang diperiksa | Yang ditahan |
|---|---|
| Rahasia di *header* setiap kabar | Orang yang mengirim kabar palsu ke alamat *webhook* |
| Pesannya masih tercatat sebagai kartu milik satu toko | Tombol dari tautan yang sudah dilepas atau diganti |
| Akun yang menekan sama dengan akun yang tertaut | Orang lain |
| Tanda tangan tombolnya cocok | Tombol karangan, dan tombol dari sebelum pelanggan menulis lagi |

Sesudah itu keputusannya lewat `decideApproval`, fungsi yang sama dengan di web. Aturannya tidak ditulis dua kali.

### 3. Yang berbeda dari PRD atau tidak diatur di sana

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Pustaka | `grammy` (§6.2) | Memanggil API-nya langsung | Yang dipakai hanya enam metode. Jalan ke layanan luar sudah ada (`src/integrations/http.ts`) dan sudah membedakan gagal, ditolak, dan belum pasti |
| Telegram untuk pelanggan | Ada di P1 (§6.7) | Tidak dibuat | Yang diperlukan sekarang keputusan pemilik. Pesan lain ke bot dijawab kalimat tetap dan tidak pernah dibaca agen |
| Isi tombol | Id restu dan tanda tangan pendek (§6.7) | Aksi dan tanda tangan penuh | Telegram membatasi isinya 64 byte. Kartunya dikenali dari nomor pesannya, yang dicatat server saat mengirim |
| Yang bisa diputuskan | Tidak diatur | Setujui dan Tolak untuk nilai yang diminta agen | Mengubah nilai, menjawab pertanyaan, dan menyunting pesan massal perlu diketik. Kartu yang terlalu panjang atau bergambar juga hanya di web, karena yang tidak terbaca utuh tidak boleh disetujui. Begitu juga usulan kenaikan batas ([ADR 0012](0012-naik-kepercayaan.md)), karena Batas Kuasa hanya diubah dari web. Bagian kartu yang baru ikut aturan itu sampai ditulis di pesannya |
| Lewat mana diputuskan | Kolom `decided_by` dan `decided_via` (§6.4) | Kolom `decided_via` | Pemiliknya tetap satu untuk tiap toko, jadi `decided_by` tidak menambah apa pun |
| Tautan yang dibuka orang lain | Tidak diatur | Kodenya acak, berlaku 10 menit, untuk satu kali. Yang disimpan hanya sidiknya | Akun yang membukanya berhak memutuskan kartu. Halamannya mengingatkan itu, lalu menampilkan nama akun yang tertaut |
| Toko juri | Tidak diatur | Tidak bisa ditautkan, dan server juga menolaknya | Tokonya dipakai bersama. Satu juri akan menerima dan memutuskan kartu juri lain |
| Toko dikembalikan ke awal | Tidak diatur | Tautannya ikut hilang | *Reset* menghapus seluruh isi toko ([ADR 0009](0009-header-dan-ketahanan-demo.md)). Halaman Pengaturan mengatakannya di sebelah tombolnya |
| `FEATURE_TELEGRAM` | Contohnya `true` (§6.11) | Bawaannya `false`. Kalau `true`, ketiga isian lainnya wajib | Tanpa bot, tombol "Tautkan Telegram" hanya membuat orang menunggu |

### 4. Data pelanggan yang lewat Telegram

Isi kartu yang menunggu sama dengan di web, jadi memuat nama pelanggan, kutipan chat, riwayat belanja, dan alamat kirim di kartu tagihan dan kurir. Tanpa itu pemilik memutuskan tanpa tahu sebabnya. Sesudah diputuskan, pesannya disunting menjadi judul dan hasilnya saja. Yang tersimpan di server Telegram di luar kendali kita. Di demo semua datanya fiktif; toko sungguhan perlu menyebutnya di kebijakan privasinya.

## Batas yang diketahui

- **Kartu bisa tampil dua kali.** Kalau jawaban Telegram hilang di jalan, kartunya dikirim lagi oleh percobaan berikutnya. Tombol di pesan yang tidak tercatat ditolak, jadi keputusannya tetap satu.
- **Tekanan tombol bisa hilang.** Kabar dijawab 200 dulu, baru dikerjakan. Kalau servernya mati di antara keduanya, tombolnya harus ditekan lagi. Kartunya sendiri masih menunggu.
- **Kartu yang lewat waktu** baru berubah di Telegram sesudah penyapu atau agen berikutnya bekerja. Tombolnya sudah ditolak sejak waktunya habis.
- **Kartu yang ditolak Telegram**, misalnya karena botnya diblokir, tidak dikirim lagi. Halaman Pengaturan mengatakannya, dan kartunya tetap menunggu di web.
- **Kartu dari misi** bisa datang terlambat kalau saat itu agen juga mengurus percakapan lain.
- **Pesan lama tetap ada di chat** sesudah tautannya dilepas atau tokonya dikembalikan ke awal. Tombolnya dijawab "Kartu ini tidak berlaku lagi."
- **"Buka di Restu"** hanya berguna di peramban yang memegang sesi tokonya. Toko demo tidak punya *login*, jadi di perangkat lain yang terbuka halaman tanpa toko.
- **Mengganti bot** berarti semua pemilik menautkan akunnya lagi.
