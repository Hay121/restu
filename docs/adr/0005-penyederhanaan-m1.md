# 0005. Penyederhanaan di M1

**Status:** diusulkan 24 Desember 2026. Sudah dipakai di cabang `m1/…`. Menunggu persetujuan tim.

## Konteks

Beberapa bagian PRD dirancang untuk tier berbayar atau untuk skala yang lebih besar. Di jalur gratis dan dengan waktu yang tersisa, bagian itu disederhanakan.

## Keputusan

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Anggaran LLM | Dolar per hari (§6.6) | Jumlah permintaan per model per hari | Tier gratis dibatasi per permintaan |
| Biaya AI | Dicatat tiap giliran (§6.6) dan tampil di Jejak (§7.5) | Belum dihitung. Yang tersimpan token dan nama modelnya | Di tier gratis biayanya nol. Perkiraannya bisa dihitung belakangan dari data itu, saat uji tanding model di M3 |
| Batas langkah | 16 langkah per run, tiga panggilan sama berturut-turut (§5.2), dan batas token total (§6.6) | 16 giliran model per pertanyaan dan tiga giliran yang isinya sama, tanpa batas token total | Satu giliran bisa berisi beberapa *tool*, dan satu run bisa menjawab beberapa pertanyaan. Tier gratis dibatasi per permintaan, bukan per token |
| Coba ulang LLM | Dua kali per model, lalu model cadangan (§5.11) | Semua model dicoba sekali. Rangkaian itu diulang paling banyak dua kali: sesudah 30 detik bila modelnya penuh, langsung bila jawabannya rusak | Batas laju baru terbuka lagi sesudah ditunggu, jadi mengulang langsung hanya membuang jatah |
| Ringkasan untuk pemilik | Run menjadi `failed` bila batasnya tercapai atau semua model gagal (§5.2, §5.11) | Run tetap selesai walau ringkasannya gagal ditulis, asalkan tautan bayarnya sudah terkirim | Pelanggan yang sudah menerima tagihannya tidak perlu menerima pesan maaf |
| Model utama | `gemini-3.8-flash` (§6.6) | Model dengan jatah harian terbesar, sampai uji tanding selesai | Satu pesan memakan 5 sampai 8 permintaan. Menurut laporan pengguna, jatah gratis `gemini-3.8-flash` hanya 20 permintaan sehari, kira-kira tiga pesan |
| Suhu model | 0–0,3 (§6.6) | Tidak dikirim | [Dokumentasi Google](https://aistudio.google.com/docs/whats-new-gemini-3.6) menyatakan parameternya usang dan menyuruh menghapusnya |
| Varian yang tidak disebut | Ditanyakan (§5.12), tetapi skenario 2 dan evaluasi B-02 langsung menagih | Tidak ditanyakan bila barang, jumlah, dan tujuannya sudah jelas | Mengikuti skenario dan evaluasinya |
| Yang mengenal AI SDK | Hanya `ai-sdk.ts` (§6.6) | Berkas di `src/agent/llm` | Model palsu dan pemilih model juga memakai bentuk AI SDK. Di luar folder itu tidak ada yang mengenalnya |
| Kontrak *tool* | `policy` dan `execute` (§5.4) | `load`, `rule`, `callOut`, `run` | Layanan luar tidak boleh dipanggil di dalam transaksi, dan urutannya ditegakkan di satu tempat |
| Kunci anti-ganda | Tabel `idempotency_keys` | Indeks unik untuk hasil *tool*; kunci ke penyedia dari id pesanan dan totalnya | Model yang mengulang permintaan tetap mendapat tagihan yang sama |
| Penanda perubahan | Tabel `ui_events` (§6.8) | Jumlah baris audit dan langkah agen | Keduanya sudah mencatat semua perubahan |
| Menahan `/api/sync` | Selalu | Hanya selama agen bekerja dan tabnya terlihat | Satu tab yang terus terbuka menghabiskan jatah memori Vercel sebulan dalam 7,5 hari |
| Kolom `agent_runs` | Token, jumlah langkah, model, `trigger_ref`, pesanan, *heartbeat* (§6.4) | Tidak ada | Token, langkah, dan model dibaca dari `agent_steps`, pesan pemicunya dari `messages.run_id`. *Heartbeat* diganti `locked_until`. Kolom pesanan menyusul di M3 |
| Bayar simulasi | Lewat *webhook* internal bertanda tangan (§6.7) | Langsung ke `markPaid`, dijaga sesi dan asal permintaan | *Webhook* baru ada di M3. Saat itu pembayaran simulasi juga harus memulai run `payment_event`, seperti Xendit |
| Penyambung kanal | `ChannelAdapter` untuk simulator (§6.7) | Pesan keluar ditulis langsung ke basis data | Baru ada satu kanal. Saat Telegram ditambahkan, pengirimannya pindah ke `callOut`, dan penjaga pesan keluar harus berjalan sebelum itu |
| Perubahan Batas Kuasa | Berlaku untuk eksekusi berikutnya (§4.4) | Langsung berlaku, juga di tengah run | Pemilik yang menurunkan batas tidak perlu menunggu agennya selesai |
| Pesanan terbuka | Tidak diatur | Satu per pelanggan; pesanan baru menggantikan tagihan yang belum dibayar | Pelanggan tidak memegang dua tautan bayar yang sama-sama hidup |
| Tautan dan nominal di pesan | Tautan hanya ke domain tertentu (§6.9) | Tautan ditempelkan server; nominal harus pernah diberikan server ke model | Lebih ketat dan lebih mudah diperiksa |
| Alamat di Jejak | Disamarkan (§6.9) | Yang tersimpan sebagai data pelanggan selalu disamarkan. Yang baru diketik di chat dikenali dari bentuknya | Alamat bisa ditulis dengan banyak cara, jadi sebagian bisa lolos. Semua data demo sintetis |
| Batas pesan demo | 10 per menit (§6.9) | Ditambah 20 per hari per toko dan 40 per hari per alamat IP | Satu alamat IP boleh membuat 5 toko per jam. Tanpa batas kedua, satu orang bisa mengirim 100 pesan sejam dan menghabiskan jatah AI semua orang |

## Ditunda ke M2

- Tombol "Coba lagi" (§5.11). Status `failed` bersifat akhir, jadi perlu fungsi yang melepas pesan dari run yang gagal. Sementara ini pelanggan diminta menulis lagi.
- Sekring harian (`BRK-…`) dan Kartu Restu.
- Aturan *prompt* 5 dan 7 dari PRD §5.12 (menunggu restu, `ask_owner`, `handover_to_human`), dan tingkat otonomi di ringkasan Batas Kuasa.
- Nomor versi mandat di langkah `policy`. Diperlukan sebelum ada layar yang bisa mengubah Batas Kuasa.

## Kalau jatah Vercel tetap tidak cukup

Ganti penahanan 20 detik di `/api/sync` dengan bertanya tiap detik. Perkiraan pemakaian memorinya turun dari ±24 menjadi ±1 detik per run, dengan imbalan lebih banyak permintaan.
