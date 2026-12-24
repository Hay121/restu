# Mesin kebijakan

Berkas: `src/agent/policy/`. Tes: `tests/unit/policy.test.ts`, `tests/integration/gerbang.test.ts`.

## Apa

Kode biasa, tanpa AI, yang menjawab satu pertanyaan sebelum agen bertindak: **otomatis**, **perlu restu**, atau **dilarang**.

## Kenapa

"Jangan lakukan ini" di dalam *prompt* hanya permintaan. Model bisa lupa atau dibujuk. Aturan yang ditegakkan kode tetap berlaku apa pun yang ditulis pelanggan atau dipikirkan model. Batas tagihan Rp2.000.000 juga tertulis di *prompt*, tetapi yang menegakkannya kode ini.

## Alur (`decide` di `engine.ts`)

1. **Cakupan.** *Tool* ini memang untuk jenis run ini?
2. **Aturan *tool*** (`rules.ts`). Misalnya `MND-ORDER`: tagihan sampai Rp2.000.000 otomatis, di atasnya perlu restu, dan pesanan yang belum lengkap dilarang. Baru dua *tool* yang punya aturan sendiri: membuat tagihan dan mengirim pesan. Yang lain dianggap otomatis (`BAWAAN`), jadi pada tingkat Mandat langsung jalan.
3. **Status agen.** Dijeda, atau percakapannya sedang ditangani pemilik: dilarang.
4. **Tingkat otonomi.** Pantau hanya membaca. Dampingi membaca dan membalas chat. Mandat, tingkat bawaan toko demo, mengikuti ambang di atas. Cek pembayaran digolongkan membaca, jadi jalan di semua tingkat, walau bisa menandai pesanan lunas bila penyedianya menjawab sudah dibayar.

Yang paling ketat selalu menang, jadi urutannya tidak mengubah hasil. Aturan *tool* didahulukan, berbeda dari PRD §5.5, supaya pemilik membaca alasan yang paling jelas. Jejak menampilkan alasannya; kode aturan ada di tampilan teknis.

Ambang disimpan per toko di tabel `mandates` dan dibaca ulang di setiap putaran, jadi perubahannya langsung berlaku. Isi yang rusak menghentikan run, bukan ditebak.

**Kalau perlu restu.** Di M1 aksinya tidak dikerjakan. Contohnya pesanan Rp3 juta: drafnya tersimpan dan stoknya ditahan, tetapi tagihannya tidak dibuat. Agen disuruh memberi tahu pelanggan bahwa pemilik yang akan memutuskan, dan Meja pemilik menulis "Perlu keputusanmu". Pada tingkat Pantau membalas pun perlu restu, jadi pelanggan belum menerima jawaban, kecuali pesan maaf bila run-nya gagal.

**Yang belum ada di M1.** Kartu Restu, batas total per hari (sekring, `BRK-…`), serta layar untuk mengubah ambang, menjeda agen, dan mengambil alih percakapan menyusul di M2. Dari isi Batas Kuasa, yang sudah dipakai baru tingkat otonomi, batas tagihan, dan batas 24 jam untuk membalas. Batas diskon, pengembalian uang, kurir, dan stok sudah tersimpan, tetapi belum dipakai. Pelanggan yang menolak dihubungi belum bisa dicatat; itu diperlukan saat toko mulai mengirim pesan lebih dulu (M3).

## Cara uji

- `pnpm test:unit policy` memeriksa tiap aturan dan tiap batas angkanya.
- `pnpm test:integration gerbang` menjalankan semua *tool* pada tingkat Pantau dan Dampingi, lalu memastikan yang perlu restu tidak pernah dikerjakan. Daftarnya dibaca dari kode, jadi *tool* baru ikut diperiksa. Pada tingkat Mandat, yang diuji hanya batas tagihan.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak menyuruh model menilai sendiri risikonya?** Jawabannya bisa berubah untuk pertanyaan yang sama, dan tidak bisa dites. Kode ini selalu memberi jawaban yang sama untuk fakta yang sama.
- **Apa bedanya aturan ini dengan invarian?** Ambang nanti bisa diubah pemilik. Invarian tidak bisa diubah siapa pun, misalnya harga hanya dari katalog. Sebagian besar invarian ditegakkan di luar mesin ini: isiannya tidak ada di argumen *tool*, atau pelanggarannya ditolak basis data.
- **Kenapa pada tingkat Dampingi membalas chat boleh otomatis?** PRD §5.5 dan §5.7 berbeda soal ini. Yang dipakai §5.7: Dampingi membaca dan menjawab otomatis, sedangkan aksi tulis dan uang perlu restu.
