import { after, type NextRequest } from "next/server";
import type { z } from "zod";
import { workOnAll } from "@/agent/runtime/triggers";
import { readStage } from "@/agent/trace/stage";
import { withTenant } from "@/db/tenant";
import { customerExists } from "@/domain/customers/find";
import { BusinessError } from "@/domain/errors";
import { isSameOrigin, refuse } from "@/lib/http";
import { logError } from "@/lib/logger";
import { readSession } from "@/lib/session";

// Yang dikerjakan satu tombol pemilik. Hasilnya percakapan yang sesudah itu harus dikerjakan agen.
type Act<Input> = (tenantId: string, input: Input) => Promise<string[]>;

// Kerangka semua tombol pemilik: asal permintaan, sesi, isian, aksinya, lalu isi panggung terbaru sebagai jawabannya.
// Tokonya selalu dari sesi, jadi kartu dan percakapan toko lain tidak akan ditemukan. Agen bekerja sesudah jawabannya
// terkirim, jadi rute pemakainya perlu maxDuration yang panjang.
export async function ownerAction<Input extends { customerId: string }>(
  request: NextRequest,
  schema: z.ZodType<Input>, // customerId: pelanggan yang sedang dibuka di layar.
  act: Act<Input>,
  params: Promise<{ id: string }> | null = null,
) {
  if (!isSameOrigin(request)) return refuse(403, "Asal permintaan ditolak.");
  const session = await readSession(request);
  if (!session) return refuse(401, "Toko demomu sudah berakhir. Buat yang baru dari halaman depan.");
  const input = schema.safeParse({ ...(await request.json().catch(() => null)), ...(await params) });
  if (!input.success) return refuse(400, "Permintaannya tidak terbaca. Muat ulang halamannya, lalu coba lagi.");

  const { tenantId } = session;
  const { customerId } = input.data;
  try {
    if (!(await withTenant(tenantId, (tx) => customerExists(tx, customerId)))) {
      return refuse(404, "Pelanggan ini tidak ada di toko demomu. Muat ulang halamannya.");
    }
    const toWorkOn = await act(tenantId, input.data);
    if (toWorkOn.length > 0) after(() => workOnAll(tenantId, toWorkOn));
    return Response.json((await withTenant(tenantId, (tx) => readStage(tx, customerId))).view);
  } catch (error) {
    if (error instanceof BusinessError) return refuse(error.code === "RATE_LIMITED" ? 429 : 409, error.message);
    logError("aksi pemilik gagal", { tenantId }, error);
    return refuse(500, "Belum tersimpan karena ada gangguan. Coba sekali lagi.");
  }
}
