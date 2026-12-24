// Next.js memanggil register() sekali saat server menyala, sebelum permintaan pertama.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { env } = await import("@/lib/env");
    env();
  }
}
