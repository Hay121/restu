import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { decideApproval } from "@/agent/approvals/decide";
import { workOn } from "@/agent/runtime/triggers";
import { readStage } from "@/agent/trace/stage";
import { withTenant } from "@/db/tenant";
import { customerExists } from "@/domain/customers/find";
import { BusinessError } from "@/domain/errors";
import { isSameOrigin, refuse } from "@/lib/http";
import { logError } from "@/lib/logger";
import { readSession } from "@/lib/session";

// Agen melanjutkan pekerjaannya sesudah respons terkirim, dan tetap dihitung sebagai bagian dari pemanggilan ini.
export const maxDuration = 300;

const inputSchema = z.object({
  customerId: z.uuid(), // Pelanggan yang sedang dibuka di layar, untuk isi jawabannya.
  decision: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("approve"),
      value: z.union([z.number(), z.string().max(500)]).optional(),
      messagesSeen: z.number().int().min(0),
    }),
    z.object({ kind: z.literal("reject"), note: z.string().trim().max(200).optional() }),
  ]),
});

// Keputusan pemilik atas satu Kartu Restu. Tokonya dari sesi, jadi kartu toko lain tidak akan ditemukan.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return refuse(403, "Asal permintaan ditolak.");
  const session = await readSession(request);
  if (!session) return refuse(401, "Toko demomu sudah berakhir. Buat yang baru dari halaman depan.");
  const approvalId = z.uuid().safeParse((await params).id);
  const input = inputSchema.safeParse(await request.json().catch(() => null));
  if (!approvalId.success || !input.success) return refuse(400, "Keputusannya tidak terbaca. Muat ulang halamannya, lalu coba lagi.");

  const { tenantId } = session;
  const { customerId, decision } = input.data;
  try {
    if (!(await withTenant(tenantId, (tx) => customerExists(tx, customerId)))) {
      return refuse(404, "Pelanggan ini tidak ada di toko demomu. Muat ulang halamannya.");
    }
    const { conversationId } = await decideApproval({ tenantId, approvalId: approvalId.data }, decision);
    after(() => workOn({ tenantId, conversationId }));
    return Response.json((await withTenant(tenantId, (tx) => readStage(tx, customerId))).view);
  } catch (error) {
    if (error instanceof BusinessError) return refuse(409, error.message);
    logError("keputusan gagal disimpan", { tenantId }, error);
    return refuse(500, "Keputusanmu belum tersimpan karena ada gangguan. Coba sekali lagi.");
  }
}
