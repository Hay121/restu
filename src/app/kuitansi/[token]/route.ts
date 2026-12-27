import { readTenant } from "@/db/tenant";
import { readFile } from "@/domain/files/files";
import { readReceiptToken } from "@/domain/files/receipt-link";
import { fileResponse } from "@/lib/http";

// Kuitansi untuk pelanggan, yang tidak punya sesi. Kuncinya alamatnya sendiri, yang hanya bisa dibuat server.
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const link = readReceiptToken((await params).token);
  const file = link && (await readTenant(link.tenantId, (tx) => readFile(tx, link.fileId)));
  if (file?.kind !== "receipt") return new Response(null, { status: 303, headers: { Location: "/kuitansi" } }); // Rute ini hanya bisa mengirim berkas, bukan halaman.
  return fileResponse(file, "inline");
}
