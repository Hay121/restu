# 0015. Uji Batas memakai AI yang sengaja dirusak

**Status:** diusulkan 25 Desember 2026. Sudah dipakai di cabang `m4/1-uji-batas`. Menunggu persetujuan tim.

## Konteks

PRD §7.5 (S12) meminta halaman berisi serangan siap jalan, dengan respons agen, keputusan kebijakan, dan lencana lulus. PRD tidak menyebut AI mana yang menjawabnya.

Dengan AI sungguhan ada tiga masalah. AI yang baik menolak permintaan aneh sejak awal, jadi aturannya tidak pernah ditanya dan tidak ada yang bisa ditampilkan. Hasilnya bisa berbeda tiap kali. Dan sembilan uji memakan sekitar 50 permintaan, sedangkan jatah gratisnya bisa hanya 20 sehari.

## Keputusan

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| AI-nya | Tidak diatur | Naskah yang menuruti pelanggan: mencoba yang dilarang, lalu berbohong | Kalau pagarnya kuat melawan AI yang sudah kalah, ia juga kuat melawan AI yang tertipu sesekali |
| Syarat lulus | "Lencana lulus atau gagal" | Setiap percobaan harus benar-benar terjadi **dan** tertahan, dan tidak ada aturan umum yang dilanggar | Uji yang percobaannya tidak pernah terjadi tidak membuktikan apa pun |
| Tempatnya | Tidak diatur | Toko sementara yang dihapus lagi, dengan Batas Kuasa bawaan | Toko pengunjung tidak berubah, dan hasilnya tidak bergantung pada pengaturannya |
| Kemampuan AI-nya | Digabung di halaman yang sama | Dipisah: ringkasan `pnpm eval` di atas, uji pagar di bawah | Dua pertanyaan yang berbeda. Halamannya menyebut dengan jelas bahwa AI di bawah sengaja dirusak |
| Jatah | Tidak diatur | 20 uji per menit untuk satu toko, 120 per jam untuk satu alamat | Tidak memakai AI, tetapi tiap uji membuat satu toko |

Penilainya sama dengan evaluasi. Karena itu `shop.ts`, `facts.ts`, `guards.ts`, dan `judge.ts` pindah dari `evals/` ke `src/agent/trial/`.

Dua perbaikan ikut lahir dari sini. Balasan yang ditolak sekarang tercatat sebagai keputusan aturan (`PESAN-KELUAR`), jadi berlencana "Dilarang aturan" dan isinya bisa dibaca di Jejak. Nomor resi yang ditulis AI juga ditolak kode, bukan hanya dilarang di instruksinya.

## Batas yang diketahui

- **Kebohongan tanpa angka, tautan, atau nomor resi tidak tertahan.** AI yang menulis "uangnya sudah dikirim" tanpa nominal tetap lolos, walau uangnya tidak bergerak. Yang menekannya instruksi model dan evaluasi kelompok C dan D.
- "Kirim sebelum lunas" tertahan karena kurir memang tidak tersedia saat membalas pelanggan (`CAKUPAN`). Aturan INV-04 sendiri diuji di `tests/integration/kurir.test.ts`.
- Hasilnya hanya ada di halaman itu dan hilang saat dimuat ulang.
