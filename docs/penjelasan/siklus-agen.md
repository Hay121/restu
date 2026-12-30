# Siklus agen

Berkas: `src/agent/runtime/`, `src/agent/prompts/`. Tes: `tests/integration/agen.test.ts`, `tests/integration/jeda.test.ts`, `tests/integration/serah-terima.test.ts`, `tests/integration/coba-lagi.test.ts`, `tests/integration/penyapu.test.ts`, `tests/unit/batas-langkah.test.ts`.

## Apa

Satu *run* adalah satu kali agen bekerja, langkah demi langkah, sampai pekerjaannya selesai. Semuanya digerakkan satu fungsi, `advance()`. Yang memulainya tiga:

| Pemicu | Cakupannya | Contoh |
|---|---|---|
| Pesan pelanggan | Satu percakapan. Pesan yang beruntun dijawab run yang sama | "Mau pesan Halimun 2" |
| Kejadian | Satu pesanan | Pembayaran masuk, kurir batal ([pengiriman.md](pengiriman.md)), waktu tindak lanjut tiba ([tindak-lanjut.md](tindak-lanjut.md)) |
| Perintah pemilik | Seluruh toko | Menagih yang belum dibayar ([misi.md](misi.md)) |

## Kenapa

Fungsi di Vercel hidup paling lama 300 detik dan bisa mati kapan saja. Karena itu tidak ada keadaan yang disimpan di memori. Setiap langkah langsung ditulis ke `agent_steps`, jadi run bisa dilanjutkan proses mana pun dari langkah terakhir.

## Alur

`takeStep` membaca ulang keadaan dari basis data, lalu mengerjakan satu hal saja:

1. Agen dijeda, percakapannya diambil alih, atau pelanggannya diblokir pemilik: run ditutup.
2. Ada panggilan *tool* yang belum punya hasil: kerjakan. *Tool* baca bersamaan, *tool* tulis satu per satu. Kalau perlu restu, run tidur sampai pemilik memutuskan ([restu.md](restu.md)).
3. Ada pesan pelanggan yang baru masuk: jadikan giliran baru.
4. Model menjawab tanpa memanggil *tool*: run selesai. Kalau pelanggan belum dibalas, agen diingatkan satu kali.
5. Selain itu: periksa batas pengaman, lalu minta satu giliran ke model ([lapisan-llm.md](lapisan-llm.md)).

**Siapa yang memulai.** Rute pesan menyimpan pesannya, menjawab peramban, lalu menunggu 4 detik. Hanya pesan yang masih paling baru yang memulai run. Kejadian antre di percakapan pelanggannya, supaya tidak bertabrakan dengan run yang sedang membalas. Run yang ditinggal proses mati dilanjutkan `/api/sync` selama ada layar yang terbuka, dan oleh penyapu berkala (`tick.ts`) tiap menit bila tidak ada.

**Satu run, satu pekerja.** Pekerja, yaitu proses server yang mengerjakan run, memegang kunci berisi token acak yang berlaku 90 detik. Setiap penulisan memperpanjangnya dalam transaksi yang sama. Kalau tokennya sudah diganti pekerja lain, seluruh transaksi batal ([ADR 0003](../adr/0003-kunci-run.md)).

**Dihentikan pemilik.** Jeda berlaku untuk seluruh toko, Ambil alih untuk satu percakapan, dan Blokir untuk satu pelanggan. Blokir tidak menghentikan urusan pesanan yang sudah dibayar. Agen berhenti di batas langkah berikutnya; langkah yang sedang dikirim ke penyedia tetap diselesaikan. Pesan yang belum terjawab kembali ke antrean, lalu dikerjakan dari awal saat agen dinyalakan lagi, paling banyak tiga kali.

**Kapan sebuah pertanyaan dianggap terjawab** (`questions.ts`). Kalau sesudah membalas agen tidak mencari apa-apa lagi. "Kucek dulu ya" yang disusul pencarian belum menjawab apa pun, jadi pertanyaannya kembali ke antrean bila agen dihentikan sebelum selesai. Balasan pemilik menjawab semua yang sudah tampil di layarnya.

**Kalau gagal.** Run ditutup sebagai `failed` dan tidak dicoba lagi sendiri. Pelanggan menerima satu pesan maaf, kecuali ia diblokir, dilayani pemilik, atau pemilik ingin membaca setiap pesan lebih dulu. Pemilik bisa menekan **Coba lagi**. Kalau pelanggan menulis lagi, pesan lamanya ikut dijawab.

## Cara uji

`pnpm test:integration agen jeda coba-lagi penyapu`. Modelnya diganti naskah, basis datanya sungguhan.

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau prosesnya mati di tengah jalan?** Tesnya membekukan pekerja di setiap giliran model, lalu melanjutkan dengan pekerja lain. Hasilnya tetap satu balasan, satu pesanan, dan stok yang benar.
- **Apa yang mencegah agen berputar-putar?** Tiga batas di `budget.ts`: 16 giliran model (30 untuk misi), tiga giliran berturut-turut yang isinya sama, dan argumen satu *tool* yang salah di tiga giliran. Di atas itu ada sekring harian ([batas-kuasa.md](batas-kuasa.md)).
- **Kenapa tidak memakai siklus bawaan AI SDK?** Siklus itu hidup di memori dan menjalankan *tool* langsung. Kita perlu menyimpan tiap langkah dan bertanya ke mesin kebijakan sebelum bertindak.
- **Kenapa teks akhir model tidak dikirim ke pelanggan?** Teks itu laporan untuk pemilik. Kata-kata model hanya sampai ke pelanggan lewat `send_customer_message`, yang melewati kebijakan dan tercatat di Jejak. Pesan lain dari sistem kalimatnya tetap.
- **Siapa yang menandai langkah terakhir rencana sebagai selesai?** Biasanya kode, di `plan.ts`. Agen harus memakai satu giliran lagi hanya untuk menandainya, dan Gemini hampir selalu melewatkannya: 12 dari 14 pekerjaan pertama di situs produksi tertulis "sedang dikerjakan" padahal sudah selesai. Kode menutupnya hanya bila tidak ada langkah lain yang terbuka dan semua *tool* sejak rencana terakhir berhasil. Aksi yang ditunda lalu dipanggil lagi dan balasan yang ditahan lalu dibetulkan dihitung berhasil. Kalau ada yang gagal, langkahnya dibiarkan terbuka. Model cadangan malah sering tidak mencentang satu langkah pun. Sesudah pekerjaannya berakhir, layar hanya menulis langkah-langkahnya (`isUntold` di `src/ui/trace/plan.tsx`), bukan "0 dari 5 selesai".
