# Batas Kuasa dan sekring

Berkas: `src/agent/policy/mandate.ts`, `src/agent/policy/breaker.ts`, `src/agent/mandate/`, `src/domain/store/`, `src/ui/mandate/`. Tes: `tests/unit/batas-kuasa.test.ts`, `tests/unit/sekring.test.ts`, `tests/integration/batas-kuasa.test.ts`, `tests/integration/rute-batas-kuasa.test.ts`, `tests/integration/sekring.test.ts`.

## Apa

Halaman tempat pemilik menentukan apa yang boleh dikerjakan agen tanpa bertanya. Bagiannya empat:

| Bagian | Contoh | Artinya |
|---|---|---|
| Tingkat, di layar disebut Mode | Pantau, Dampingi, Mandat | Jenis aksi apa saja yang boleh otomatis |
| Pilihan aksi | *Refund*: otomatis, perlu restu, dilarang | "Otomatis" tetap mengikuti tingkat dan ambangnya, jadi pilihan ini hanya bisa memperketat |
| Ambang | Diskon otomatis 10%, tertinggi 30% | Sampai mana satu aksi boleh jalan sendiri |
| Sekring | 30 pesan per jam ke satu pelanggan | Berapa banyak boleh dikerjakan sendiri sebelum agennya dihentikan |

## Kenapa

Yang langsung terlihat hanya tuas tingkatnya dan soal uang. Tujuh bagian lain ada di laci yang tertutup (`drawer.tsx`), masing-masing dengan ringkasan isinya. Laci sekring membuka sendiri bila sekringnya putus.

Toko yang baru mencoba ingin melihat semuanya dulu. Toko yang sudah percaya tidak mau ditanya terus. Karena itu batasnya milik pemilik, bukan angka di kode.

Selagi diatur, Restu mengulangi seluruh aturannya dalam kalimat biasa (`read-back.ts`): apa yang ia kerjakan sendiri, tanyakan dulu, dan tidak pernah lakukan. Wajah Dimas di bawah mistar diskon bisa digeser untuk mencoba satu permintaan. Keduanya memakai fungsi wilayah yang sama dengan mistarnya (`zones.ts`), jadi tidak bisa berbeda.

## Alur menyimpan (`save.ts`)

1. Layar mengirim seluruh isian beserta nomor versi yang sedang dilihat pemilik.
2. Isiannya diperiksa: setiap aksi wajib disebut, dan diskon otomatis tidak boleh melebihi yang tertinggi.
3. Barisnya dikunci. Kalau versinya sudah berubah dari layar lain, penyimpanannya ditolak, jadi tidak ada yang tertimpa.
4. Versi baru disimpan bersama riwayat dan catatan auditnya, misalnya "Diskon otomatis: 10% jadi 5%".

Bilah simpannya menyebut perubahan dengan kata yang sama persis dengan riwayatnya. Daftar katanya ditulis dua kali, di `src/agent/mandate/changes.ts` untuk server dan `src/ui/mandate/changes.ts` untuk peramban, karena yang di server membawa seluruh *tool*. Tes unitnya menjaga keduanya tetap sama.

Batas Kuasa dibaca ulang di setiap langkah, jadi perubahannya langsung berlaku, juga selagi agen bekerja. Jejak menyimpan nomor versi yang dipakai tiap keputusan.

## Sekring

Ambang menjaga satu aksi. Sekring menjaga jumlahnya, untuk keadaan yang tidak wajar: agen yang mengirim pesan terus-menerus, atau diskon kecil yang diberikan ratusan kali. Kalau batasnya terlewati, aksi itu ditolak dan **seluruh toko dijeda** dalam transaksi yang sama. Agen tidak menyala sendiri. Pemilik membaca sebabnya, lalu menyalakannya, dan hitungannya mulai dari nol. Di halaman ini sekring yang putus digambar putus, dikenali dari kalimat sebabnya (`fuseBehind`).

Diskon dan *refund* yang sudah direstui pemilik tidak dihitung, karena sudah ditimbang orang. Pengecualiannya pesan massal: semuanya perlu restu, jadi yang dihitung justru yang sudah direstui, paling banyak 100 pesan sehari.

## Cara uji

`pnpm test:unit batas-kuasa sekring` dan `pnpm test:integration batas-kuasa rute-batas-kuasa sekring`.

## Pertanyaan yang mungkin diajukan juri

- **Siapa yang bisa mengubah batasnya?** Hanya sesi pemilik: lewat `PUT /api/mandate`, atau dengan menyetujui usulan kenaikan batas di Kotak Restu ([kepercayaan.md](kepercayaan.md)). Tidak ada *tool* untuk keduanya (INV-09).
- **Apa yang tidak bisa diubah pemilik?** Invarian, misalnya harga dari katalog dan *refund* paling banyak sebesar pembayarannya. Halamannya menampilkan enam di antaranya di bagian "Selalu dilarang".
- **Kenapa mengirim pesan tidak bisa dilarang?** Agen yang bekerja tanpa bisa menjawab membuat pelanggan menunggu tanpa kabar. Untuk itu ada Jeda, dan untuk satu percakapan ada Ambil alih.
- **Kenapa "Perbarui stok" dan "Konfirmasi bayar manual" tidak ada di daftar pilihannya?** Keduanya selalu minta restu, di tingkat mana pun. Jadi tidak ada yang berjalan tanpa dibaca pemilik.
- **Apakah batas sekringnya selalu tepat?** Tidak. Dua percakapan yang dikerjakan bersamaan bisa melewatinya satu aksi. Yang tidak boleh meleset dijaga invarian.
- **Bisakah satu pelanggan yang cerewet menghentikan seluruh toko?** Bisa, kalau agen harus membalasnya lebih dari 30 kali dalam sejam. PRD §5.5 memilih berhenti daripada terus berjalan. Pilihan yang lebih lunak ada di [ADR 0006](../adr/0006-penyederhanaan-m2.md).
