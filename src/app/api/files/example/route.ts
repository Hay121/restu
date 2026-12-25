import type { NextRequest } from "next/server";
import { readTenant } from "@/db/tenant";
import { writeStockExample } from "@/domain/catalog/stock-sheet";
import { fileResponse, refuse } from "@/lib/http";
import { readSession } from "@/lib/session";

// Contoh berkas stok, dari katalog toko ini sendiri.
export async function GET(request: NextRequest) {
  const session = await readSession(request);
  if (!session) return refuse(401, "Toko demomu sudah berakhir. Buat yang baru dari halaman depan.");
  const content = Buffer.from(await readTenant(session.tenantId, writeStockExample));
  const response = fileResponse({ name: "contoh-stok.csv", mime: "text/csv; charset=utf-8", content }, "attachment");
  response.headers.set("Cache-Control", "no-store"); // Isinya mengikuti stok, jadi berubah.
  return response;
}
