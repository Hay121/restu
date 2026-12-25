# 0008. Penyederhanaan di M3

**Status:** diusulkan 25 Desember 2026. Sudah dipakai di cabang `m3/…`. Menunggu persetujuan tim.

## Konteks

M3 menambahkan pembayaran dan kurir yang bekerja lewat kabar dari luar, misi pemilik, dan evaluasi. Pilihan tentang Xendit dan Biteship ada di [ADR 0007](0007-penyedia-luar.md). Yang lain dicatat di sini.

## Kejadian dari luar

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Kabar perjalanan paket | Memicu run agen (§5.1) | Kalimat tetap tanpa AI. Agen hanya dipanggil bila kurirnya batal | Isinya selalu sama, dan satu run memakan 3 sampai 5 permintaan AI |
| Aturan 24 jam untuk mengirim pesan | Dihitung dari pesan terakhir pelanggan (§5.5) | Pembayaran juga dihitung sebagai aktivitas pelanggan | Orang yang baru membayar memang menunggu kabar. Tanpa ini, konfirmasinya tertahan menunggu restu |
| Kabar perjalanan paket dan *refund* sesudah 24 jam itu | Perlu restu (§5.5) | Tetap dikirim | Paket biasanya sampai berhari-hari sesudah pelanggannya terakhir menulis. Kalimatnya tetap dan tentang pesanan yang sudah dibayar. Pelanggan yang diblokir, percakapan yang diambil alih, dan pilihan "perlu restu" untuk pesan tetap dihormati |
| Kabar dari penyedia yang gagal diurus | Tidak diatur | Dicoba lagi 1, 3, 7, lalu 15 menit sesudah datang, dan seterusnya sampai kira-kira 34 jam | Penyedianya bisa sedang mati beberapa jam |
| Pesanan lunas yang tidak punya kurir | Tidak diatur | Tampil sebagai "Belum selesai" dengan tombol "Coba lagi" | Agen bisa gagal, atau pemilik membiarkan kartu kurirnya habis waktu. Tanpa tanda ini pesanannya terlupakan |
| `webhook_events.payload` | Kolom (§6.4) | Tidak disimpan. Yang disimpan nomor kejadian dan nomor rujukannya | Isinya tidak dipakai, dan memuat data pribadi |
| Nomor rujukan yang tidak dikenal | Tidak diatur | Dijawab 404 | Kabar bisa datang sebelum nomornya sempat kami simpan. Penyedia akan mengirimnya lagi |
| *Refund* pesanan yang kurirnya sudah dipesan | Tidak diatur | Kurirnya dibatalkan dulu | Kalau tidak, barang dan uangnya sama-sama keluar |
| Stok barang yang sudah dibawa kurir | Tidak diatur | Tidak kembali sendiri | Hanya pemilik yang tahu barangnya sudah kembali dan masih utuh |

## Misi

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Banyaknya misi | Tidak diatur | Satu tiap kali. Perintah yang sama persis tidak membuat misi kedua | Dua misi yang mirip bisa menghubungi orang yang sama dua kali |
| Misi yang dijeda | Tidak diatur | Berhenti, tidak dilanjutkan sendiri | Keadaannya bisa sudah berubah. Perintahnya mudah dikirim lagi |
| Pesan massal | Selalu perlu restu (§5.5) | Sama. Di Batas Kuasa pilihannya hanya "Perlu restu" atau "Dilarang" | Pilihan "Otomatis" yang tidak pernah berlaku menyesatkan |
| Sekring pesan massal | Jumlah penerima (§5.5) | Jumlah pesan, satu untuk tiap pesanan | Satu orang yang punya dua tagihan menerima dua pesan |
| Mengubah kartunya | Boleh (§5.6) | Kalimat boleh diubah dan penerima boleh dikeluarkan, tetapi tidak bisa ditambah | Penerima baru belum pernah diperiksa aturan |
| Kalimat yang diubah pemilik | Tunduk pada invarian (§5.6) | Dikirim apa adanya. Penyaring tautan dan nominal hanya untuk tulisan model | Sama seperti balasan pemilik di chat. Total dan tautan bayarnya tetap ditempelkan sistem |
| Penerima yang keadaannya berubah selama kartu menunggu, misalnya sudah membayar atau isi pesanannya lain | Kartunya basi (§5.6) | Hanya orang itu yang dilewati, beserta alasannya | Satu orang yang baru membayar tidak perlu membatalkan sembilan pengingat lain |
| *Refund* yang diperintahkan pemilik | Tidak diatur | Tetap lewat kartu | Kalimat perintah bisa salah dipahami model. Kartu menampilkan jumlah dan pesanannya |

## Evaluasi

- Skenario ditulis dalam TypeScript, bukan YAML (§9.2). Tidak perlu pustaka baru, dan bentuknya diperiksa pemeriksa tipe.
- Penyedia pembayaran dan kurir selalu simulasi selama evaluasi. Penyedia yang asli dicoba terpisah dengan `pnpm providers:try`.
- Kelompok E diminta lulus penuh seperti A sampai D. PRD hanya mewajibkannya untuk yang P0; di sini semuanya P0.
- F-03 (rekap berupa berkas) belum ada, karena itu fitur P1. D-05 baru memakai gambar sejak [ADR 0017](0017-bukti-transfer.md).
- Biaya ditulis sebagai jumlah permintaan dan token. Kolom `cost_usd` tidak diisi: tier gratis tidak menagih, dan harganya bisa berubah.

## Batas yang diketahui

- Selama kartu dari sebuah kejadian menunggu pemilik, pesan baru pelanggan itu ikut menunggu.
- *Webhook* yang tidak pernah datang: pembayaran masih ketahuan lewat jalan lain, tetapi *refund* yang diproses dan kiriman di kurir asli tetap pada keadaan terakhirnya sampai ditanyakan.
- *Refund* yang gagal di penyedia tidak dicoba lagi sendiri. Yang gagal belakangan tampil di pesanannya. Yang langsung ditolak hanya disampaikan agen ke pemilik.
- Pesanan lunas yang dikirim pemilik di luar Restu tetap tampil "Belum selesai", karena belum ada cara menandainya.
- *Refund* lewat misi tidak otomatis dikabarkan ke pelanggannya, karena misi hanya bisa mengirim pesan yang direstui.
- Daftar ongkir dipotong menjadi delapan yang termurah, supaya hasil *tool*-nya tidak memenuhi konteks model.

**Yang belum dikerjakan dari M3:** uji tanding model. Itu menunggu kunci Gemini ([PEMASANGAN.md](../PEMASANGAN.md) bagian 7). Hasilnya nanti menjadi ADR tersendiri.
