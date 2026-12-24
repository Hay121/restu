# 0001. Pilihan bawaan M0

**Status:** disetujui tim pada 24 Desember 2026 lewat balasan "lanjut M0".

## Konteks

Beberapa bagian PRD saling bertentangan, belum diputuskan, atau berbeda dari dokumentasi resmi. M0 butuh jawabannya.

## Keputusan

| Hal | PRD | Yang dipakai | Alasan |
|---|---|---|---|
| Repositori | Belum diputuskan | `restu`, publik, MIT, di akun GitHub pribadi anggota | Vercel Hobby tidak menerima repositori milik organisasi |
| Basis data | Satu proyek Supabase | Dua proyek gratis: produksi dan uji | Tes dan percobaan tidak menyentuh data produksi |
| Basis data di CI | Tidak disebut | Postgres sementara di GitHub Actions | Tidak perlu kunci di CI |
| Versi | "Stabil terbaru" | Next.js 16.5.3, Drizzle ORM 0.45.4, postgres.js 3.4.11 | Drizzle 1.0 masih *release candidate* |
| Variabel wajib | Semuanya (baris 1356) | Hanya yang inti; kunci penyedia wajib bila penyedia itu dipilih | Aplikasi harus bisa jalan tanpa kunci apa pun (baris 1792) |
| Jumlah pesanan demo | 14 (baris 1607) | 15 | Riwayat delapan pelanggan berjumlah 15 |
| Masa berlaku tagihan demo | Tidak disebut | 96 jam | Tagihan berumur 49 jam tidak boleh kedaluwarsa selama *sandbox* hidup |
| Tabel agen | Satu skema penuh | `agent_runs`, `approvals`, dan lainnya menyusul di M1 dan M2 | Bentuknya mengikuti kode yang memakainya |

## Temuan saat mengerjakan

- **Aturan RLS.** Bentuk di PRD baris 1113, `current_setting('app.tenant_id', true)::uuid`, menghasilkan galat pada koneksi bekas pakai karena nilainya teks kosong. Yang dipakai `nullif(current_setting('app.tenant_id', true), '')::uuid`, yang memberi nol baris seperti maksud PRD.
- **Versi yang bukan paling baru.** Node.js 24 dipakai atas permintaan tim. postgres.js tetap di versi 3 karena Drizzle ORM 0.45 dikembangkan dengan versi itu. TypeScript 5.9 adalah bawaan `create-next-app`; versi 7 belum didukung `typescript-eslint`.

## Akibat

- Dua proyek gratis adalah batas atas Supabase untuk satu akun.
- Migrasi M1 dan M2 menambah tabel, tidak mengubah migrasi M0.
