# 0003. Kunci run

**Status:** diusulkan 24 Desember 2026, disebut "ADR c" di rencana M0. Sudah dipakai di cabang `m1/…` supaya bisa dibaca dan dicoba. Menunggu persetujuan tim.

## Konteks

PRD §5.2 mengunci run selama 60 detik di awal, lalu bekerja sampai 240 detik. Akibatnya:

- sesudah 60 detik kuncinya habis selagi pekerjanya masih bekerja, sehingga pekerja kedua bisa ikut mengerjakan run yang sama;
- pekerja pertama yang selesai belakangan melepas kunci milik pekerja kedua.

Pelanggan bisa menerima balasan atau tagihan ganda.

## Keputusan

1. Kunci berisi token acak pemegangnya dan berlaku 90 detik. Itu lebih lama dari giliran model terpanjang dengan semua cadangannya, yaitu 60 detik.
2. Setiap penulisan atas nama run memperpanjang kunci dalam transaksi yang sama (`write` di `locks.ts`). Kalau tokennya sudah diganti, seluruh transaksi batal.
3. Kunci hanya bisa dilepas oleh pemegangnya.
4. Basis data menolak hasil kedua untuk panggilan *tool* yang sama (indeks unik `agent_steps_one_result`).

## Pilihan lain

- **Kunci bawaan PostgreSQL (*advisory lock*):** terikat ke koneksi, sedangkan pooler Supabase meminjamkan koneksi per transaksi.
- **Kunci 300 detik tanpa perpanjangan:** run yang prosesnya mati baru bisa dilanjutkan lima menit kemudian.

## Akibat

- Run yang ditinggal dilanjutkan paling lambat kira-kira 110 detik kemudian, yaitu umur kunci ditambah jeda `/api/sync`. Syaratnya panggungnya masih dibuka, atau pelanggannya menulis lagi. Penyapu berkala menyusul di M2. Run yang kehabisan waktu dilanjutkan dengan cara yang sama, jadi rute `/api/internal/advance` (PRD §6.5) tidak dibuat.
- Kolom `heartbeat_at` tidak diperlukan. `locked_until` sudah menunjukkan run yang ditinggal.
- Panggilan ke layanan luar masih bisa terjadi dua kali bila prosesnya mati tepat sesudahnya. Karena itu setiap permintaan yang membuat sesuatu di penyedia membawa kunci yang tetap.

Buktinya di `tests/integration/agen.test.ts`, bagian "proses yang mati di tengah jalan".
