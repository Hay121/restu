# 0016. Batalkan, lacak, dan tindak lanjuti pesanan

**Status:** diusulkan 25 Desember 2026. Sudah dipakai di cabang `m4/2-pesanan`. Menunggu persetujuan tim.

## Konteks

PRD §5.4 menaruh tiga *tool* pesanan di P1: `cancel_order`, `track_shipment`, dan `schedule_followup`. Beberapa hal tidak diatur atau berbenturan dengan aturan lain.

## Keputusan

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Membatalkan pesanan yang sudah dibayar | Lewat `cancel_order`, perlu restu (§5.5) | Ditolak dan diarahkan ke `issue_refund` | Membatalkannya berarti mengeluarkan uang. Dengan satu pintu, batas *refund*, kartu, dan sekringnya tidak bisa dilewati dari samping |
| Pesanan yang ternyata baru saja dibayar | Tidak diatur | Penyedianya ditanya dulu, dan pembatalannya gagal | *Webhook* bisa belum sampai |
| Kabar paket yang dibaca `track_shipment` | Hanya membaca | Ikut disimpan, dan pesanannya ikut berpindah status | Sama dengan `check_payment_status`. Kalau tidak, chat berkata "sudah sampai" sedangkan layar pemilik berkata "dikirim" |
| Nomor resi | Tidak diatur | Model hanya diberi tahu ada atau belum | Nomornya selalu ditempelkan sistem, jadi tidak bisa salah tulis |
| Restu untuk menjadwalkan | Otomatis, jenisnya tulis internal (§5.4) | Otomatis di semua tingkat | Jadwalnya hanya catatan agen untuk dirinya sendiri. Tidak ada yang terkirim, dan semua aksinya nanti tetap melewati mesin kebijakan |
| Yang boleh ditindaklanjuti | Tidak diatur | Pesanan yang menunggu dibayar atau menunggu paketnya sampai | Selain itu tidak ada yang bisa berubah sendiri |
| Banyaknya jadwal | Paling banyak 3 untuk satu pesanan | Sama, dan hanya satu yang menunggu | Jadwal yang bertumpuk berarti pelanggan ditagih beberapa kali sekaligus |
| Jamnya | Tidak diatur | Digeser ke 08.00 sampai 20.00 WIB | Pengingat tengah malam mengganggu orang |
| Pelanggan menulis lebih dulu, membayar, atau paketnya sampai | Tidak diatur | Jadwalnya selesai, dan kartu yang menunggu ditarik | Pengingatnya tidak diperlukan lagi, dan pesan atau pembayarannya tidak boleh tertahan menunggu keputusan tentang pengingat |
| Kolom `scheduled_jobs` | `kind, run_at, payload, status, attempts` (§6.4) | `topic, run_at, note, started_at` | Yang dijadwalkan hanya satu jenis. Diulang atau tidaknya sudah diatur run peristiwa |

## Batas yang diketahui

- Jadwal diperiksa penyapu berkala tiap menit, jadi bisa meleset beberapa menit.
- Pesanan yang dibatalkan lewat misi tidak otomatis dikabarkan ke pelanggannya. Agen menyebutnya di laporan.

## Usulan yang belum dikerjakan

**"Tandai sudah kukirim sendiri".** Pesanan lunas yang diantar pemilik tanpa kurir tetap tampil "Belum selesai" ([ADR 0008](0008-penyederhanaan-m3.md)). Satu tombol di halaman pesanan, hanya untuk pemilik, bisa menandainya sebagai dikirim. Ini menambah satu perpindahan status di luar PRD, jadi menunggu keputusan tim.
