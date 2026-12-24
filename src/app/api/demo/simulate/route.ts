import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { withTenant } from "@/db/tenant";
import { paySimulatedBill } from "@/domain/payments/simulate";
import { isSameOrigin } from "@/lib/http";
import { logError } from "@/lib/logger";
import { readSession } from "@/lib/session";

const refSchema = z.string().min(1).max(100);

// Tombol bayar di halaman simulasi. Tidak ada uang yang berpindah.
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new NextResponse("Asal permintaan ditolak.", { status: 403 });
  const session = await readSession(request);
  const form = await request.formData().catch(() => null);
  const { data: providerRef } = refSchema.safeParse(form?.get("ref"));
  if (!providerRef) return new NextResponse("Tagihannya tidak disebutkan.", { status: 400 });

  try {
    if (session) {
      const { tenantId } = session;
      await withTenant(tenantId, (tx) => paySimulatedBill(tx, { tenantId, providerRef, now: new Date() }));
    }
  } catch (error) {
    logError("pembayaran simulasi gagal", { tenantId: session?.tenantId }, error);
  }
  // Halaman tagihannya membaca keadaan terbaru, jadi hasil apa pun tampil benar di sana.
  return new NextResponse(null, { status: 303, headers: { Location: `/bayar/${encodeURIComponent(providerRef)}` } });
}
