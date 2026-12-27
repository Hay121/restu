# Mulai dari sini

Halaman ini mengikuti satu pesan pelanggan, dari layar sampai keputusan pemilik dan Jejak. Buka berkasnya sesuai urutan; tiap berkas pendek dan bisa dibaca dari atas ke bawah.

Dua istilah dipakai di semua halaman:

- **M0 sampai M6** adalah tahap pengerjaan (PRD §10.3). Halaman-halaman ini menggambarkan keadaan sesudah M5.
- **Satu *run*** adalah satu kali agen bekerja sampai pekerjaannya selesai. Yang memulainya pesan pelanggan, kejadian seperti pembayaran masuk, atau perintah pemilik.

| Langkah | Berkas | Yang terjadi |
|---|---|---|
| 1 | `src/ui/stage/use-stage.ts` | Peramban mengirim pesan, lalu terus bertanya kabar terbaru selama agen bekerja |
| 2 | `src/app/api/sim/messages/route.ts` | Memeriksa asal, sesi, dan jatah pesan; menyimpan pesannya; menjawab; baru sesudah itu membangunkan agen |
| 3 | `src/agent/runtime/triggers.ts` | Menunggu 4 detik, lalu memulai satu run untuk semua pesan yang belum dijawab |
| 4 | `src/agent/runtime/advance.ts` | Mengerjakan run satu langkah tiap putaran sampai selesai |
| 5 | `src/agent/llm/chain.ts` | Meminta satu giliran ke model. Jawabannya biasanya permintaan memakai *tool* |
| 6 | `src/agent/runtime/calls.ts` | Memeriksa argumen, membaca fakta, bertanya ke mesin kebijakan, baru mengerjakan *tool*-nya |
| 7 | `src/agent/policy/engine.ts` | Memutuskan: boleh, perlu restu, atau dilarang |
| 8 | `src/domain/orders/draft.ts` | Menghitung total dari katalog dan mengunci stok |
| 9 | `src/agent/approvals/request.ts` | Kalau perlu restu: menyimpan Kartu Restu, mengabari pelanggan, lalu menidurkan run |
| 10 | `src/agent/approvals/decide.ts` | Mencatat keputusan pemilik dan membangunkan run. Aksinya dikerjakan lagi lewat langkah 6 |
| 11 | `src/agent/runtime/finish.ts` | Menutup run, kecuali ada pesan pelanggan yang baru masuk |
| 12 | `src/agent/trace/stage.ts` | Merakit isi layar, termasuk Jejak. Di Jejak, nama jalan dan nomor telepon disamarkan |

## Empat gagasan yang harus bisa dijelaskan semua anggota

1. **LLM memutuskan, kode menegakkan.** Model boleh meminta tagihan dibuat. Boleh atau tidaknya diputuskan `src/agent/policy`, dan angkanya dihitung `src/domain`.
2. **Semua keadaan ada di basis data.** Proses boleh mati kapan saja. Run dilanjutkan dari langkah terakhir yang tersimpan.
3. **Yang berisiko menunggu orang.** Persetujuan bukan *tool*, jadi model tidak punya jalan untuk menyetujui permintaannya sendiri.
4. **Transaksi selalu singkat.** Model AI dan layanan luar dipanggil di luar transaksi, supaya kunci dan koneksi tidak tertahan menunggu jaringan.

## Daftar penjelasan

| Topik | Halaman |
|---|---|
| Fondasi | [Konfigurasi](konfigurasi.md), [Isolasi antartoko](isolasi-tenant.md), [Audit berantai](audit.md), [Sesi dan toko demo](sesi-sandbox.md), [Ketahanan demo](ketahanan-demo.md), [Mode Tur](mode-tur.md), [Status layanan](status-layanan.md), [Keamanan web](keamanan-web.md), [Aksesibilitas](aksesibilitas.md) |
| Inti agen | [Siklus agen](siklus-agen.md), [Mesin kebijakan](mesin-kebijakan.md), [Gerbang restu](restu.md), [Batas Kuasa dan sekring](batas-kuasa.md), [Naik Kepercayaan dan Catatan Pemilik](kepercayaan.md), [*Tool* agen](tool-agen.md), [Lapisan LLM](lapisan-llm.md) |
| Pekerjaan agen | [Pembayaran masuk sampai paket tiba](pengiriman.md), [Misi pemilik](misi.md), [Kuitansi, rekap, dan stok dari berkas](berkas.md), [Tindak lanjut](tindak-lanjut.md), [Evaluasi agen](evaluasi.md), [Uji Batas](uji-batas.md) |
| Aturan toko | [Pesanan, ongkir, dan stok](pesanan-dan-stok.md), [Tagihan dan pembayaran](pembayaran.md), [Bukti transfer](bukti-transfer.md) |
| Layanan luar | [Xendit dan Biteship](integrasi.md), [Restu lewat Telegram](telegram.md) |
| Layar | [Tampilan](tampilan.md), [Halaman depan](halaman-depan.md), [Panggung Demo](panggung-demo.md), [Konsol pemilik](konsol.md) |

Gambaran seluruh sistem dalam dua diagram ada di [ARSITEKTUR.md](../ARSITEKTUR.md). Alasan di balik keputusan besar ada di [docs/adr](../adr/README.md).
