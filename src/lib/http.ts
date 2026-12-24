import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env.ts";

// Formulir di situs lain tidak boleh menjalankan aksi atas nama pengunjung kita.
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && URL.canParse(origin) && new URL(origin).host === request.headers.get("host");
}

// Mencocokkan rahasia yang dibawa pengirim dengan milik kita. Yang dibandingkan sidiknya, supaya lama pemeriksaannya
// tidak membocorkan berapa huruf yang sudah cocok. Rahasia yang belum diisi tidak cocok dengan apa pun.
export function isSameSecret(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

// Rute yang hanya boleh dipanggil penjadwal membawa rahasia bersama.
export const isFromScheduler = (request: Request) => isSameSecret(request.headers.get("authorization"), `Bearer ${env().INTERNAL_CRON_SECRET}`);

// Jawaban galat untuk rute yang dipanggil JavaScript. Isinya kalimat yang langsung ditampilkan ke pengunjung.
export const refuse = (status: number, error: string) => Response.json({ error }, { status });

// Pengenal pengunjung untuk batas laju. Alamat IP diacak lebih dulu, jadi tidak pernah tersimpan.
// Vercel menimpa x-forwarded-for dengan alamat yang sebenarnya, jadi tidak bisa dipalsukan di sana.
export function anonymousVisitorId(request: Request): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "tidak-diketahui";
  return createHmac("sha256", env().SESSION_SECRET).update(`ip:${ip}`).digest("hex");
}
