import type { NextRequest } from "next/server";
import { z } from "zod";
import { withTenant } from "@/db/tenant";
import { readFile } from "@/domain/files/files";
import { refuse } from "@/lib/http";
import { readSession } from "@/lib/session";

// Satu berkas milik toko ini. Sesinya diperiksa tiap kali dibuka, jadi alamat yang bocor tidak berguna bagi orang lain.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await readSession(request);
  if (!session) return refuse(401, "Toko demomu sudah berakhir. Buat yang baru dari halaman depan.");
  const id = z.uuid().safeParse((await params).id);
  const file = id.success && (await withTenant(session.tenantId, (tx) => readFile(tx, id.data)));
  if (!file) return refuse(404, "Berkas ini tidak ada di tokomu.");
  return new Response(new Uint8Array(file.content), {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": `inline; filename="${file.name}"`,
      "Cache-Control": "private, max-age=3600", // Isinya tidak pernah berubah.
    },
  });
}
