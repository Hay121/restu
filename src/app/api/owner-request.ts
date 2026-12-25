import type { NextRequest } from "next/server";
import type { z } from "zod";
import { takeOwnerSlot } from "@/domain/demo/limits";
import { BusinessError } from "@/domain/errors";
import { isSameOrigin, refuse } from "@/lib/http";
import { logError } from "@/lib/logger";
import { readSession } from "@/lib/session";

// Kerangka semua permintaan yang mengubah toko: asal permintaan, sesi, isian, lalu pekerjaannya. Tokonya selalu dari sesi,
// jadi data toko lain tidak akan ditemukan. extra: isian dari alamatnya, yang menang atas isian di badannya.
// isAlwaysAllowed: untuk tombol yang menghentikan agen. Tombol itu tidak pernah ditolak karena terlalu sering ditekan.
// readInput: untuk badan yang bukan JSON, misalnya berkas.
export async function ownerRequest<Input>(
  request: NextRequest,
  schema: z.ZodType<Input>,
  handle: (tenantId: string, input: Input) => Promise<Response>,
  extra: Promise<object> | null = null,
  { isAlwaysAllowed = false, readInput = (sent) => sent.json() }: { isAlwaysAllowed?: boolean; readInput?: (request: NextRequest) => Promise<object> } = {},
): Promise<Response> {
  if (!isSameOrigin(request)) return refuse(403, "Asal permintaan ditolak.");
  const session = await readSession(request);
  if (!session) return refuse(401, "Toko demomu sudah berakhir. Buat yang baru dari halaman depan.");
  const input = schema.safeParse({ ...(await readInput(request).catch(() => null)), ...(await extra) });
  if (!input.success) return refuse(400, "Permintaannya tidak terbaca. Muat ulang halamannya, lalu coba lagi.");

  const { tenantId } = session;
  try {
    const tooMany = isAlwaysAllowed ? null : await takeOwnerSlot(tenantId);
    if (tooMany) return refuse(429, tooMany);
    return await handle(tenantId, input.data);
  } catch (error) {
    if (error instanceof BusinessError) return refuse(error.code === "RATE_LIMITED" ? 429 : 409, error.message);
    logError("aksi pemilik gagal", { tenantId }, error);
    return refuse(500, "Belum tersimpan karena ada gangguan. Coba sekali lagi.");
  }
}
