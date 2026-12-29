import { z } from "zod";
import { listLatestMessages, readLastActivity, readRecipient, sendAgentMessage } from "../../domain/conversations/messages.ts";
import { requireReceipt } from "../../domain/files/receipt.ts";
import { receiptLine } from "../../domain/files/receipt-link.ts";
import { findOrder } from "../../domain/orders/find.ts";
import { payLine, requireOpenBill } from "../../domain/payments/bill.ts";
import { markAnnounced, requireShipment, trackingLine, type Shipment } from "../../domain/shipping/shipment.ts";
import { countMessages } from "../../domain/store/usage.ts";
import { formatRupiah } from "../../lib/money.ts";
import { outboundProblem } from "../guards/outbound.ts";
import { messageRule } from "../policy/rules.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool, reachOf, servedBy } from "./tool.ts";

// note hanya ada bila pesannya tidak dikirim lagi karena kembar dengan pesan terakhir.
export type MessageResult = { sent: true; payment_link_attached: boolean; tracking_attached?: true; receipt_attached?: true; note?: string };

type Receipt = Awaited<ReturnType<typeof requireReceipt>>;
type Bill = { url: string; amountIdr: number };
type Letter = { bill: Bill | null; shipment: Shipment | null; receipt: Receipt | null; isBlocked: boolean; lastActiveAt: Date | null };
const textFor = ({ text }: { text: string }, { bill, shipment, receipt }: Letter) =>
  [text, ...(shipment ? [trackingLine(shipment)] : []), ...(receipt ? [receiptLine(receipt)] : []), ...(bill ? [askToPay(text, bill)] : [])].join("\n\n");

// Pelanggan selalu tahu berapa yang harus dibayar. Bila agen lupa menyebut totalnya, sistem yang menuliskannya.
function askToPay(text: string, { url, amountIdr }: Bill): string {
  const total = formatRupiah(amountIdr);
  return text.includes(total) ? payLine(url) : `Total: ${total}\n${payLine(url)}`;
}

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
    receipt_for: orderCode
      .optional()
      .describe("Kode pesanan yang kuitansinya sudah dibuat. Sistem menempelkan tautan kuitansinya di akhir pesan."),
  }),
  risk: "external_comm",
  scopes: ["customer", "event"],
  source: "pesan",
  async load(tx, { text, payment_link_for: billed, tracking_for: shipped, receipt_for: receipted }, ctx): Promise<Letter | { problem: string }> {
    const problem = outboundProblem(text, ctx.knownFigures);
    if (problem) return { problem };
    const bill = billed ? await requireOpenBill(tx, await findOrder(tx, billed, reachOf(ctx))) : null;
    const shipment = shipped ? await requireShipment(tx, await findOrder(tx, shipped, reachOf(ctx)), reachOf(ctx)) : null;
    const receipt = receipted ? await requireReceipt(tx, await findOrder(tx, receipted, reachOf(ctx))) : null;
    const { conversationId } = servedBy(ctx);
    const { isBlocked } = await readRecipient(tx, conversationId);
    return { isBlocked, lastActiveAt: await readLastActivity(tx, conversationId), bill, shipment, receipt };
  },
  // Isinya diperiksa sebelum pemilik ditanya. Pesan yang memuat angka karangan tidak pernah menjadi kartu (INV-01).
  rule({ facts, ctx }) {
    if ("problem" in facts) return { kind: "DENY", ruleId: "PESAN-KELUAR", reason: facts.problem };
    return messageRule({ ...facts, now: ctx.now }, ctx.mandate);
  },
  usage: async (tx, { ctx }) => ({
    fuse: "agent_messages_per_conversation_per_hour",
    total: (await countMessages(tx, ctx.now, servedBy(ctx).conversationId)) + 1,
  }),
  card: ({ input, facts }) => ({
    title: "Kirim pesan ke pelanggan",
    button: "Kirim pesan ini",
    risk: "sedang",
    undo: "Pesan yang sudah terkirim tidak bisa ditarik.",
    impact: [{ label: "Isi pesan", after: textFor(input, allowed(facts)) }],
    evidence: [],
    form: null,
  }),
  async run(tx, { input, facts, ctx }): Promise<MessageResult> {
    const { tenantId, runId, approvalId } = ctx;
    const letter = allowed(facts);
    const { bill, shipment, receipt } = letter;
    const { conversationId } = servedBy(ctx);
    const text = textFor(input, letter);
    const result: MessageResult = {
      sent: true,
      payment_link_attached: bill !== null,
      ...(shipment && { tracking_attached: true as const }),
      ...(receipt && { receipt_attached: true as const }),
    };
    if (shipment) await markAnnounced(tx, shipment.id);
    const [latest] = await listLatestMessages(tx, conversationId, 1);
    if (latest?.sender === "agent" && latest.body === text) {
      return { ...result, note: "Pesan yang sama persis sudah terkirim sebelum ini, jadi tidak dikirim lagi." };
    }
    await sendAgentMessage(tx, { tenantId, conversationId, runId, text, approvalId });
    return result;
  },
  describe: ({ payment_link_for: billed, tracking_for: shipped, receipt_for: receipted }, output) => {
    if (output?.note) return "Pesan yang sama sudah terkirim, jadi tidak diulang";
    if (shipped) return `Mengabarkan kurir dan nomor resi ${shipped}${receipted ? ", beserta kuitansinya" : ""}`;
    if (receipted) return `Mengirim kuitansi ${receipted}`;
    return billed ? `Mengirim pesan beserta tautan bayar ${billed}` : "Mengirim balasan ke pelanggan";
  },
});

// rule sudah melarang yang isinya bermasalah, jadi langkah sesudahnya selalu mendapat pesan yang boleh dikirim.
function allowed(facts: Letter | { problem: string }): Letter {
  if ("problem" in facts) throw new Error(facts.problem);
  return facts;
}
