import type { BulkMessage } from "../../db/schema.ts";
import { formatField } from "../../lib/money.ts";
import type { Approval } from "./seal.ts";

type Decided = Pick<Approval, "card" | "finalArgs">;

// Isian yang diubah pemilik, misalnya "15%", atau jawabannya. null bila disetujui apa adanya.
export function changeOf({ card: { form }, finalArgs }: Decided): string | null {
  if (!form || !finalArgs) return null;
  if (form.field !== "messages") return formatField(form.field, finalArgs[form.field]);
  const kept = finalArgs.messages as BulkMessage[];
  const isRewritten = kept.some(({ order_code: code, text }) => form.value.find((asked) => asked.order_code === code)?.text !== text);
  const amount = kept.length < form.value.length ? `hanya ${kept.length} dari ${form.value.length} pesan` : `${kept.length} pesan`;
  return isRewritten ? `${amount}, dengan kalimat yang kamu sunting` : amount;
}

// Angka yang diminta sebelum diubah, misalnya "20%". Perubahan pesan massal sudah diceritakan changeOf.
export const askedOf = ({ card: { form }, finalArgs }: Decided): string | null =>
  finalArgs && (form?.field === "percent" || form?.field === "amount_idr") ? formatField(form.field, form.value) : null;

// Judul kartunya menurut yang akhirnya disetujui: yang diminta 20%, yang diberikan bisa 15%.
export function titleOf({ card: { title, form }, finalArgs }: Decided): string {
  if (!form || form.field === "answer" || !finalArgs) return title;
  return title.replace(formatField(form.field, form.value), formatField(form.field, finalArgs[form.field]));
}
