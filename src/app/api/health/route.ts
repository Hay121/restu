import { canBypassRls } from "@/db/health";
import { withoutTenant } from "@/db/tenant";
import { logError } from "@/lib/logger";

// Dipanggil monitor tiap beberapa menit. Tidak memanggil LLM, supaya kuota gratis tidak terpakai.
export async function GET() {
  const checks = { database: "ok", isolation: "ok" };
  try {
    if (await withoutTenant(canBypassRls)) checks.isolation = "gagal";
  } catch (error) {
    logError("basis data tidak bisa dihubungi", {}, error);
    checks.database = "gagal";
    checks.isolation = "tidak diketahui";
  }

  const healthy = checks.database === "ok" && checks.isolation === "ok";
  return Response.json(
    { status: healthy ? "ok" : "gangguan", version: process.env.BUILD_COMMIT, checks },
    { status: healthy ? 200 : 503 },
  );
}
