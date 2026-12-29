# Lapisan LLM

Berkas: `src/agent/llm/`. Tes: `tests/unit/llm-*.test.ts`, `tests/integration/kuota.test.ts`.

## Apa

Satu antarmuka, `generate()`, untuk meminta satu giliran ke model AI. Di belakangnya ada rantai model Gemini, penjaga jatah harian, dan pengganti tanpa AI.

## Kenapa

- Nama model dan kuota Gemini berubah cepat, sedangkan kode dibekukan 4 Januari. Keduanya diatur dari *environment variable*.
- Tier gratis dibatasi jumlah permintaan per hari, bukan rupiah. Karena itu yang dihitung permintaan.

## Alur

1. `advance()` memanggil `generate()` dengan *prompt* sistem, riwayat, dan daftar *tool*.
2. `chain.ts` mencoba model satu per satu sesuai urutan. Setiap model dicoba satu kali, paling lama 12 detik. Dari 195 jawaban model utama yang tercatat sampai 28 Desember 2026, hanya satu yang lebih lama dari 9 detik, yaitu 80 detik. Jadi yang lewat 12 detik hampir pasti macet. Tingkat berpikirnya `minimal` ([ADR 0021](../adr/0021-waktu-tautan-bayar.md)). Seluruh rantai paling lama 60 detik.
3. Sebelum memanggil, `models.ts` mengambil satu slot dari jatah harian model itu. Kalau habis, model itu dilewati. Bila Kode Juri dipasang, toko biasa sudah berhenti di 75% jatah, dan sisanya hanya untuk toko juri ([ketahanan-demo.md](ketahanan-demo.md)). Pengambilannya satu perintah basis data, jadi dua agen tidak bisa sama-sama mendapat slot terakhir. Kalau Google lebih dulu menyebut jatah hariannya habis, hitungan model itu langsung ditutup sampai besok.
4. `ai-sdk.ts` menerjemahkan pesan kita ke bentuk AI SDK dan sebaliknya. Jawaban teks hanya diterima bila tidak kosong dan ditandai selesai oleh Gemini (`stop`). Yang terpotong atau ditahan penyaring Google dianggap gagal, lalu model berikutnya dicoba.
5. Kalau semua model gagal, langkah berikutnya bergantung pada sebabnya. Ada yang jawabannya rusak: langsung coba lagi. Ada yang penuh, terganggu, atau terlalu lama menjawab: coba lagi 30 detik sesudah model pertama dicoba. Paling banyak dua kali untuk tiap giliran. Kalau tetap gagal, jatahnya habis, atau kunci API-nya salah, run ditutup sebagai gagal dan pelanggan menerima pesan maaf. Kalau tautan bayar, nomor resi, atau kuitansinya sudah terkirim, run-nya selesai tanpa ringkasan.

**Tanpa AI.** Dengan `LLM_MODE=fake`, `demo-script.ts` memutar naskah untuk kedelapan skenario dan ketiga misi siap pakai (folder `stories/`). Harga, stok, kebijakan, dan restunya tetap berjalan sungguhan. Pesan lain dijawab jujur bahwa demonya tanpa AI. Layarnya menulis "Sedang tanpa AI".

## Cara uji

`pnpm test:unit llm` dan `pnpm test:integration kuota`. Jawaban modelnya buatan, jadi tidak memakan jatah. Dicoba dengan Gemini asli di laptop pada 25 Desember 2026, dengan `gemini-3.5-flash-lite`. Di situs produksi, malam yang sama, model utamanya habis dan `gemini-helium` menyelesaikan satu pembayaran sampai kuitansinya, dalam 69 detik. Cara mengulanginya ada di [PEMASANGAN.md](../PEMASANGAN.md) bagian 4.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa jawaban model yang asli ikut disimpan?** Gemini menyertakan tanda tangan pikiran yang harus dikirim balik apa adanya di giliran berikutnya. Kolomnya `provider_raw`. Kalau giliran berikutnya dijawab model lain, yang dikirim bentuk netralnya, tanpa tanda tangan itu.
- **Kenapa ada kalimat "Ada kabar baru, kubaca dulu" di kode?** Gemini mewajibkan giliran pengguna dan model bergantian. Hasil *tool* dihitung sebagai giliran pengguna, jadi pesan susulan pelanggan membuat dua giliran pengguna berurutan. Kalimat itu diselipkan di antaranya, hanya di permintaan ke Gemini. [gemini-cli milik Google](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/core/geminiChat.ts) juga begitu.
- **Kenapa suhunya tidak diatur?** [Dokumentasi Google](https://aistudio.google.com/docs/whats-new-gemini-3.6) menyatakan `temperature` usang untuk model Gemini terbaru dan menyuruh menghapusnya.
- **Kapan jatah harian model kembali penuh?** Tengah malam waktu Pasifik, yaitu 15.00 WIB pada musim dingin. Hitungan kita memakai hari yang sama.
- **Kenapa hitungan kita bisa berbeda dari Google?** Laptop dan situs memakai satu jatah Google, tetapi tiap basis data menghitung sendiri. Pada 25 Desember 2026 situs baru menghitung 91 saat Google menolak, karena evaluasi di laptop sudah memakai 412. Jumlahnya 503 dari jatah 500. Basis data uji di laptop yang memakai Gemini asli juga menghitung sendiri, jadi ikut dijumlahkan.
- **Kapan slot dikembalikan?** Bila Google belum melayani permintaannya: kena batas per menit, atau jaringannya putus. Selain itu slotnya tetap terpakai, misalnya bila Google terganggu, jawabannya terpotong, atau lewat 12 detik.
- **Bagaimana membedakan batas per menit dari batas per hari?** Keduanya dijawab dengan galat 429. Tanda pembedanya kami ambil dari [kode gemini-cli milik Google](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/utils/googleQuotaErrors.ts). Tanda batas harian, `GenerateRequestsPerDayPerProjectPerModel-FreeTier`, sudah terlihat di galat asli pada 25 Desember 2026. Tanda yang tidak dikenali dianggap batas per menit, jadi kerugiannya hanya menunggu satu menit.
- **Kenapa jawaban yang terpotong tidak dipakai saja?** Teks tanpa panggilan *tool* berarti "pekerjaan selesai". Kalau yang terpotong diterima, run bisa ditutup sebelum pesanannya dibuat.
