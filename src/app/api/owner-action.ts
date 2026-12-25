import { after, type NextRequest } from "next/server";
import type { z } from "zod";
import { syncTelegram } from "@/agent/runtime/telegram";
import { workOnAll } from "@/agent/runtime/triggers";
import { readStage } from "@/agent/trace/stage";
import { readTenant, withTenant } from "@/db/tenant";
import { customerExists } from "@/domain/customers/find";
import { env } from "@/lib/env";
import { refuse } from "@/lib/http";
import { ownerRequest } from "./owner-request";

// Yang dikerjakan satu tombol pemilik. Hasilnya percakapan yang sesudah itu harus dikerjakan agen; null berarti misinya.
type Act<Input> = (tenantId: string, input: Input) => Promise<(string | null)[]>;

// Kerangka semua tombol di panggung: aksinya, lalu isi panggung terbaru sebagai jawabannya. Agen bekerja sesudah
// jawabannya terkirim, jadi rute pemakainya perlu maxDuration yang panjang.
export function ownerAction<Input extends { customerId: string }>(
  request: NextRequest,
  schema: z.ZodType<Input>, // customerId: pelanggan yang sedang dibuka di layar.
  act: Act<Input>,
  params: Promise<{ id: string }> | null = null,
  limit: { isAlwaysAllowed?: boolean } = {},
) {
  return ownerRequest(
    request,
    schema,
    async (tenantId, input) => {
      if (!(await withTenant(tenantId, (tx) => customerExists(tx, input.customerId)))) {
        return refuse(404, "Pelanggan ini tidak ada di toko demomu. Muat ulang halamannya.");
      }
      const toWorkOn = await act(tenantId, input);
      if (toWorkOn.length > 0) after(() => workOnAll(tenantId, toWorkOn));
      if (env().FEATURE_TELEGRAM) after(() => syncTelegram(tenantId)); // Tanpa menunggu agennya selesai.
      return Response.json((await readTenant(tenantId, (tx) => readStage(tx, input.customerId))).view);
    },
    params,
    limit,
  );
}
