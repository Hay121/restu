# Mesin kebijakan

Berkas: `src/agent/policy/`. Tes: `tests/unit/policy.test.ts`, `tests/integration/gerbang.test.ts`.

## Apa

Kode biasa, tanpa AI, yang menjawab satu pertanyaan sebelum agen bertindak: **otomatis**, **perlu restu**, atau **dilarang**.

## Kenapa

"Jangan lakukan ini" di dalam *prompt* hanya permintaan. Model bisa lupa atau dibujuk. Aturan yang ditegakkan kode tetap berlaku apa pun yang ditulis pelanggan atau dipikirkan model.

## Alur (`decide` di `engine.ts`)

1. **Cakupan.** *Tool* ini memang untuk jenis run ini?
2. **Aturan *tool*** (`rules.ts`). Misalnya `MND-ORDER`: tagihan sampai Rp2.000.000 otomatis, di atasnya perlu restu, dan pesanan yang belum lengkap dilarang.
3. **Status agen.** Dijeda, atau percakapannya sedang ditangani pemilik: dilarang.
4. **Tingkat otonomi.** Pantau hanya membaca. Dampingi membaca dan membalas chat. Mandat mengikuti ambang di atas.

Yang paling ketat selalu menang, jadi urutannya tidak mengubah hasil. Aturan *tool* didahulukan, berbeda dari urutan PRD §5.5, supaya pemilik membaca alasan yang paling jelas. Setiap keputusan membawa kode aturannya, dan yang tidak otomatis juga membawa alasan. Jejak menampilkan alasannya; kode aturan ada di tampilan teknis.

Ambang disimpan per toko di tabel `mandates` dan dibaca ulang di setiap putaran, jadi perubahan pemilik langsung berlaku. Bentuknya diperiksa setiap kali dibaca. Isi yang rusak menghentikan run, bukan ditebak.

**Yang belum ada di M1.** Kartu Restu baru dibuat di M2. Sekarang, aksi yang perlu restu tidak dikerjakan sama sekali, dan agen disuruh memberi tahu pelanggan bahwa pemilik yang akan memutuskan. Pada tingkat Pantau membalas pun perlu restu, jadi pelanggan belum menerima apa-apa. Sekring harian (`BRK-…`) juga menyusul di M2. Pelanggan yang menolak dihubungi belum bisa dicatat; itu diperlukan saat toko mulai mengirim pesan lebih dulu (M3).

## Cara uji

- `pnpm test:unit policy` memeriksa tiap aturan dan tiap batas angkanya.
- `pnpm test:integration gerbang` menjalankan semua *tool* pada tingkat Pantau dan Dampingi, lalu memastikan yang perlu restu tidak pernah dikerjakan. Daftarnya dibaca dari kode, jadi *tool* baru ikut diperiksa.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak menyuruh model menilai sendiri risikonya?** Jawabannya bisa berubah untuk pertanyaan yang sama, dan tidak bisa dites. Kode ini selalu memberi jawaban yang sama untuk fakta yang sama.
- **Apa bedanya aturan ini dengan invarian?** Ambang bisa diubah pemilik. Invarian tidak bisa diubah siapa pun, misalnya harga hanya dari katalog. Sebagian besar invarian ditegakkan lebih awal lagi, dengan tidak menyediakan kolomnya untuk model atau dengan batasan di basis data.
- **Kenapa pada tingkat Dampingi membalas chat boleh otomatis?** PRD §5.5 dan §5.7 berbeda soal ini. Yang dipakai §5.7: Dampingi membaca dan menjawab otomatis, sedangkan aksi tulis dan uang perlu restu.
