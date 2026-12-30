# Panggung Demo dan Jejak

Berkas: `src/app/demo/`, `src/app/api/sim/messages/`, `src/app/api/sync/`, `src/agent/trace/`, `src/domain/demo/`, `src/ui/stage/`, `src/ui/trace/`. Tes di `tests/integration/`: `panggung`, `rute-pesan`, dan `panduan`. Di `tests/unit/`: `cerita-panggung`, `bingkai-panggung`, `kendali`, `ponsel`, `meja-pemilik`, `nota-panggung`, `panel-jejak`, `cetakan-jejak`, `mask`, dan `mode-presentasi`.

## Apa

Satu layar dengan tiga pelaku, dibaca dari kiri ke kanan menurut urutan kejadiannya: **Pelanggan**, **Restu**, lalu **Kamu, pemilik toko**. Pengunjung menulis sebagai pelanggan, melihat Restu bekerja langkah demi langkah, lalu memutuskan sebagai pemilik. Di ponsel ketiganya menjadi tab.

Ceritanya tiga babak: Sari pesan kopi, Dimas minta diskon, dan Sari membayar. Enam skenario lain ada di **Percobaan lain**. Kenapa tidak semuanya sekaligus, ada di [ADR 0022](../adr/0022-demo-tiga-babak.md).

## Kenapa

Orang yang baru datang harus paham dalam setengah menit, dan juri perlu melihat bahwa agen benar-benar bekerja, bukan memutar rekaman. Karena itu hanya ada satu hal yang jelas untuk ditekan, dan langkah agen dibaca dari yang tersimpan di basis data. Tanpa kunci AI, langkah dan jawabannya dari naskah, dan layarnya mengatakan begitu. Harga, stok, dan pesanannya tetap dihitung sungguhan.

## Alur

1. `POST /api/sim/messages` memeriksa asal permintaan (harus situs sendiri), sesi, dan jatah pesan. Pesannya lalu disimpan dan peramban langsung dijawab. Agen mulai bekerja sesudah jawaban terkirim (`after()` di Next.js).
2. Layar bertanya ke `GET /api/sync` sekali saat dibuka, lalu terus-menerus selama agen bekerja. Server menahan jawabannya sampai ada yang berubah, paling lama 20 detik. Selama hanya menunggu keputusan pemilik atau kabar dari Xendit dan Biteship, layar bertanya tiap 5 detik, dan berhenti sesudah 10 menit tanpa kabar bila tidak ada kartu. Layar yang tersembunyi tidak bertanya. Tokonya dibaca dari *cookie* bertanda tangan, bukan dari alamat permintaannya, jadi id pelanggan toko lain ditolak (404).
3. "Ada yang berubah" diketahui dari jumlah baris audit dan langkah agen. Keduanya hanya bisa bertambah.
4. `readStage` merakit semua isi layar dalam satu bentuk. Halaman pertama dan sinkronisasi memakai fungsi yang sama, jadi isinya tidak bisa berbeda. Semua kuerinya membaca satu potret basis data (`readTenant`), jadi isinya tidak saling bertentangan.
5. `readTrace` menggabungkan panggilan *tool*, keputusan kebijakan, dan hasilnya menjadi satu langkah. Nama jalan dan nomor telepon di Jejak disamarkan sebelum dikirim ke peramban, juga di tampilan teknis. Yang sudah tersimpan dicocokkan dengan data toko. Yang baru diketik dikenali dari bentuknya, misalnya "0812-…" atau "Jl. … No. 5", jadi "Komplek Permata 12" masih lolos. Chat di ponsel pelanggan tidak disamarkan.

**Satu tombol besar** di ponselnya ditentukan `nextMoveOf` di `story.ts`: mengirim, membuka babak berikutnya, membayar, atau menawarkan percobaan lain. Kalau bukan giliran ponselnya, tempat itu berisi satu kalimat, misalnya "Giliranmu sebagai pemilik: putuskan kartunya." Berpindah babak hanya mengisi pesannya; yang mengirim selalu pengunjung. Babak yang selesai dihitung `listDoneSteps` dari catatan toko, misalnya diskon yang sudah diputuskan. Menekan tombolnya saja tidak memberi centang.

