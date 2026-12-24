import { setTimeout as sleep } from "node:timers/promises";
import { after, type NextRequest } from "next/server";
import { withdrawApprovals } from "@/agent/approvals/decide";
import { readPulse } from "@/agent/console/shell";
import { workOnAll } from "@/agent/runtime/triggers";
import { readCursor } from "@/agent/trace/stage";
import { readTenant, withTenant } from "@/db/tenant";
import { refuse } from "@/lib/http";
import { logError } from "@/lib/logger";
import { readSession } from "@/lib/session";

export const maxDuration = 300;

const HOLD_MS = 20_000;
const CHECK_MS = 400;
const noStore = () => refuse(401, "Toko demomu sudah berakhir. Buat yang baru dari halaman depan.");

// Kabar untuk konsol pemilik. Cara kerjanya sama dengan /api/sync, tetapi jawabannya hanya penanda: isi layarnya dirakit
// halamannya sendiri, dan dimuat ulang peramban bila penandanya berganti.
export async function GET(request: NextRequest) {
  const session = await readSession(request);
  if (!session) return noStore();
  const { tenantId } = session;
  const seen = request.nextUrl.searchParams.get("after");
  const read = () => readTenant(tenantId, readPulse);
  try {
    const deadline = Date.now() + HOLD_MS;
    await withdrawApprovals(tenantId);
    let pulse = await read();

    // Penyapu, sama dengan di /api/sync: pekerjaan yang ditinggal dilanjutkan selama masih ada yang melihat.
    const abandoned = pulse?.abandoned ?? [];
    if (abandoned.length > 0) {
      const work = workOnAll(tenantId, abandoned);
      after(() => work);
    }

    while (pulse?.askAgainMs === 0 && pulse.mark === seen && Date.now() < deadline && !request.signal.aborted) {
      await sleep(CHECK_MS);
      if ((await withTenant(tenantId, readCursor)) !== pulse.cursor) pulse = await read();
    }
    return pulse ? Response.json({ mark: pulse.mark, askAgainMs: pulse.askAgainMs }) : noStore();
  } catch (error) {
    logError("sinkronisasi konsol gagal", { tenantId }, error);
    return refuse(500, "Sambungan ke toko terputus. Dicoba lagi otomatis.");
  }
}
