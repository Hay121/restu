# Siklus agen

Berkas: `src/agent/runtime/`, `src/agent/prompts/`. Tes: `tests/integration/agen.test.ts`, `tests/unit/batas-langkah.test.ts`, `tests/unit/prompt.test.ts`.

## Apa

Satu pesan pelanggan memulai satu *run*: agen bekerja langkah demi langkah sampai pekerjaannya selesai, lalu berhenti. Semua run digerakkan satu fungsi, `advance()`.

## Kenapa

Fungsi di Vercel hidup paling lama 300 detik dan bisa mati kapan saja. Karena itu tidak ada keadaan yang disimpan di memori. Setiap langkah langsung ditulis ke `agent_steps`, jadi run bisa dilanjutkan proses mana pun dari langkah terakhir.

## Alur

`takeStep` membaca ulang keadaan dari basis data, lalu mengerjakan satu hal saja:

1. Agen dijeda, atau percakapannya diambil alih pemilik: run ditutup.
2. Ada panggilan *tool* yang belum punya hasil: kerjakan. *Tool* baca bersamaan, *tool* tulis satu per satu.
3. Ada pesan pelanggan yang baru masuk: jadikan giliran baru.
4. Model menjawab tanpa memanggil *tool*: run selesai. Kalau pelanggan belum dibalas, agen diingatkan, satu kali untuk tiap pertanyaan.
5. Selain itu: periksa batas pengaman, lalu panggil model satu kali.

**Siapa yang memulai.** Rute pesan menyimpan pesannya, membalas, lalu menunggu 4 detik. Hanya pesan yang masih paling baru yang memulai run, jadi pesan beruntun dijawab sekaligus. Kalau pekerjanya hilang atau kehabisan waktu, run dilanjutkan oleh `/api/sync` selama panggungnya dibuka, atau oleh pesan berikutnya. Penyapu berkala menyusul di M2.

**Satu run, satu pekerja.** Pekerja memegang kunci berisi token acak yang berlaku 90 detik. Setiap penulisan memperpanjang kunci itu dalam transaksi yang sama. Kalau tokennya sudah diganti pekerja lain, seluruh transaksi batal. Alasannya ada di [ADR 0003](../adr/0003-kunci-run.md).

**Kalau gagal.** Run ditutup sebagai `failed` dengan alasannya, dan pelanggan menerima satu pesan templat, kecuali ia diblokir. Kalau pemilik sudah menjeda agen atau mengambil alih percakapannya, run dicatat sebagai dihentikan dan templatnya tidak dikirim. Kalau langkah kerja terakhirnya mengirim tautan bayar dan yang gagal hanya ringkasan untuk pemilik, run dianggap selesai. Itu tidak berlaku bila di giliran yang sama agen masih meminta pencarian, karena jawabannya belum sampai ke pelanggan.

## Cara uji

`pnpm test:integration agen`. Modelnya diganti naskah, basis datanya sungguhan.

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau prosesnya mati di tengah jalan?** Tesnya membekukan pekerja di setiap giliran model, lalu melanjutkan dengan pekerja lain. Hasilnya tetap satu balasan, satu pesanan, dan stok yang benar.
- **Apa yang mencegah agen berputar-putar?** Tiga batas di `budget.ts`: 16 giliran model, langkah yang sama di tiga giliran berturut-turut, dan argumen satu *tool* yang salah di tiga giliran. Ketiganya dihitung ulang tiap pelanggan bertanya lagi, karena satu run bisa menjawab beberapa pertanyaan.
- **Kenapa tidak memakai siklus bawaan AI SDK?** Siklus itu hidup di memori dan menjalankan *tool* langsung. Kita perlu menyimpan tiap langkah dan bertanya ke mesin kebijakan sebelum bertindak.
- **Kenapa teks akhir model tidak dikirim ke pelanggan?** Teks itu laporan untuk pemilik. Kata-kata model hanya sampai ke pelanggan lewat `send_customer_message`, yang melewati kebijakan dan tercatat di Jejak. Satu-satunya pesan lain adalah templat saat run gagal, dan kalimatnya tetap.
