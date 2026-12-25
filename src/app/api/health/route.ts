import { checkHealth } from "@/agent/health";

// Dipanggil monitor tiap beberapa menit, dan oleh lencana di setiap halaman. 503 hanya bila aplikasinya tidak bisa
// dipakai, karena itulah yang membunyikan alarm monitor.
export async function GET() {
  const health = await checkHealth();
  const isDown = health.status === "gangguan";
  return Response.json(
    { ...health, version: process.env.BUILD_COMMIT },
    { status: isDown ? 503 : 200, headers: { "Cache-Control": isDown ? "no-store" : "public, max-age=0, s-maxage=60" } },
  );
}
