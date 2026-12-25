import { and, desc, eq } from "drizzle-orm";
import { files } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { recordAudit } from "../audit/record.ts";
import { BusinessError } from "../errors.ts";

export type StockFile = Pick<typeof files.$inferSelect, "id" | "name" | "createdAt" | "content">;

// Jawaban ke halaman Katalog sesudah berkasnya tersimpan. changes: banyaknya barang yang bisa diperbarui.
export type UploadedStock = { name: string; changes: number; skipped: string[] };

const MAX_NAME_LETTERS = 60;

// Namanya dibaca model dan ditulis di header unduhannya, jadi yang tersisa hanya huruf, angka, titik, dan garis.
export function cleanFileName(name: string): string {
  const base = name.replace(/\.csv$/i, "").replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, MAX_NAME_LETTERS);
  return `${base.replace(/^[-.]+|[-.]+$/g, "") || "stok"}.csv`;
}

// Disimpan apa adanya. Isinya baru dipakai bila pemilik memberi perintahnya.
export async function saveStockFile(tx: Tx, { tenantId, name, content }: { tenantId: string; name: string; content: Buffer }) {
  const file = { tenantId, kind: "stock_csv" as const, name: cleanFileName(name), mime: "text/csv; charset=utf-8", content };
  const [saved] = await tx.insert(files).values(file).returning({ id: files.id, name: files.name });
  if (!saved) throw new Error("Berkasnya tidak tersimpan.");
  await recordAudit(tx, { tenantId, actorType: "owner", action: "stock.file_uploaded", entityType: "file", entityId: saved.id, summary: `Berkas stok ${saved.name} diunggah` });
  return saved;
}

// Yang terakhir diunggah, atau yang terakhir dengan nama itu.
export async function findStockFile(tx: Tx, name?: string): Promise<StockFile> {
  const isWanted = and(eq(files.kind, "stock_csv"), name ? eq(files.name, name) : undefined);
  const [file] = await tx.select().from(files).where(isWanted).orderBy(desc(files.createdAt)).limit(1);
  if (file) return file;
  const problem = name ? `Berkas stok ${name} tidak ada.` : "Belum ada berkas stok.";
  throw new BusinessError("NO_FILE", `${problem} Pemilik mengunggahnya di halaman Katalog, lalu mengirim lagi perintahnya.`);
}
