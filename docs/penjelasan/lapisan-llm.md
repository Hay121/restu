# Lapisan LLM

Berkas: `src/agent/llm/`. Tes: `tests/unit/llm-*.test.ts`, `tests/integration/kuota.test.ts`.

## Apa

Satu antarmuka, `generate()`, untuk meminta satu giliran ke model AI. Di belakangnya ada rantai model Gemini, penjaga jatah harian, dan pengganti tanpa AI untuk tes.

## Kenapa

- Nama model, harga, dan kuota Gemini berubah cepat, sedangkan kode dibekukan 4 Januari. Semuanya diatur dari *environment variable*.
- Tier gratis dibatasi jumlah permintaan per hari, bukan rupiah. Karena itu yang dihitung permintaan.

## Alur

1. `advance()` memanggil `generate()` dengan *prompt* sistem, riwayat, dan daftar *tool*.
2. `chain.ts` mencoba model satu per satu sesuai urutan. Setiap model dicoba satu kali, paling lama 20 detik, dan seluruh rantai paling lama 60 detik.
3. Sebelum memanggil, `models.ts` mengambil satu slot dari jatah harian model itu. Kalau habis, model itu dilewati tanpa dipanggil.
4. `ai-sdk.ts` menerjemahkan pesan kita ke bentuk AI SDK dan sebaliknya. Di luar folder ini tidak ada yang mengenal bentuk itu. Jawaban yang kosong, terpotong, atau ditahan penyaring Google dianggap gagal, lalu model berikutnya dicoba.
5. Kalau semua model gagal, sebab yang paling bisa diharapkan pulih menentukan langkah berikutnya. Ada yang jawabannya rusak: langsung coba lagi. Ada yang hanya sedang penuh: tunggu 30 detik, lalu coba lagi. Percobaan ulang ini paling banyak dua kali. Kalau jatahnya habis atau kuncinya salah, agen langsung berhenti.

**Tanpa AI.** Dengan `LLM_MODE=fake`, `demo-script.ts` memutar naskah untuk skenario 1. Harga, stok, dan pesanannya tetap dihitung sungguhan, dan layarnya memberi tahu bahwa ini tanpa AI.

## Cara uji

`pnpm test:unit llm` dan `pnpm test:integration kuota`. Jaringannya diganti jawaban buatan, jadi tidak memakan jatah.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa jawaban model yang asli ikut disimpan?** Gemini menyertakan tanda tangan pikiran yang harus dikirim balik apa adanya di giliran berikutnya. Kolomnya `provider_raw`. Kalau giliran berikutnya dijawab model lain, yang dikirim bentuk netralnya, dan AI SDK mengisi penanda resmi dari Google sebagai pengganti tanda tangan itu.
- **Kenapa ada kalimat "Ada kabar baru, kubaca dulu" di kode?** Gemini mewajibkan giliran pengguna dan model bergantian, dan hasil *tool* dihitung sebagai giliran pengguna. Kalau pelanggan menulis lagi selagi agen bekerja, dua giliran pengguna akan berurutan. Kalimat itu diselipkan sebagai giliran model di antaranya, hanya di permintaan ke Gemini. [gemini-cli milik Google](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/core/geminiChat.ts) juga begitu.
- **Kenapa suhunya tidak diatur?** [Dokumentasi Google](https://aistudio.google.com/docs/whats-new-gemini-3.6) menyatakan `temperature` usang untuk model Gemini terbaru dan menyuruh menghapusnya.
- **Kapan jatah harian kembali penuh?** Tengah malam waktu Pasifik, yaitu 15.00 WIB pada musim dingin. Hitungan kita memakai hari yang sama.
- **Kapan slot dikembalikan?** Bila Google belum melayani permintaannya: kena batas per menit, atau jaringannya putus. Tanpa dikembalikan, beberapa pengunjung bersamaan bisa menghabiskan hitungan jatah seharian.
- **Bagaimana membedakan batas per menit dari batas per hari?** Keduanya dijawab dengan galat 429. Tanda pembedanya kami ambil dari [kode gemini-cli milik Google](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/utils/googleQuotaErrors.ts) dan belum pernah dicocokkan dengan galat yang asli. Kalau tandanya tidak dikenali, agen menganggapnya batas per menit, jadi kerugiannya hanya menunggu satu menit.
- **Kenapa jawaban yang terpotong tidak dipakai saja?** Teks tanpa panggilan *tool* berarti "pekerjaan selesai". Kalau yang terpotong diterima, run bisa ditutup sebelum pesanannya dibuat.
