import { after } from "next/server";
import { findStoreOf, processInbox } from "@/agent/runtime/inbox";
import { workOnAll } from "@/agent/runtime/triggers";
import { withTenant } from "@/db/tenant";
import { saveEvent } from "@/domain/events/inbox";
import { biteshipWebhook, xenditWebhook, type WebhookReader } from "@/integrations/webhook";
import { readBody, refuse } from "@/lib/http";
import { logError } from "@/lib/logger";

export const maxDuration = 300;

const MAX_BYTES = 100_000; // Kabar yang sebenarnya hanya beberapa ribu.

const READERS = new Map<string, WebhookReader>([xenditWebhook, biteshipWebhook].map((reader) => [reader.provider, reader]));

// Kabar dari Xendit dan Biteship. Disimpan lalu langsung dijawab, karena pengirimnya hanya menunggu sebentar dan mengulang
// kabar yang tidak dijawab berhasil. Yang dipakai hanya nomor rujukannya (inbox.ts).
export async function POST(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const reader = READERS.get((await params).provider);
  if (!reader) return refuse(404, "Penyedia ini tidak dikenal.");
  if (!reader.isGenuine(request.headers)) return refuse(401, "Rahasia webhook tidak cocok.");

  const body = await readBody(request, MAX_BYTES);
  if (body === null) {
    logError("kabar terlalu besar", { provider: reader.provider }, new Error(`lebih dari ${MAX_BYTES} byte`));
    return refuse(413, "Kabarnya terlalu besar.");
  }
  const news = reader.read(body, request.headers);
  if (!news) return Response.json({ status: "dilewati" });
  const event = { provider: reader.provider, ...news };
  const tenantId = await findStoreOf(event);
  // Kabarnya bisa tiba lebih cepat daripada nomornya tercatat. Jawaban gagal membuat penyedianya mengirim lagi nanti.
  if (!tenantId) return refuse(404, "Nomor rujukan ini belum dikenal.");

  await withTenant(tenantId, (tx) => saveEvent(tx, tenantId, event));
  after(async () => workOnAll(tenantId, await processInbox(tenantId)));
  return Response.json({ status: "diterima" });
}
