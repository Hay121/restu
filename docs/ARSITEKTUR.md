# Arsitektur

Restu adalah satu aplikasi Next.js dengan satu basis data PostgreSQL. Agen, mesin kebijakan, aturan toko, dan penyambung layanan luar adalah modul terpisah di dalamnya. Penjelasan tiap modul ada di [penjelasan](penjelasan/README.md), dan alasan keputusan besarnya di [adr](adr/README.md).

## Gambaran

```mermaid
flowchart LR
  subgraph klien["Yang memakai"]
    P["Pelanggan<br/>ponsel di Panggung Demo"]
    O["Pemilik<br/>Panggung, konsol, Telegram"]
  end
  subgraph app["Aplikasi Next.js di Vercel"]
    R["Halaman dan rute API<br/>src/app"]
    A["Siklus agen: advance()<br/>src/agent/runtime"]
    K["Mesin kebijakan<br/>src/agent/policy"]
    T["24 tool<br/>src/agent/tools"]
    D["Aturan toko: harga, stok, uang<br/>src/domain"]
    I["Penyambung layanan luar<br/>src/integrations"]
  end
  subgraph data["Supabase"]
    PG[("PostgreSQL dengan RLS")]
    C["pg_cron, tiap menit"]
  end
  G["Gemini"]
  L["Xendit, Biteship, Telegram"]

  P --> R
  O --> R
  R --> A
  A -- "satu giliran" --> G
  A -- "boleh?" --> K
  A --> T
  T --> D
  T --> I
  I --> L
  L -- "webhook" --> R
  C -- "tick" --> R
  D --> PG
  A --> PG
```

Panah "boleh?" adalah inti rancangannya. Model hanya meminta sebuah *tool* dipakai. Yang memutuskan boleh atau tidak adalah mesin kebijakan, dan yang menghitung angkanya aturan toko. Keduanya kode biasa tanpa AI.

## Perjalanan satu pesan

```mermaid
sequenceDiagram
  actor P as Pelanggan
  participant R as Rute API
  participant DB as PostgreSQL
  participant A as Siklus agen
  participant G as Gemini
  participant K as Mesin kebijakan
  actor O as Pemilik

  P->>R: "Diskon 20% dong"
  R->>DB: simpan pesan
  R-->>P: diterima
  R->>A: mulai run sesudah 4 detik
  loop tiap langkah disimpan
    A->>G: riwayat dan daftar tool
    G-->>A: apply_discount 20%
    A->>K: boleh?
    K-->>A: perlu restu (di atas 10%)
  end
  A->>DB: simpan Kartu Restu, run tidur
  O->>R: ubah jadi 15%, setujui
  R->>DB: catat keputusan
  R->>A: bangunkan run
  A->>K: periksa lagi dengan keadaan terbaru
  A->>DB: diskon dan audit dalam satu transaksi, lalu tagihannya
  A-->>P: total baru dan tautan bayar
```

Selama kartunya menunggu, tidak ada proses yang hidup. Run bisa dilanjutkan server mana pun, karena semua keadaannya ada di basis data.

## Siapa memutuskan apa

| Yang diputuskan | Oleh | Ditegakkan di |
|---|---|---|
| Langkah berikutnya, kata-kata balasan | Model AI | – |
| Boleh, perlu restu, atau dilarang | Mesin kebijakan | `src/agent/policy` |
| Harga, ongkir, total, stok, dan jumlah *refund* | Kode dan basis data | `src/domain`, *constraint* di PostgreSQL |
| Lunas atau belum | Penyedia pembayaran, atau pemilik lewat Kartu Restu | `src/domain/payments` |
| Yang berisiko dan yang di atas batas | Pemilik | `src/agent/approvals` |
| Batas Kuasa, tingkat otonomi, Catatan Pemilik, dan Jeda | Pemilik | Tidak ada *tool* untuk mengubahnya |
| Kapan kenaikan batas diusulkan | Hitungan persetujuan, tanpa AI. Pemilik yang memutuskannya | `src/agent/trust` |

## Modul dan arah ketergantungan

| Folder | Isi | Boleh mengimpor |
|---|---|---|
| `src/app` | Halaman dan rute API, tanpa aturan bisnis | semua |
| `src/agent` | Siklus agen, *tool*, kebijakan, restu, Jejak | `domain`, `integrations`, `db`, `lib` |
| `src/domain` | Pesanan, pembayaran, stok, kurir, audit | `db`, `lib` |
| `src/integrations` | Xendit, Biteship, Telegram, dan simulasinya | `lib` |
| `src/db` | Skema, migrasi, dan `withTenant` | `lib` |
| `src/ui` | Komponen tampilan | `lib`, dan tipe dari modul lain |
| `src/lib` | Konfigurasi, sesi, log, uang, waktu, dan batas laju | tidak ada, kecuali `ratelimit.ts` yang memakai `db` |

Tiga batas yang paling penting dijaga ESLint: klien basis data hanya dipakai `src/db`, `domain` tidak mengimpor `agent`, dan *tool* tidak mengimpor kode yang memutuskan restu atau mengubah wewenang. Baris lainnya dijaga saat meninjau kode. `domain` tidak mengenal `agent`, jadi aturan uang dan stok tetap berlaku siapa pun yang memanggilnya.

## Keputusan yang paling menentukan

- **Run disimpan langkah demi langkah.** Fungsi di Vercel bisa mati kapan saja. Yang ditinggal mati dilanjutkan proses lain, dan kunci bertoken mencegah dua proses mengerjakan run yang sama ([ADR 0003](adr/0003-kunci-run.md)).
- **Niat dicatat sebelum layanan luar dipanggil.** Kalau prosesnya mati sesudah kurir dipesan, sistem tahu harus bertanya dulu, bukan memesan lagi ([ADR 0004](adr/0004-niat-sebelum-layanan-luar.md)).
- **Isi *webhook* tidak dipercaya.** Kabar pembayaran hanya membangunkan pemeriksaan. Sistem bertanya balik ke penyedianya, baru menandai lunas ([ADR 0007](adr/0007-penyedia-luar.md)).
- **Toko dipisahkan basis data.** Aturan per baris (RLS) berlaku untuk semua tabel toko, jadi kueri yang lupa menyaring tidak bisa membocorkan toko lain ([isolasi-tenant.md](penjelasan/isolasi-tenant.md)).
- **Catatan audit berantai.** Tiap baris membawa kode dari baris sebelumnya, dihitung basis data saat transaksinya disimpan ([ADR 0014](adr/0014-audit-berantai.md)).

## Kalau ada yang gagal

| Yang gagal | Yang terjadi |
|---|---|
| Model utama | Model cadangan dicoba menurut urutan. Kalau semuanya gagal, pelanggan menerima satu pesan maaf dan pemilik bisa menekan **Coba lagi** |
| Jatah AI habis | Pengunjung baru dibawa ke Mode Tur. Toko juri punya cadangan jatah sendiri |
| Xendit atau Biteship | Dicoba ulang tanpa menggandakan. Kalau diizinkan konfigurasi, tagihan dan ongkir pindah ke simulasi yang diberi label |
| Proses server di tengah run | Dilanjutkan dari langkah terakhir oleh layar yang terbuka atau penyapu tiap menit |
| Basis data | Halaman galat yang menautkan status layanan dan video demo |
