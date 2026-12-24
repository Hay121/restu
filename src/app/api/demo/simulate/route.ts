import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { receiveEvent } from "@/agent/runtime/inbox";
import { workOnAll } from "@/agent/runtime/triggers";
import { withTenant } from "@/db/tenant";
import { paySimulatedBill } from "@/domain/payments/simulate";
import { isSameOrigin } from "@/lib/http";
import { logError } from "@/lib/logger";
import { readSession } from "@/lib/session";

export const maxDuration = 300;

const refSchema = z.string().min(1).max(100);

// Tombol bayar di halaman simulasi. Tidak ada uang yang berpindah. Kabarnya diterima lewat jalan yang sama dengan webhook
// penyedia nyata.
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new NextResponse("Asal permintaan ditolak.", { status: 403 });
  const session = await readSession(request);
  const form = await request.formData().catch(() => null);
  const { data: providerRef } = refSchema.safeParse(form?.get("ref"));
  if (!providerRef) return new NextResponse("Tagihannya tidak disebutkan.", { status: 400 });

  try {
    if (session) {
      const { tenantId } = session;
      if (await withTenant(tenantId, (tx) => paySimulatedBill(tx, providerRef))) {
        const toWorkOn = await receiveEvent(tenantId, { provider: "mock", eventId: `payment.paid:${providerRef}`, kind: "payment", providerRef });
        after(() => workOnAll(tenantId, toWorkOn));
      }
    }
  } catch (error) {
    logError("pembayaran simulasi gagal", { tenantId: session?.tenantId }, error);
  }
  // Halaman tagihannya membaca keadaan terbaru, jadi hasil apa pun tampil benar di sana.
  return new NextResponse(null, { status: 303, headers: { Location: `/bayar/${encodeURIComponent(providerRef)}` } });
}
