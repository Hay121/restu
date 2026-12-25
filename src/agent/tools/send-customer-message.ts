import { z } from "zod";
import { listLatestMessages, readLastActivity, readRecipient, sendAgentMessage } from "../../domain/conversations/messages.ts";
import { BusinessError } from "../../domain/errors.ts";
import { findOrder } from "../../domain/orders/find.ts";
import { requireOpenBill } from "../../domain/payments/bill.ts";
import { markAnnounced, requireShipment, trackingLine } from "../../domain/shipping/shipment.ts";
import { countMessages } from "../../domain/store/usage.ts";
import { env } from "../../lib/env.ts";
import { outboundProblem } from "../guards/outbound.ts";
import { messageRule } from "../policy/rules.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf, servedBy } from "./tool.ts";

// note hanya ada bila pesannya tidak dikirim lagi karena kembar dengan pesan terakhir.
export type MessageResult = { sent: true; payment_link_attached: boolean; tracking_attached?: true; note?: string };

type Attachments = { payUrl: string | null; shipment: Parameters<typeof trackingLine>[0] | null };
const textFor = ({ text }: { text: string }, { payUrl, shipment }: Attachments) =>
  [text, ...(shipment ? [trackingLine(shipment)] : []), ...(payUrl ? [`Bayar di sini: ${payUrl}`] : [])].join("\n\n");

export const sendCustomerMessage = defineTool({
  name: "send_customer_message",
  label: "Kirim pesan",
  description:
    "Mengirim satu pesan ke pelanggan yang sedang dilayani. Ini satu-satunya cara berbicara dengannya; teks jawabanmu sendiri hanya dibaca pemilik. " +
    "Tulis nominal dan persen persis seperti di hasil tool, dan jangan menulis tautan atau nomor resi.",
  input: z.object({
    reason,
    text: z.string().trim().min(1).max(600),
    payment_link_for: orderCode
      .optional()
      .describe("Kode pesanan yang sudah ditagih. Sistem menempelkan tautan bayarnya di akhir pesan."),
    tracking_for: orderCode
      .optional()
      .describe("Kode pesanan yang kurirnya sudah dipesan. Sistem menempelkan kurir dan nomor resinya di akhir pesan."),
  }),
  risk: "external_comm",
  scopes: ["customer", "event"],
  source: "pesan",
  // Isinya diperiksa di sini, sebelum pemilik ditanya. Pesan yang memuat angka karangan tidak pernah menjadi kartu.
  async load(tx, { text, payment_link_for: billed, tracking_for: shipped }, ctx) {
    const problem = outboundProblem(text, ctx.knownFigures);
    if (problem) throw new BusinessError("MESSAGE_REJECTED", problem);
    const bill = billed ? await requireOpenBill(tx, await findOrder(tx, billed, reachOf(ctx))) : null;
    const payUrl = bill && new URL(bill.url, env().APP_URL).href; // Tagihan simulasi hanya menyimpan path-nya.
    const shipment = shipped ? await requireShipment(tx, await findOrder(tx, shipped, reachOf(ctx))) : null;
    const { conversationId } = servedBy(ctx);
    const { isBlocked } = await readRecipient(tx, conversationId);
    return { isBlocked, lastActiveAt: await readLastActivity(tx, conversationId), payUrl, shipment };
  },
  rule: ({ facts: { isBlocked, lastActiveAt }, ctx }) => messageRule({ isBlocked, lastActiveAt, now: ctx.now }, ctx.mandate),
  usage: async (tx, { ctx }) => ({
    fuse: "agent_messages_per_conversation_per_hour",
    total: (await countMessages(tx, ctx.now, servedBy(ctx).conversationId)) + 1,
  }),
  card: ({ input, facts }) => ({
    title: "Kirim pesan ke pelanggan",
    button: "Kirim pesan ini",
    risk: "sedang",
    undo: "Pesan yang sudah terkirim tidak bisa ditarik.",
    impact: [{ label: "Isi pesan", after: textFor(input, facts) }],
    evidence: [],
    form: null,
  }),
  async run(tx, { input, facts: { payUrl, shipment }, ctx }): Promise<MessageResult> {
    const { tenantId, runId } = ctx;
    const { conversationId } = servedBy(ctx);
    const text = textFor(input, { payUrl, shipment });
    const result: MessageResult = { sent: true, payment_link_attached: payUrl !== null, ...(shipment && { tracking_attached: true as const }) };
    if (shipment) await markAnnounced(tx, shipment.id);
    const [latest] = await listLatestMessages(tx, conversationId, 1);
    if (latest?.sender === "agent" && latest.body === text) {
      return { ...result, note: "Pesan yang sama persis sudah terkirim sebelum ini, jadi tidak dikirim lagi." };
    }
    await sendAgentMessage(tx, { tenantId, conversationId, runId, text });
    return result;
  },
  describe: ({ payment_link_for: billed, tracking_for: shipped }, output) => {
    if (output?.note) return "Pesan yang sama sudah terkirim, jadi tidak diulang";
    if (shipped) return `Mengabarkan kurir dan nomor resi ${shipped}`;
    return billed ? `Mengirim pesan beserta tautan bayar ${billed}` : "Mengirim balasan ke pelanggan";
  },
});
