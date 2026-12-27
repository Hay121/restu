import { formatRupiah } from "@/lib/money";

// Satu catatan yang dicontohkan diubah orang: was diganti now, dan selebihnya tetap.
export type Forgery = { head: string; was: string; now: string; tail: string };

// Yang diganti angka pertamanya: diskonnya menciut, atau uangnya hilang satu nol. null bila catatannya tanpa angka seperti itu.
export function forge(summary: string): Forgery | null {
  const was = summary.match(/\d+%|Rp\d+(\.\d{3})+/)?.[0];
  if (!was) return null;
  const now = was.endsWith("%") ? (was === "5%" ? "50%" : "5%") : formatRupiah(Number(was.replaceAll(/\D/g, "")) / 10);
  const [head = "", ...rest] = summary.split(was);
  return { head, was, now, tail: rest.join(was) };
}
