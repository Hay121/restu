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

// Isi permintaan sebagai teks, atau null bila lebih besar dari batasnya.
export const readBody = async (request: Request, maxBytes: number) => (await readBytes(request, maxBytes))?.toString("utf8") ?? null;

// Isi permintaan apa adanya, atau null bila lebih besar dari batasnya. Yang dihitung yang benar-benar dibaca, jadi ukuran
// palsu di header Content-Length tidak menolong pengirimnya.
export async function readBytes(request: Request, maxBytes: number): Promise<Buffer | null> {
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

// Jawaban galat untuk rute yang dipanggil JavaScript. Isinya kalimat yang langsung ditampilkan ke pengunjung.
export const refuse = (status: number, error: string) => Response.json({ error }, { status });

// Berkas yang tersimpan, untuk dibuka di peramban (inline) atau langsung diunduh (attachment).
export const fileResponse = ({ name, mime, content }: { name: string; mime: string; content: Uint8Array }, disposition: "inline" | "attachment") =>
  new Response(new Uint8Array(content), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `${disposition}; filename="${name}"`,
      "Cache-Control": "private, max-age=3600", // Isinya tidak pernah berubah.
    },
  });

// Pengenal pengunjung untuk batas laju. Alamat IP diacak lebih dulu, jadi tidak pernah tersimpan.
// Vercel menimpa x-forwarded-for dengan alamat yang sebenarnya, jadi tidak bisa dipalsukan di sana.
export function anonymousVisitorId(request: Request): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "tidak-diketahui";
  return createHmac("sha256", env().SESSION_SECRET).update(`ip:${ip}`).digest("hex");
}
