import { NextResponse, type NextRequest } from "next/server";
import { readTenant } from "@/db/tenant";
import { exportAudit } from "@/domain/audit/export";
import { readAuditQuery } from "@/domain/audit/filter";
import { logError } from "@/lib/logger";
import { readSession } from "@/lib/session";
import { formatIsoDate } from "@/lib/time";

// Berkas CSV dengan saringan yang sama seperti halamannya. Dibuka lewat tautan biasa, jadi yang tampil bila gagal adalah
// halaman, bukan jawaban untuk JavaScript.
export async function GET(request: NextRequest) {
  const session = await readSession(request);
  if (!session) return new NextResponse(null, { status: 303, headers: { Location: "/audit" } });
  const { tenantId } = session;
  const query = readAuditQuery(Object.fromEntries(request.nextUrl.searchParams));
  try {
    const csv = await readTenant(tenantId, (tx) => exportAudit(tx, query));
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="audit-${formatIsoDate(new Date())}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    logError("ekspor audit gagal", { tenantId }, error);
    return new Response("Berkasnya belum bisa dibuat karena ada gangguan. Kembali, lalu coba sekali lagi.", { status: 500 });
  }
}
