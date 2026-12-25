import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { answerCustomer } from "@/agent/runtime/triggers";
import { readStage } from "@/agent/trace/stage";
import { withTenant } from "@/db/tenant";
import { receiveCustomerMessage } from "@/domain/conversations/messages";
import { customerExists } from "@/domain/customers/find";
import { takeMessageSlot } from "@/domain/demo/limits";
import { makeSampleProof } from "@/domain/demo/sample-proof";
import { env } from "@/lib/env";
import { anonymousVisitorId, isSameOrigin, refuse } from "@/lib/http";
import { logError } from "@/lib/logger";
import { readSession } from "@/lib/session";

// Agen bekerja sesudah respons terkirim, dan tetap dihitung sebagai bagian dari pemanggilan ini.
export const maxDuration = 300;

const inputSchema = z.object({ customerId: z.uuid(), text: z.string().trim().min(1).max(500), attachProof: z.boolean().default(false) });

// Pesan dari ponsel simulasi. Disimpan dan dijawab dulu, baru agen mulai bekerja.
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return refuse(403, "Asal permintaan ditolak.");
  const session = await readSession(request);
  if (!session) return refuse(401, "Toko demomu sudah berakhir. Buat yang baru dari halaman depan.");
  const input = inputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return refuse(400, "Pesannya kosong atau lebih dari 500 huruf.");

  const { tenantId } = session;
  const { customerId, text, attachProof } = input.data;
  try {
    const tooMany = await takeMessageSlot({ tenantId, visitorId: anonymousVisitorId(request) });
    if (tooMany) return refuse(429, tooMany);
    const picture = attachProof && env().FEATURE_TRANSFER_PROOF ? await makeSampleProof(tenantId, customerId) : null;
    if (attachProof && !picture) return refuse(409, "Bukti transfer contoh tidak bisa dilampirkan, karena pelanggan ini tidak punya tagihan yang belum dibayar.");

    const saved = await withTenant(tenantId, async (tx) => {
      if (!(await customerExists(tx, customerId))) return null;
      const message = await receiveCustomerMessage(tx, { tenantId, customerId, text, picture });
      return { message, stage: await readStage(tx, customerId) };
    });
    if (!saved) return refuse(404, "Pelanggan ini tidak ada di toko demomu. Muat ulang halamannya.");

    after(() => answerCustomer({ tenantId, ...saved.message }));
    return Response.json(saved.stage.view);
  } catch (error) {
    logError("pesan gagal disimpan", { tenantId }, error);
    return refuse(500, "Pesannya belum terkirim karena ada gangguan. Coba kirim lagi.");
  }
}
