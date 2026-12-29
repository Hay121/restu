# Panggung Demo dan Jejak

Berkas: `src/app/demo/`, `src/app/api/sim/messages/`, `src/app/api/sync/`, `src/agent/trace/`, `src/domain/demo/`, `src/ui/stage/`, `src/ui/trace/`. Tes: `tests/integration/panggung.test.ts`, `tests/integration/rute-pesan.test.ts`, `tests/unit/mask.test.ts`, `tests/unit/panel-jejak.test.ts`, dan di `tests/unit/`: `bingkai-panggung`, `kendali`, `ponsel`, `panduan`, `meja-pemilik`, `nota-panggung`, dan `mode-presentasi`.

## Apa

Satu layar dengan tiga panel: ponsel pelanggan, Meja pemilik, dan Jejak. Pengunjung menulis sebagai pelanggan, memutuskan sebagai pemilik, lalu melihat apa yang dikerjakan agen dan alasannya. Di ponsel, ketiganya menjadi tab, dan bilah kuning memanggil pemilik ke kartu yang menunggu dari tab mana pun.

## Kenapa

Juri perlu melihat bahwa agen benar-benar bekerja, bukan memutar rekaman. Karena itu Jejak dibaca dari langkah yang tersimpan di basis data, dan daftar stok serta pesanan di bawah panggung ikut berubah saat agen bekerja. Tanpa kunci AI, langkah dan jawabannya dari naskah, dan layarnya mengatakan begitu. Harga, stok, dan pesanannya tetap dihitung sungguhan.

## Alur

1. `POST /api/sim/messages` memeriksa asal permintaan (harus situs sendiri), sesi, dan jatah pesan. Pesannya lalu disimpan dan peramban langsung dijawab. Agen mulai bekerja sesudah jawaban terkirim (`after()` di Next.js).
2. Layar bertanya ke `GET /api/sync` sekali saat dibuka, lalu terus-menerus selama agen bekerja. Server menahan jawabannya sampai ada yang berubah, paling lama 20 detik. Selama hanya menunggu keputusan pemilik atau kabar dari Xendit dan Biteship, layar bertanya tiap 5 detik, dan berhenti sesudah 10 menit tanpa kabar bila tidak ada kartu. Layar yang tersembunyi tidak bertanya. Tokonya dibaca dari *cookie* bertanda tangan, bukan dari alamat permintaannya, jadi id pelanggan toko lain ditolak (404).
3. "Ada yang berubah" diketahui dari jumlah baris audit dan langkah agen. Keduanya hanya bisa bertambah.
4. `readStage` merakit semua isi layar dalam satu bentuk. Halaman pertama dan sinkronisasi memakai fungsi yang sama, jadi isinya tidak bisa berbeda. Semua kuerinya membaca satu potret basis data (`readTenant`), jadi isinya tidak saling bertentangan.
5. `readTrace` menggabungkan panggilan *tool*, keputusan kebijakan, dan hasilnya menjadi satu langkah. Nama jalan dan nomor telepon di Jejak disamarkan sebelum dikirim ke peramban, juga di tampilan teknis. Yang sudah tersimpan dicocokkan dengan data toko. Yang baru diketik dikenali dari bentuknya, misalnya "0812-…" atau "Jl. … No. 5", jadi "Komplek Permata 12" masih lolos. Chat di ponsel pelanggan tidak disamarkan.

**Meja pemilik** (`desk.tsx`) menaruh yang menunggu keputusan paling atas: Kartu Restu, lalu pelanggan yang menunggu balasan pemilik. Sesudah itu misi yang berjalan, kabar terakhir, pesanan pelanggan yang dibuka, dan kotak perintah untuk [misi](misi.md). Kartu yang baru dicap tetap di tempatnya, dan langkah Restu sesudahnya ditulis di sana. Kalau urusan percakapannya belum selesai, kabarnya diambil dari run yang gagal itu, walau sesudahnya ada pertanyaan lain yang dijawab. Permintaan yang dilarang aturan digambar di balik pagar, dengan aturannya sebagai palang. **Jeda** menghentikan agen di seluruh toko, **Ambil alih** hanya di percakapan yang dibuka. Kalau sekringnya putus, pita merah menulis sebabnya.

