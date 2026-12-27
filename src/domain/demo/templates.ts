import { eq } from "drizzle-orm";
import { files } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { MISSION_TEMPLATES, type MissionTemplate } from "./scenarios.ts";

const [, , STOCK_IMPORT] = MISSION_TEMPLATES;

// Contoh perintah untuk toko ini. Yang membaca berkas stok pasti gagal selama belum ada yang diunggah.
export async function listMissionTemplates(tx: Tx): Promise<MissionTemplate[]> {
  const [uploaded] = await tx.select({ id: files.id }).from(files).where(eq(files.kind, "stock_csv")).limit(1);
  return MISSION_TEMPLATES.map((template) => ({ ...template, needsUpload: !uploaded && template === STOCK_IMPORT }));
}
