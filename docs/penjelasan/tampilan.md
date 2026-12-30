# Tampilan

Berkas: `src/app/globals.css`, `src/ui/paper/`, `src/ui/stamp/`, `src/ui/art/`, dan komponen di `src/ui/` langsung. Tes: `kartu-restu`, `avatar`, `gambar-barang`, `tidak-terpatah`, `tulisan-ai`, dan yang berawalan `layar-`. Alasan rupanya: [ADR 0020](../adr/0020-rupa-antarmuka.md).

## Apa

Seluruh layar digambar sebagai meja kerja pemilik toko. Bendanya sama di semua halaman, dan tiap benda hanya punya satu arti.

| Benda | Komponen | Artinya |
|---|---|---|
| Nota putih | `Ledger`, `TearStrip`, kelas `bg-kertas` | Milik pemilik |
| Salinan merah muda | kelas `bg-salinan` | Milik pelanggan |
| Kertas sambung kuning | `Printout`, kelas `kertas-sambung` | Arsip |
| Cap | `Stamping`, `StampMark` | Keputusan pemilik. Di kuitansi dan halaman bayar bertulisan LUNAS |
| Mistar | `Ruler` | Batas, dengan warna kendalinya |
| Coretan | kelas `coretan` di `chores.tsx` | Pekerjaan yang diambil alih Restu |
| Laci | `Drawer` | Aturan yang jarang diubah, tertutup sampai diperlukan |
| Pagar | `Barrier`, `Rail` | Yang ditahan aturan |
| Tombol tebal | kelas `tombol` | Yang bisa ditekan |
| Sosok Restu | `Restu`, `Bubble` | Restu yang berbicara |

## Kenapa

Pemilik membuka layar ini sambil melayani pembeli. Bentuk dan warna kertasnya memberi tahu milik siapa dan harus diapakan, sebelum tulisannya dibaca. Nota rangkap, cap, dan kertas sambung juga sudah dikenal di toko mana pun.

## Alur

1. Semua warna, ukuran huruf, bayangan, dan gerak ada di `@theme` di `globals.css`. Warna bawaan Tailwind dimatikan, jadi warna di luar daftar itu tidak bisa dipakai.
2. Arti sebuah kendali (Otomatis, Perlu restu, Direstui, Ditolak, Manual) hanya ditulis di `control.tsx`: warna, ikon, dan labelnya selalu datang bertiga.
3. `Ruler` adalah `<input type="range">` biasa yang diberi rupa, jadi papan ketik dan pembaca layar langsung bekerja. Total di atasnya dihitung `discountImpact` di `src/lib/money.ts`. Angka itu hanya pratinjau: begitu disetujui, server menghitung ulang dari katalog.
4. Cap terdiri atas alatnya (`StampTool`) dan bekasnya (`StampMark`). Alatnya sosok Restu sendiri: ia melompat dari tempatnya berdiri, dan jaraknya diukur `jumpFrom`. Alasnya menyentuh kertas di 420 ms, dan keyframes `cap`, `hentak`, dan `percik` ditunda selama itu juga, jadi bekasnya muncul tepat saat itu. Serat tintanya dari satu filter SVG di `InkFilter`.
5. Wajah dan barang digambar di `src/ui/art` menurut namanya. Pelanggan atau barang di luar data demo mendapat inisial atau gambar umum.
6. Teks yang ditulis AI ditata `Prose` menjadi paragraf dan daftar. Angka dan satuannya (`200 g`, `25 Des 2026`) serta kode pesanan dijaga `Unbroken` supaya tidak terpisah di ujung baris.

## Warna teks di atas tiap alas

| Alas | Teks yang boleh |
|---|---|
| Meja (`bg-meja`) | Hanya `text-tinta` |
| Kertas putih dan `bg-air` | Semua |
| Salinan merah muda | Hanya `text-tinta` |
| Kertas kuning | Semua. Di baris yang lebih tua (`bg-arsip-tua`), hijau dan merah tidak dipakai untuk teks |
| Tinta | `text-kertas` dan `text-tinta-pudar` |

Selain pasangan itu, kontrasnya di bawah 4,5:1.

## Cara uji

`pnpm test:unit`, lalu `pnpm dev` dan buka layarnya di lebar 360, 768, 1024, dan 1280 px. Cara memeriksa aksesibilitasnya ada di [aksesibilitas.md](aksesibilitas.md).

## Pertanyaan yang mungkin diajukan juri

- **Kenapa tidak memakai pustaka komponen?** Yang dibutuhkan sedikit dan bentuknya khas. Isian, dialog, dan penggesernya tetap elemen HTML asli, jadi perilakunya sudah benar tanpa pustaka.
- **Apakah wajahnya orang sungguhan?** Bukan. Semuanya gambar SVG buatan sendiri untuk pelanggan contoh.
- **Kenapa kadang tertulis "kamu", kadang "pemilik"?** Di layar pemiliknya, pemilik disapa "kamu". Mode Presentasi ditonton orang lain, jadi menyebut "Pemilik". Audit dan sebab berhenti ditulis tanpa menyebut keduanya.
- **Bagaimana kalau geraknya dimatikan?** Semua gerak memakai syarat `prefers-reduced-motion`. Tanpa gerak, capnya langsung tampak.
- **Kenapa cap tidak muncul di Audit atau Uji Batas?** Cap berarti pemilik sudah memutuskan. Kalau dipakai sebagai hiasan, artinya hilang.
