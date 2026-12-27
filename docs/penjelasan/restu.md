# Gerbang restu

Berkas: `src/agent/approvals/`, `src/agent/runtime/calls.ts`, `src/app/api/approvals/`, `src/ui/stage/`. Tes: `tests/integration/restu.test.ts`, `tests/integration/gerbang.test.ts`, `tests/integration/rute-keputusan.test.ts`, `tests/unit/segel.test.ts`, `tests/unit/kartu-restu.test.ts`.

## Apa

Kalau mesin kebijakan menjawab "perlu restu", aksinya tidak dikerjakan. Agen membuat satu **Kartu Restu**, lalu berhenti sampai pemilik menyetujui, mengubah lalu menyetujui, atau menolak.

## Kenapa

Uang yang sudah dikembalikan dan pesan yang sudah terkirim tidak bisa ditarik. Karena itu pemilik membaca akibatnya sebelum terjadi: alasan agen, aturan yang dilewati, dampaknya dalam rupiah, buktinya, dan sisa waktunya.

## Alur

1. **Meminta** (`request.ts`). Kartunya, kabar "Sebentar ya, Kak", dan status run `waiting_approval` disimpan dalam satu transaksi. Sesudah itu tidak ada proses yang menunggu.
2. **Memutuskan** (`decide.ts`), dari web atau dari Telegram ([telegram.md](telegram.md)). Menolak selalu boleh. Menyetujui gagal bila pelanggan baru saja menulis lagi dan pesannya belum tampil di layar pemilik. Yang bisa diubah hanya satu isian, misalnya persen diskon. Alasan menolak bisa sekaligus disimpan sebagai Catatan Pemilik. Pemilik boleh melewati ambang yang ia tulis sendiri, tetapi tidak melewati larangan seperti diskon tertinggi.
3. **Capnya jatuh di layar.** Kartu yang baru dicap tetap di tempatnya, lalu menampilkan apa yang dikerjakan Restu sesudahnya. Di Kotak Restu, kartu berikutnya baru mengambil tempat itu sesudah capnya sempat terlihat.
4. **Mengerjakan** (`calls.ts`). Tombolnya hanya mencatat keputusan dan membangunkan run. Sebelum bertindak, agen memeriksa aturannya lagi dan menghitung ulang dampaknya. Kalau hasilnya berbeda dari isi kartu, aksinya batal (`STALE`) dan agen menyusun ulang.
5. **Tidak diputuskan.** Sesudah 30 menit kartunya kedaluwarsa. Tidak ada yang dikerjakan, pelanggan dikabari dengan kalimat tetap, dan run-nya ditutup. Penyapu berkala (`runtime/tick.ts`) mengurusnya walau tidak ada layar yang terbuka.
6. **Jeda, Ambil alih, atau Blokir.** Kartunya ditarik dan pesan pelanggannya kembali ke antrean.

**Segel** (`seal.ts`). Isi kartu, argumen, dan keputusannya ditandatangani dengan rahasia server (HMAC). Baris yang diubah langsung di basis data tidak cocok lagi dengan segelnya, jadi tidak dikerjakan.

Dua *tool* memakai kartu dengan cara lain. `ask_owner` menanyakan sesuatu dan menerima jawaban pemilik. `handover_to_human` menyerahkan percakapan, dan hanya perlu restu pada tingkat Pantau.

Satu kartu tidak berasal dari agen: usulan menaikkan batas ([kepercayaan.md](kepercayaan.md)). Tidak ada run yang menunggunya, jadi keputusannya langsung berlaku, dan Jeda atau Ambil alih tidak menariknya.

Kalimat tetap dari sistem, misalnya "Sebentar ya, Kak", juga menuruti pilihan "Kirim pesan: perlu restu". Kalau pemilik ingin membaca setiap pesan lebih dulu, kabar itu tidak dikirim.

## Cara uji

`pnpm test:integration restu gerbang rute-keputusan` dan `pnpm test:unit segel kartu-restu`.

## Pertanyaan yang mungkin diajukan juri

- **Bisakah agen menyetujui kartunya sendiri?** Tidak. Keputusan bukan *tool*, dan ESLint menolak berkas *tool* yang mengimpor `approvals/` (INV-09). `wewenang-tool.test.ts` memastikan kodenya juga tidak terbawa lewat berkas lain.
- **Bagaimana kalau tombolnya ditekan dua kali, atau dari dua layar?** Baris run dikunci dulu. Yang kedua mendapat jawaban "sudah diputuskan", dan aksinya tetap satu kali.
- **Apa buktinya tidak ada yang lolos tanpa restu?** `gerbang.test.ts` menjalankan semua *tool* pada tingkat Pantau dan Dampingi, lalu memastikan yang perlu restu tidak mengubah apa pun. Daftarnya dibaca dari kode, jadi *tool* baru ikut diuji.
- **Kenapa aksinya tidak langsung dikerjakan rute keputusan?** Supaya hanya ada satu jalan menuju aksi. Panggilan yang disetujui melewati `handleCall`, sama seperti yang otomatis.
- **Kenapa kartunya bisa kedaluwarsa?** Harga, stok, dan keinginan pelanggan berubah. Persetujuan untuk keadaan kemarin belum tentu masih diinginkan hari ini. Lamanya bisa diatur pemilik.
- **Kenapa tidak ada tombol "setujui semua"?** Pemilik jadi menyetujui tanpa membaca. Satu kartu, satu keputusan.
