import type { NextRequest } from "next/server";
import { z } from "zod";
import { withTenant } from "@/db/tenant";
import { readFile } from "@/domain/files/files";
import { fileResponse, refuse } from "@/lib/http";
import { readSession } from "@/lib/session";

// Satu berkas milik toko ini. Sesinya diperiksa tiap kali dibuka, jadi alamat yang bocor tidak berguna bagi orang lain.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await readSession(request);
  if (!session) return refuse(401, "Toko demomu sudah berakhir. Buat yang baru dari halaman depan.");
  const id = z.uuid().safeParse((await params).id);
  const file = id.success && (await withTenant(session.tenantId, (tx) => readFile(tx, id.data)));
  if (!file) return refuse(404, "Berkas ini tidak ada di tokomu.");
  return fileResponse(file, file.kind === "report" || file.kind === "stock_csv" ? "attachment" : "inline");
}
