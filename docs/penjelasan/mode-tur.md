# Mode Tur

Berkas: `src/app/tur/`, `src/ui/tour/`, `src/lib/recording.ts`, `scripts/capture-tour.ts`, `tourReason` di `src/agent/llm/status.ts`. Tes: `mode-tur` dan `halaman-depan` di `tests/unit/`; `demo-start`, `kode-juri`, dan `health` di `tests/integration/`.

## Apa

Halaman `/tur` memutar ulang tiga babak Panggung Demo dan satu misi, di layar yang sama dengan Panggung dan dengan jeda yang sama seperti saat direkam. Penonton bisa memilih bagian, menghentikan sebentar, dan membuka tiap langkah Restu. Tombol lain di layarnya dimatikan. Di ponsel tabnya pindah sendiri ke tempat kejadiannya, dengan aturan yang sama seperti di Panggung (`use-story-tab.ts`), kecuali penonton memilih tab lain.

## Kenapa

Jatah AI gratisnya terbatas dan dipakai bersama semua pengunjung. Tanpa halaman ini, orang yang datang sesudah jatahnya habis hanya melihat pesan maaf.

## Alur

**Merekam** (`pnpm tour:capture <alamat>`):

1. Skripnya memeriksa `/api/health` dulu dan berhenti bila pembayarannya bukan simulasi, karena hanya tagihan simulasi yang bisa dilunasinya. Lalu ia bertindak seperti pengunjung: membuka toko demo, mengirim pesan, membayar, memberi perintah, dan memutuskan Kartu Restu. Diskon 20% diubahnya jadi 15%.
2. Setiap kali isi layarnya berubah, yang disimpan hanya bagian yang berubah beserta waktunya. Bentuknya sama dengan yang dikirim `/api/sync` ke Panggung.
3. Alamat tagihan dibuang, dan nama model yang benar-benar menjawab ikut dicatat.
4. Berkasnya baru ditulis bila keempat skenario berhasil. Dengan AI asli ada jeda 45 detik antarskenario, karena jatah gratis Gemini juga dihitung per menit.

**Memutar** (`player.tsx`): isi layar pada satu saat adalah gabungan semua perubahan sampai saat itu. Halamannya berkas statis yang memuat rekamannya, jadi tidak perlu AI, basis data, atau API.

**Dialihkan otomatis** (`tourReason`): pengunjung yang menekan "Coba demo" dibawa ke `/tur` bila jatah untuk pengunjung habis di semua model, atau panggilan AI terakhir gagal dalam 15 menit ini. Tokonya tetap bisa dibuka dari sana, karena tombol yang sama di halaman itu membawa `?sebab=…` dan tidak dialihkan lagi. Yang tidak pernah dialihkan: pengunjung yang tokonya sudah ada, dan juri dengan Kode Juri.

**Labelnya** dibaca dari rekamannya, bukan ditulis tetap. Rekaman AI disebut "Ini tayangan ulang eksekusi nyata.", dan rekaman naskah "Ini tayangan ulang tanpa AI.". Kalimat itu selalu terlihat. Tanggal dan modelnya terbuka dengan menekannya.

`FEATURE_TOUR_MODE=false` menghilangkan halaman, tautan, dan pengalihannya.

## Cara uji

`pnpm test:unit mode-tur` memutar semua rekaman dari awal sampai akhir. Kalau bentuk layarnya berubah sesudah direkam, tes ini gagal dan rekamannya perlu dibuat ulang.

## Pertanyaan yang mungkin diajukan juri

- **Apakah ini video?** Bukan. Yang disimpan datanya, dan layarnya digambar ulang oleh komponen yang sama dengan Panggung. Karena itu Jejaknya bisa dibuka sampai tampilan teknis.
- **Bagaimana juri tahu ini bukan langsung?** Labelnya selalu tampil di atas. Tanggal rekamannya terbuka dengan menekannya.
- **Kenapa kegagalan hanya dihitung 15 menit?** Selama pengunjung dialihkan, tidak ada yang memanggil AI. Jadi tidak ada juga yang mencatat bahwa ia sudah pulih.
- **Kenapa rekamannya ikut di repositori?** Supaya tetap ada saat basis datanya mati, dan supaya perubahannya terlihat di *diff*.
