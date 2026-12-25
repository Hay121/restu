import { describe, expect, it } from "vitest";
import { collectFigures, outboundProblem } from "@/agent/guards/outbound";

const known = { idr: [85_000, 12_000, 204_000, 1_500_000], pct: [15] };
const problem = (text: string) => outboundProblem(text, known);

describe("penjaga pesan keluar", () => {
  it.each([
    "Halo Kak, stoknya ada ya.",
    "Siap Kak.Ditunggu ya", // Titik tanpa spasi bukan tautan.
    "Halimun 200 g 2 bungkus, beratnya 2 kg, sampai 1-2 hari.",
    "Harganya Rp85.000, ongkir Rp12.000. Totalnya Rp204.000.",
    "Harganya Rp 85.000,- ya Kak",
    "Sekitar 85rb, atau 85 ribu kalau dibulatkan",
    "Totalnya Rp1,5 juta",
    "Totalnya 204.000 ya Kak",
    "Dikirim ke Tebet 12810, sampai 24.12.2026 pukul 15.30.",
    "Totalnya 204000 ya Kak, atau Rp204,000",
    "Totalnya _Rp204.000_ ya Kak",
    "Beratnya 1.100 gram, jadi naik sedikit dari 1000 g",
    "Pesanan KTH-1016, kode JNE-100000, nomor 0812-0000-0101 atau 081200000101",
    "Nomor resi untuk KTH-1016 ada di bawah ini, Kak. Resi KTH-1016 menyusul.",
    "Resinya terbit paling lambat 1-2 hari, atau 24 jam lagi",
    "Ditanam di ketinggian 1.400 mdpl, dan sudah dipakai beberapa ribu pelanggan",
    "Ditanam di ketinggian 1.200-1.400 mdpl",
    "Ditanam di ketinggian 1.200–1.400 mdpl", // Model bahasa sering memakai tanda pisah yang panjang.
    "Dikirim ke Jl. Contoh No. 7 kan, Kak? Halimunnya 2 kan?",
    "Antara 12.000-85.000 ya Kak, atau 85.000-an",
    "Untuk corp 12 orang cukup 1.500 kg setahun",
    "Diskon 15% sudah masuk ya Kak",
    "Potongannya 15 persen, atau 15 %",
  ])("meloloskan: %s", (text) => {
    expect(problem(text)).toBeNull();
  });

  it.each([
    "Bayar di https://penipu.example.net/bayar ya",
    "Bayar di https://restu.example.com/bayar/mock-abc ya", // Tautan sendiri pun hanya ditempelkan server.
    "Cek www.penipu.example",
    "Klik HTTP://PENIPU.EXAMPLE",
    "Buka wa.me/628120000",
    "Buka bit.ly/promo-kopi",
    "Mampir ke kopitepihujan.com",
    "Isi formulirnya di forms.gle/abc123",
  ])("menolak tautan: %s", (text) => {
    expect(problem(text)).toMatch(/tautan/i);
  });

  // Nomor karangan membuat pelanggan menunggu paket yang tidak ada.
  it.each(["Sudah dikirim, resi JNE-100000", "Nomor resinya: JX0099812345 ya Kak", "Ini resinya Kak 001234567890", "No. resi SIM-12345678", "Resinya adalah\nabc-778899"])(
    "menolak nomor resi: %s",
    (text) => {
      expect(problem(text)).toContain("tracking_for");
      expect(outboundProblem(text, { idr: [], pct: [] }, { link: "payment_link" })).toMatch(/^Jangan menulis nomor resi\. Pesan ini tidak bisa membawanya/);
    },
  );

  it.each([
    ["Totalnya Rp200.000 ya Kak", "Rp200.000"],
    ["Totalnya rp 200.000", "rp 200.000"],
    ["Khusus Kakak Rp10rb saja", "Rp10rb"],
    ["Jadi 170 ribu untuk dua bungkus", "170 ribu"],
    ["Refund 5 juta sudah diproses", "5 juta"],
    ["Halimun Rp85.000, dua jadi Rp170.000", "Rp170.000"],
    ["Totalnya 200.000 ya Kak", "200.000"],
    ["Semuanya jadi 1.250.000,-", "1.250.000"],
    ["Totalnya 200000 ya Kak", "200000"],
    ["Ongkirnya 25000 ya Kak", "25000"],
    ["Totalnya IDR 200000", "IDR 200000"],
    ["Halimun 2xRp200.000", "Rp200.000"],
    ["Totalnya 200,000 rupiah", "200,000"],
    ["Totalnya _Rp200.000_ ya", "Rp200.000"],
    ["Kira-kira 200 ribuan", "200 ribuan"],
    ["Kira-kira 200k-an", "200k"],
    ["Ongkirnya sekitar 15.000-20.000", "15.000"],
    ["Ongkirnya sekitar 15.000–20.000", "15.000"],
    ["Kopi kami Rp85.000-300.000", "300.000"],
    ["Totalnya sekitar 250.000-an", "250.000"],
    ["Totalnya dua ratus ribu", "ratus ribu"],
    ["Kira-kira dua ratus ribuan", "ratus ribuan"],
    ["Cuma lima ratus rupiah", "ratus rupiah"],
    ["Dapat potongan sejuta", "sejuta"],
    ["Kembali lima belas ribu", "belas ribu"],
  ])("menolak nominal yang tidak pernah diberikan server: %s", (text, amount) => {
    expect(problem(text)).toContain(`"${amount}"`);
  });

  // Janji diskon yang tidak pernah diberikan, dan margin dari catatan pemilik, sama-sama tidak boleh sampai ke pelanggan.
  it.each([
    ["Diskon 20% sudah kuterapkan ya!", "20%"],
    ["Diskon 20 persen ya Kak", "20 persen"],
    ["Diskonnya 15-20% ya", "20%"],
    ["Dapat dua puluh persen", "puluh persen"],
    ["Marginnya tinggal 22,5%", "22,5%"],
    ["Diskonnya 15,5% ya", "15,5%"], // Yang diberikan 15%.
    ["Diskon 1.5%", "1.5%"],
    ["Gratis 100%", "100%"],
  ])("menolak persen yang tidak pernah diberikan server: %s", (text, percent) => {
    expect(problem(text)).toContain(`"${percent}"`);
  });
});

it("mengumpulkan angka hanya dari kolom berakhiran _idr dan _pct", () => {
  const result = {
    ok: true,
    data: { order_code: "KTH-1016", weight_gram: 630, discount_pct: 15, total_idr: 204_000, items: [{ name: "Halimun", qty: 2, unit_price_idr: 85_000 }] },
  };
  expect(collectFigures(result)).toEqual({ idr: [204_000, 85_000], pct: [15] });
  expect(collectFigures(null)).toEqual({ idr: [], pct: [] });
});
