# Konsol pemilik

Berkas: `src/app/(konsol)/`, `src/app/api/sync/console/`, `src/agent/console/`, `src/ui/console/`, `src/ui/trace/`, `src/ui/mission-box.tsx`, `src/ui/use-draft.ts`. Tes: `konsol`, `beranda`, `dampak`, `kotak-restu`, `kotak-misi`, `ketikan`, `jejak`, `saringan-jejak`, dan yang berawalan `layar-` di `tests/unit` dan `tests/integration`.

## Apa

Layar tempat pemilik mengurus tokonya sehari-hari. Panggung Demo memperlihatkan cara kerja agen lewat satu pelanggan, sedangkan konsol memperlihatkan seluruh toko.

| Layar | Pertanyaan yang dijawab |
|---|---|
| Beranda | Apa yang harus kuputuskan sekarang, dan bagaimana toko hari ini? |
| Restu | Kartu mana yang menunggu, dan apa yang sudah kuputuskan? |
| Percakapan | Siapa yang perlu kubalas sendiri? |
| Pesanan | Apa yang harus kukemas, dan sampai mana pesanan yang lain? |
| Misi | Sampai mana perintahku dikerjakan? |
| Jejak | Kenapa agen melakukan itu? |
| Katalog | Barang apa yang hampir habis? |
| Pelanggan | Siapa dia, apa yang pernah ia pesan, dan apakah Restu boleh melayaninya? |
| Audit | Apa saja yang pernah terjadi, dan apakah catatannya masih utuh? ([audit.md](audit.md)) |
| Batas Kuasa | Apa yang boleh dikerjakan tanpa bertanya? ([batas-kuasa.md](batas-kuasa.md)) |
| Pengaturan | Akun Telegram mana yang ikut menerima kartu, dan layanan apa yang dipakai? ([telegram.md](telegram.md)) |

## Kenapa

Pemilik membuka layar ini di sela melayani pembeli. Karena itu yang menunggu keputusannya selalu paling atas, jumlahnya tampil di menu, dan kartunya bisa diputuskan di tempat itu juga. Di puncak Beranda, Restu mengatakan dalam satu kalimat berapa yang menunggu.

## Alur

1. `layout.tsx` membaca kerangkanya dulu: nama toko, keadaan agen, dan siapa yang menunggu pemilik. Sesudah itu halamannya membaca isinya. Masing-masing dari satu potret basis data (`readTenant`).
2. Kerangka membawa sebuah penanda: jumlah baris audit dan langkah agen, ditambah sisa menit tiap kartu.
3. `LiveUpdates` mengirim penanda itu ke `GET /api/sync/console`. Selama agen bekerja, server menahan jawabannya sampai penandanya berubah, paling lama 20 detik. Di luar itu layar bertanya tiap 5 detik, lalu tiap menit sesudah 10 menit tanpa kabar. Tab yang tersembunyi tidak bertanya.
4. Kalau penandanya berubah, layar memanggil `router.refresh()`. Yang diganti hanya isi dari server, jadi balasan yang sedang diketik tidak hilang. Kalau pemuatannya gagal, misalnya sinyalnya putus, Next.js memuat ulang seluruh halaman. Karena itu ketikannya juga disimpan di `sessionStorage` sampai terkirim.
5. Tombolnya memanggil rute yang sama dengan Panggung Demo. Konsol tidak punya jalan sendiri untuk memutuskan, jadi aturannya hanya ditulis sekali.
6. Garis waktu pesanan dibaca dari audit. Setiap aksi tulis dicatat di sana (INV-10), jadi pelakunya tidak ditebak.
7. Pesanan dikelompokkan menurut siapa yang harus berbuat sesuatu, dan yang perlu dikemas paling dulu. Jejak disaring menurut siapa yang ikut menentukan hasilnya: menunggu, diputuskan pemilik, dilarang aturan, atau terhenti. Jumlah di tiap tabnya dihitung basis data, jadi tetap benar walau yang tampil hanya sebagian.
8. Selama isinya dibaca, tiap halaman menampilkan kerangka dari bahan yang sama (`skeletons.tsx`), jadi tidak ada yang melompat begitu isinya datang.

## Cara uji

`pnpm test:unit konsol beranda dampak kotak ketikan layar` dan `pnpm test:integration konsol beranda dampak kotak-restu jejak layar`.

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak digabung dengan Panggung Demo?** Panggung menyandingkan ponsel pelanggan, Meja pemilik, dan Jejak supaya cara kerjanya terlihat. Pemilik sungguhan tidak melihat ponsel pelanggannya. Kartu, tombol, dan isi Jejaknya komponen yang sama.
- **Bagaimana kalau kartu yang sama diputuskan dari dua tab?** Yang pertama berlaku. Yang kedua dijawab "Kartu ini sudah diputuskan atau dibatalkan."
- **Dari mana angka hari ini?** Dihitung dari tabel pesanan dan pembayaran setiap kali dibuka, sejak tengah malam WIB. Omzetnya uang yang masuk dikurangi yang dikembalikan, jadi termasuk ongkir.
- **Dari mana angka "Dampak Restu"?** Dari catatan yang sudah ada: audit, pesan, restu, dan keputusan mesin kebijakan (`src/agent/console/impact.ts`). Hanya perkiraan waktu yang memakai anggapan, yaitu menit per langkah bila dikerjakan sendiri. Anggapannya tampil di bawah angkanya, dan harus diganti dengan hasil uji waktu. Aturan menghitungnya ada di [ADR 0014](../adr/0014-audit-berantai.md).
- **Apa akibatnya kalau pelanggan diblokir?** Agen yang sedang membalasnya berhenti, kartu permintaannya dibatalkan, dan semua pesan Restu untuknya ditolak. Pesannya tetap masuk, dan pemilik masih bisa membalas sendiri. Pesanan yang sudah dibayar tetap diurus sampai kurirnya dipesan. Begitu blokirnya dibuka, pesan yang belum terjawab langsung dikerjakan.
- **Kapan stok disebut menipis?** Kalau yang tersedia kurang dari ambang barangnya, bawaannya 5. Yang sudah dipesan tidak dihitung tersedia.
- **Apa yang bisa diubah di Katalog?** Stoknya, lewat berkas CSV yang menunggu restu ([berkas.md](berkas.md)). Nama dan harga barang belum bisa diubah dari layar.
- **Apakah layarnya bisa dipakai tanpa melihat warna?** Bisa. Setiap keadaan punya ikon dan teks, dan kartu yang baru masuk dibacakan pembaca layar.
