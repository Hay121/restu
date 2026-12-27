# Mesin kebijakan

Berkas: `src/agent/policy/`. Tes: `tests/unit/policy.test.ts`, `tests/integration/gerbang.test.ts`.

## Apa

Kode biasa, tanpa AI, yang menjawab satu pertanyaan sebelum agen bertindak: **otomatis**, **perlu restu**, atau **dilarang**.

## Kenapa

"Jangan lakukan ini" di dalam *prompt* hanya permintaan. Model bisa lupa atau dibujuk. Aturan yang ditegakkan kode tetap berlaku apa pun yang ditulis pelanggan atau dipikirkan model. Batas diskon 10% juga tertulis di *prompt*, tetapi yang menegakkannya kode ini.

## Alur (`decide` di `engine.ts`)

1. **Cakupan.** *Tool* ini memang untuk jenis run ini? Kalau bukan, ditolak tanpa membaca data apa pun.
2. **Aturan *tool*** (`rules.ts`), termasuk invariannya. Misalnya diskon sampai 10% otomatis, sampai 30% perlu restu, dan di atas itu dilarang. Pesan yang memuat harga karangan atau tautan juga dilarang di sini (`PESAN-KELUAR`). *Tool* yang tidak punya aturan sendiri dianggap otomatis (`BAWAAN`).
3. **Status agen.** Dijeda, atau percakapannya sedang ditangani pemilik: dilarang.
4. **Pilihan pemilik untuk aksi itu** (`MND-AKSI`): perlu restu atau dilarang. Kalau pilihannya "otomatis", lanjut ke tingkatnya.
5. **Tingkat otonomi.** Pantau hanya membaca. Dampingi membaca dan membalas chat. Mandat, tingkat bawaan toko demo, mengikuti ambang di langkah 2.
6. **Sekring** (`breaker.ts`). Hanya diperiksa bila aksinya akan jalan otomatis.

Yang paling ketat selalu menang. Aturan *tool* didahulukan, berbeda dari PRD §5.5, supaya pemilik membaca alasan yang paling jelas: "Di atas batas diskon otomatis 10%" lebih berguna daripada "Di Mode Dampingi, aksi ini selalu perlu restu". Alasannya dibaca pemilik dan model, jadi kalimat pertamanya menyebut sebabnya, dan petunjuk untuk model menyusul sesudahnya.

Ambangnya diatur pemilik di halaman Batas Kuasa ([batas-kuasa.md](batas-kuasa.md)). Yang perlu restu menjadi Kartu Restu ([restu.md](restu.md)). Kalau sebabnya ambang yang terlewati, keputusannya juga menyebut ambang yang mana dan berapa nilainya, untuk dihitung Naik Kepercayaan ([kepercayaan.md](kepercayaan.md)). Isi Batas Kuasa yang rusak menghentikan run, bukan ditebak.

**Keputusan pemilik ikut mengikat.** Kalau pemilik menolak diskon 20% untuk sebuah pesanan, agen tidak bisa memintanya lagi selama isi pesanannya sama. Kalau ia menurunkannya menjadi 15%, agen tidak bisa memberi lebih dari itu tanpa bertanya, dan 15% itu tetap berlaku untuk barang yang sama walau tagihannya diganti. *Refund* yang pernah ditolak selalu ditanyakan lagi, berapa pun jumlahnya.

Diskon lama yang ikut ke tagihan pengganti ditimbang ulang. Kalau batasnya sudah diturunkan pemilik, tagihannya dibuat tanpa diskon itu dan agen diberi tahu sebabnya.

Pelanggan yang menolak dihubungi belum bisa dicatat.

## Cara uji

- `pnpm test:unit policy` memeriksa tiap aturan dan tiap batas angkanya.
- `pnpm test:integration gerbang` menjalankan semua *tool* pada tingkat Pantau dan Dampingi, lalu memastikan yang perlu restu tidak pernah dikerjakan. Daftarnya dibaca dari kode, jadi *tool* baru ikut diperiksa.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak menyuruh model menilai sendiri risikonya?** Jawabannya bisa berubah untuk pertanyaan yang sama, dan tidak bisa dites. Kode ini selalu memberi jawaban yang sama untuk fakta yang sama.
- **Apa bedanya aturan ini dengan invarian?** Ambang bisa diubah pemilik. Invarian tidak bisa diubah siapa pun, misalnya harga hanya dari katalog. Sebagian besar invarian ditegakkan di luar mesin ini: isiannya tidak ada di argumen *tool*, atau pelanggarannya ditolak basis data.
- **Kenapa nilai pesanan dihitung sebelum diskon?** Kalau sesudah diskon, agen bisa meloloskan tagihan besar dengan memberi diskon otomatis lebih dulu.
- **Kenapa pada tingkat Dampingi membalas chat boleh otomatis?** PRD §5.5 dan §5.7 berbeda soal ini. Yang dipakai §5.7: Dampingi membaca dan menjawab otomatis, sedangkan aksi tulis dan uang perlu restu.
- **Kenapa cek pembayaran jalan di semua tingkat, padahal bisa menandai pesanan lunas?** Ia digolongkan membaca. Yang menjawab lunas atau belum adalah penyedia pembayaran, bukan agen.