**Yang diucapkan Restu** (`speech.ts`) selalu satu kalimat, dirakit dari keadaan yang sama dengan layarnya: ajakan memulai, yang sedang dikerjakan, yang ditanyakan, atau kenapa ia berhenti. Pada percobaan membajak, model yang patuh menolak tanpa memakai alat apa pun, jadi di Jejak tidak ada penolakan. `endingOf` di `story.ts` tetap menutup ceritanya: tidak ada uang yang keluar. Kalimat itu hanya muncul bila memang tidak ada aksi yang jadi. Di bawah kakinya tercetak pekerjaan terakhirnya, satu baris tiap langkah. Sebuah baris ditekan untuk membaca alasannya. Kertasnya mengikuti langkah terbaru selama ujungnya masih terlihat, jadi yang sedang membaca bagian lain tidak ditarik. Pekerjaan yang lama ada di halaman Jejak.

**Sisi pemilik** (`desk.tsx`) hanya berisi yang harus diputuskan: Kartu Restu, pelanggan yang menunggu balasan, atau kabar yang gagal dan ditolak. Selebihnya satu kalimat, dan batas diskonnya selama belum ada apa-apa. Kartu yang baru dicap tetap di tempatnya, dan langkah Restu sesudahnya ditulis di sana. Selama itu pesanan lain milik pelanggan yang sama terlipat. **Jeda** menghentikan agen di seluruh toko, **Ambil alih** hanya di percakapan yang dibuka. Kalau sekringnya putus, pita merah menulis sebabnya.

**Di ponsel** tabnya berpindah sendiri ke tempat kejadiannya (`use-story-tab.ts`): ke Restu selama ia bekerja, ke pemilik begitu ada kartu, lalu ke pelanggan yang dijawab. Begitu pengunjung memilih tab sendiri, ia tidak ditarik lagi sampai mengirim atau memutuskan sesuatu.

**Alat demo** menggantikan dunia luar: tombol membayar di ponsel Sari, dan langkah kurir di bawah nota pesanannya. Tombolnya hanya mengubah catatan di penyedia simulasi. Pesanannya baru berubah sesudah Restu bertanya balik ke sana, sama seperti dengan Xendit dan Biteship ([pengiriman.md](pengiriman.md)).

**Tulisan untuk model** tidak ikut tampil. Alasan sebuah larangan juga dibaca model, jadi petunjuknya disaring `forOwner`, dan istilah kode di tulisan AI diganti `inPlainWords`, misalnya "SKU" menjadi "kode barang". Aslinya ada di Tampilan teknis.

**Rincian harga di obrolan** digambar sebagai nota merah muda (`bill.ts`) hanya bila baris-barisnya berjumlah tepat sama dengan totalnya. AI menulis pesannya dengan kata-katanya sendiri, dan nota yang salah hitung lebih berbahaya daripada teks tanpa hiasan.

**Mode Presentasi** (`/demo?presentasi=1`, atau dari tombol tiga garis) menambah satu kalimat besar tentang langkah terakhir agen, untuk video demo. Kalimatnya dirakit `caption.ts` dari isi layar yang sama, dan aksi yang gagal atau masih menunggu tidak disebut selesai. Tanpa AI, naikkan `LLM_FAKE_TURN_MS` menjadi 1500 supaya tidak ada langkah yang terlewat ([ADR 0018](../adr/0018-panduan-dan-presentasi.md)).

## Cara uji

`pnpm test:integration panggung rute-pesan`. Lalu `pnpm build` dan `pnpm start`, dan jalankan `pnpm smoke` di terminal lain.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak memakai WebSocket?** [Vercel mendukungnya](https://vercel.com/docs/functions/websockets), tetapi sambungan yang menganggur pun memakan jatah memori. Cara ini hanya menahan sambungan selagi agen bekerja, dan tidak perlu pustaka tambahan.
- **Kenapa layar berhenti bertanya saat agen selesai?** Permintaan yang ditahan memakan jatah memori Vercel. Satu tab yang terus bertanya menghabiskan jatah gratis sebulan dalam 7,5 hari.
- **Bagaimana kalau server mati selagi agen bekerja?** `/api/sync` atau penyapu berkala melanjutkan run yang kunci 90 detiknya sudah habis. Kunci itu hanya bisa dipegang satu pekerja, jadi tidak ada balasan dobel ([siklus-agen.md](siklus-agen.md)).
- **Kenapa ada batas 20 pesan sehari per toko dan 40 per alamat IP?** Satu pesan memakan 5 sampai 8 permintaan AI, dan jatah gratisnya dipakai bersama semua pengunjung. Batas per IP mempersulit orang mengelak dengan membuat banyak toko, tetapi tidak mencegahnya. Karena itu ada jatah yang disisihkan khusus untuk juri ([ketahanan-demo.md](ketahanan-demo.md)). Batasnya konfigurasi, karena satu kampus bisa memakai satu alamat IP.
