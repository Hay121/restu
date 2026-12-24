import { mandates } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { listLatestMessages, readRecipient, sendAgentMessage } from "../../domain/conversations/messages.ts";
import { parseMandate } from "../policy/mandate.ts";
import { mayMessage } from "../policy/rules.ts";

// Kabar dari sistem dengan kalimat yang tetap, bukan kata-kata model. Tidak dikirim bila pelanggannya diblokir atau
// sedang dilayani pemilik, dan bila pemilik ingin membaca setiap pesan lebih dulu: tidak ada yang keluar tanpa restu.
export async function sendNotice(tx: Tx, notice: { tenantId: string; conversationId: string; runId: string; text: string }) {
  const { isBlocked, isServedByAgent } = await readRecipient(tx, notice.conversationId);
  const [mandate] = await tx.select().from(mandates);
  if (!mandate) throw new Error("Batas Kuasa toko tidak ditemukan.");
  if (isBlocked || !isServedByAgent || !mayMessage(parseMandate(mandate.settings))) return;

  const [latest] = await listLatestMessages(tx, notice.conversationId, 1);
  if (latest?.body === notice.text) return; // Kalimat yang sama sudah menjadi yang terakhir dibaca pelanggan.
  await sendAgentMessage(tx, { ...notice, actor: "system" });
}
