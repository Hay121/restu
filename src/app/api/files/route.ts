import type { NextRequest } from "next/server";
import { z } from "zod";
import { readTenant, withTenant } from "@/db/tenant";
import { compareStock, describeSkipped, isShort } from "@/domain/catalog/stock-sheet";
import { takeUploadSlot } from "@/domain/demo/limits";
import { MAX_FILE_BYTES } from "@/domain/files/files";
import { saveStockFile, type UploadedStock } from "@/domain/files/stock-file";
import { readBytes, refuse } from "@/lib/http";
import { ownerRequest } from "../owner-request";

const schema = z.object({ name: z.string(), content: z.instanceof(Buffer).nullable() });

// Berkas stok dari pemilik (PRD §7.5 S9). Badannya isi berkasnya sendiri, dan namanya di header. Di sini berkasnya baru
// diperiksa dan disimpan; stoknya berubah lewat misi, sesudah kartunya direstui.
export const POST = (request: NextRequest) => ownerRequest(request, schema, upload, null, { readInput });

const readInput = async (request: NextRequest) => ({
  name: decodeURIComponent(request.headers.get("x-file-name") ?? ""),
  content: await readBytes(request, MAX_FILE_BYTES),
});

async function upload(tenantId: string, { name, content }: z.output<typeof schema>) {
  if (!content) return refuse(413, "Berkasnya lebih dari 2 MB. Sisakan kolom sku dan stok saja, lalu unggah lagi.");
  const { changes, skipped } = await readTenant(tenantId, (tx) => compareStock(tx, { content })); // Yang tidak terbaca ditolak sebelum memakan jatah.
  const tooMany = await takeUploadSlot(tenantId);
  if (tooMany) return refuse(429, tooMany);
  const saved = await withTenant(tenantId, (tx) => saveStockFile(tx, { tenantId, name, content }));
  const short = changes.filter(isShort).map(({ name: item, after, reserved }) => `${item} tidak akan diubah: ${reserved} sudah dipesan pelanggan, sedangkan di berkasmu ${after}.`);
  return Response.json({ name: saved.name, changes: changes.length - short.length, skipped: [...short, ...describeSkipped(skipped)] } satisfies UploadedStock);
}
