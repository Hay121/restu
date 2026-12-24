import { setTimeout as sleep } from "node:timers/promises";
import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { expireApprovals } from "@/agent/approvals/decide";
import { workOn } from "@/agent/runtime/triggers";
import { readCursor, readStage } from "@/agent/trace/stage";
import { withTenant } from "@/db/tenant";
import { customerExists } from "@/domain/customers/find";
import { refuse } from "@/lib/http";
import { logError } from "@/lib/logger";
import { readSession } from "@/lib/session";

export const maxDuration = 300;

const HOLD_MS = 20_000;
const CHECK_MS = 400;
const SWEPT_AT_ONCE = 3;
const querySchema = z.object({ customer: z.uuid(), after: z.coerce.number().int().default(-1) });

// Long-polling (PRD §6.8). Permintaan ditahan sampai ada yang baru, tetapi hanya selama agen sedang bekerja:
// menahannya saat tidak terjadi apa-apa hanya menghabiskan jatah gratis Vercel. Kapan bertanya lagi ditentukan askAgainMs.
export async function GET(request: NextRequest) {
  const session = await readSession(request);
  if (!session) return refuse(401, "Toko demomu sudah berakhir. Buat yang baru dari halaman depan.");
  const query = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return refuse(400, "Permintaannya tidak lengkap.");

  const { tenantId } = session;
  const { customer, after: seen } = query.data;
  const read = () => withTenant(tenantId, (tx) => readStage(tx, customer));
  try {
    if (!(await withTenant(tenantId, (tx) => customerExists(tx, customer)))) {
      return refuse(404, "Pelanggan ini tidak ada di toko demomu. Muat ulang halamannya.");
    }
    const deadline = Date.now() + HOLD_MS;
    await expireApprovals(tenantId);
    let stage = await read();

    // Penyapu: pekerjaan yang ditinggal prosesnya dilanjutkan selama masih ada yang melihat. Dimulai sekarang supaya
    // kabarnya sampai di jawaban ini juga; after() hanya menjaga servernya tetap hidup sampai pekerjaannya selesai.
    if (stage.abandoned.length > 0) {
      const work = Promise.all(stage.abandoned.slice(0, SWEPT_AT_ONCE).map((conversationId) => workOn({ tenantId, conversationId })));
      after(() => work);
    }

    while (stage.view.askAgainMs === 0 && stage.view.cursor === seen && Date.now() < deadline && !request.signal.aborted) {
      await sleep(CHECK_MS);
      if ((await withTenant(tenantId, readCursor)) !== seen) stage = await read();
    }
    return Response.json(stage.view);
  } catch (error) {
    logError("sinkronisasi gagal", { tenantId }, error);
    return refuse(500, "Sambungan ke toko terputus. Dicoba lagi otomatis.");
  }
}
