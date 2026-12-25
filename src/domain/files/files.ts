import { eq } from "drizzle-orm";
import { files } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";

export const MAX_FILE_BYTES = 2_097_152; // PRD §6.9. Basis datanya menolak yang lebih besar.

export type Picture = Pick<typeof files.$inferInsert, "kind" | "name" | "mime" | "content" | "meta">;

// Menyimpan gambar yang dikirim di satu percakapan. Hasilnya alamat gambarnya, yang hanya terbuka untuk pemegang sesi
// tokonya (src/app/api/files/[id]/route.ts).
export async function savePicture(tx: Tx, picture: Picture & { tenantId: string; conversationId: string }): Promise<string> {
  const [saved] = await tx.insert(files).values(picture).returning({ id: files.id });
  if (!saved) throw new Error("Gambarnya tidak tersimpan.");
  return `/api/files/${saved.id}`;
}

export async function readFile(tx: Tx, id: string) {
  const [file] = await tx.select().from(files).where(eq(files.id, id));
  return file ?? null;
}