**Layar pertama** (`how-to-play.tsx`) menerangkan bahwa pengunjung memainkan dua peran, dan apa isi ketiga panelnya. Pesanan lama dan kotak perintah baru muncul sesudah ada yang terjadi di toko itu, atau sesudah langkah Panduan yang membutuhkannya dipilih. Jadi pada awalnya hanya ada satu hal yang perlu dikerjakan: mengirim pesan pertama.

**Alat demo** di bawah nota pesanan menggantikan dunia luar: **Pelanggan membayar** dan langkah kurirnya. Tombolnya hanya mengubah catatan di penyedia simulasi. Pesanannya baru berubah sesudah Restu bertanya balik ke sana, sama seperti dengan Xendit dan Biteship ([pengiriman.md](pengiriman.md)).

**Jejak** mengikuti langkah terbaru selama ujungnya masih terlihat, jadi yang sedang membaca bagian lain tidak ditarik. Alasan sebuah larangan juga dibaca model. Petunjuk untuk model disaring `forOwner`, dan istilah kode di tulisan AI diganti `inPlainWords`, misalnya "SKU" menjadi "kode barang". Aslinya ada di Tampilan teknis.

**Rincian harga di obrolan** digambar sebagai nota merah muda (`bill.ts`) hanya bila baris-barisnya berjumlah tepat sama dengan totalnya. AI menulis pesannya dengan kata-katanya sendiri, dan nota yang salah hitung lebih berbahaya daripada teks tanpa hiasan.

**Panduan tiga menit** (`guide.tsx`) berupa karcis dengan satu langkah berikutnya dan tombol **Coba** yang mengisi teksnya. Sesudah itu karcisnya menceritakan yang sedang terjadi, atau yang menghalangi (`obstacleOf`). Kesembilan langkahnya ada di dialognya. Tanda selesainya dihitung `listDoneSteps` dari catatan toko, misalnya diskon yang sudah diputuskan. Menekan tombolnya saja tidak memberi centang.

**Mode Presentasi** (`/demo?presentasi=1`, atau tombol di Panduan) menambah satu kalimat besar tentang langkah terakhir agen, untuk video demo. Kalimatnya dirakit `caption.ts` dari isi layar yang sama, dan aksi yang gagal atau masih menunggu tidak disebut selesai. Tanpa AI, naikkan `LLM_FAKE_TURN_MS` menjadi 1500 supaya tidak ada langkah yang terlewat ([ADR 0018](../adr/0018-panduan-dan-presentasi.md)).

## Cara uji

`pnpm test:integration panggung rute-pesan`. Lalu `pnpm build` dan `pnpm start`, dan jalankan `pnpm smoke` di terminal lain.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak memakai WebSocket?** [Vercel mendukungnya](https://vercel.com/docs/functions/websockets), tetapi sambungan yang menganggur pun memakan jatah memori. Cara ini hanya menahan sambungan selagi agen bekerja, dan tidak perlu pustaka tambahan.
- **Kenapa layar berhenti bertanya saat agen selesai?** Permintaan yang ditahan memakan jatah memori Vercel. Satu tab yang terus bertanya menghabiskan jatah gratis sebulan dalam 7,5 hari.
- **Bagaimana kalau server mati selagi agen bekerja?** `/api/sync` atau penyapu berkala melanjutkan run yang kunci 90 detiknya sudah habis. Kunci itu hanya bisa dipegang satu pekerja, jadi tidak ada balasan dobel ([siklus-agen.md](siklus-agen.md)).
- **Kenapa ada batas 20 pesan sehari per toko dan 40 per alamat IP?** Satu pesan memakan 5 sampai 8 permintaan AI, dan jatah gratisnya dipakai bersama semua pengunjung. Batas per IP mempersulit orang mengelak dengan membuat banyak toko, tetapi tidak mencegahnya. Karena itu ada jatah yang disisihkan khusus untuk juri ([ketahanan-demo.md](ketahanan-demo.md)). Batasnya konfigurasi, karena satu kampus bisa memakai satu alamat IP.
