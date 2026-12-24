# Siklus agen

Berkas: `src/agent/runtime/`, `src/agent/prompts/`. Tes: `tests/integration/agen.test.ts`, `tests/unit/batas-langkah.test.ts`, `tests/unit/prompt.test.ts`.

## Apa

Pesan pelanggan memulai satu *run*: agen bekerja langkah demi langkah sampai pekerjaannya selesai, lalu berhenti. Pesan yang beruntun, atau menyusul selagi agen bekerja, dijawab run yang sama. Semua run digerakkan satu fungsi, `advance()`.

## Kenapa

Fungsi di Vercel hidup paling lama 300 detik dan bisa mati kapan saja. Karena itu tidak ada keadaan yang disimpan di memori. Setiap langkah langsung ditulis ke `agent_steps`, jadi run bisa dilanjutkan proses mana pun dari langkah terakhir.

## Alur

`takeStep` membaca ulang keadaan dari basis data, lalu mengerjakan satu hal saja:

1. Agen dijeda, atau percakapannya diambil alih pemilik: run ditutup. Tombol untuk keduanya menyusul di M2.
2. Ada panggilan *tool* yang belum punya hasil: kerjakan. *Tool* baca bersamaan, *tool* tulis satu per satu.
3. Ada pesan pelanggan yang baru masuk: jadikan giliran baru.
4. Model menjawab tanpa memanggil *tool*: run selesai. Kalau pelanggan belum dibalas, agen diingatkan, satu kali untuk tiap pertanyaan.
5. Selain itu: periksa batas pengaman, lalu minta satu giliran ke model. Kalau semua modelnya penuh, agen menunggu 30 detik lalu mencoba lagi, paling banyak dua kali ([lapisan-llm.md](lapisan-llm.md)).

**Siapa yang memulai.** Rute pesan menyimpan pesannya, menjawab peramban, lalu menunggu 4 detik. Hanya pesan yang masih paling baru yang memulai run, jadi pesan beruntun dijawab sekaligus. Kalau prosesnya mati atau kehabisan waktu, run dilanjutkan oleh `/api/sync` selama pelanggan itu dibuka di Panggung Demo, paling lambat kira-kira 110 detik kemudian. Kalau tidak dibuka, run menunggu pesan berikutnya dari pelanggan itu. Penyapu berkala menyusul di M2.

**Satu run, satu pekerja.** Pekerja, yaitu proses server yang mengerjakan run, memegang kunci berisi token acak yang berlaku 90 detik. Itu sengaja lebih lama dari giliran model terpanjang, 60 detik. Setiap penulisan memperpanjang kunci itu dalam transaksi yang sama. Kalau tokennya sudah diganti pekerja lain, seluruh transaksi batal. Alasannya ada di [ADR 0003](../adr/0003-kunci-run.md).

**Kalau gagal.** Sebabnya bisa semua model gagal, batas pengaman tercapai, atau ada gangguan. Run ditutup sebagai `failed` dan tidak dicoba lagi sendiri. Pelanggan menerima satu pesan maaf yang memintanya menulis lagi, kecuali ia diblokir atau sudah dilayani pemilik. Kalau tautan bayarnya sudah terkirim dan yang gagal hanya ringkasan untuk pemilik, run dianggap selesai.

## Cara uji

`pnpm test:integration agen`. Modelnya diganti naskah, basis datanya sungguhan.

## Pertanyaan yang mungkin diajukan juri

- **Bagaimana kalau prosesnya mati di tengah jalan?** Tesnya membekukan pekerja di setiap giliran model, lalu melanjutkan dengan pekerja lain. Hasilnya tetap satu balasan, satu pesanan, dan stok yang benar.
- **Apa yang mencegah agen berputar-putar?** Tiga batas di `budget.ts`: 16 giliran model, tiga giliran berturut-turut yang isinya sama, dan argumen satu *tool* yang salah di tiga giliran. Kalau tercapai, run ditutup sebagai gagal. Ketiganya dihitung ulang tiap pelanggan bertanya lagi.
- **Kenapa tidak memakai siklus bawaan AI SDK?** Siklus itu hidup di memori dan menjalankan *tool* langsung. Kita perlu menyimpan tiap langkah dan bertanya ke mesin kebijakan sebelum bertindak.
- **Kenapa teks akhir model tidak dikirim ke pelanggan?** Teks itu laporan untuk pemilik. Kata-kata model hanya sampai ke pelanggan lewat `send_customer_message`, yang melewati kebijakan dan tercatat di Jejak. Satu-satunya pesan lain adalah pesan maaf saat run gagal, dan kalimatnya tetap.
