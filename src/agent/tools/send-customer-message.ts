import { z } from "zod";
import { listLatestMessages, readRecipient, sendAgentMessage } from "../../domain/conversations/messages.ts";
import { BusinessError } from "../../domain/errors.ts";
import { findCustomerOrder } from "../../domain/orders/find.ts";
import { requireOpenBill } from "../../domain/payments/bill.ts";
import { countMessages } from "../../domain/store/usage.ts";
import { env } from "../../lib/env.ts";
import { outboundProblem } from "../guards/outbound.ts";
import { messageRule } from "../policy/rules.ts";
import { orderCode, reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

// note hanya ada bila pesannya tidak dikirim lagi karena kembar dengan pesan terakhir.
export type MessageResult = { sent: true; payment_link_attached: boolean; note?: string };

const textFor = ({ text }: { text: string }, payUrl: string | null) => (payUrl ? `${text}\n\nBayar di sini: ${payUrl}` : text);

export const sendCustomerMessage = defineTool({
  name: "send_customer_message",
  label: "Kirim pesan",
  description:
    "Mengirim satu pesan ke pelanggan yang sedang dilayani. Ini satu-satunya cara berbicara dengannya; teks jawabanmu sendiri hanya dibaca pemilik. " +
    "Tulis nominal dan persen persis seperti di hasil tool, dan jangan menulis tautan.",
  input: z.object({
    reason,
    text: z.string().trim().min(1).max(600),
    payment_link_for: orderCode
      .optional()
      .describe("Kode pesanan yang sudah ditagih. Sistem menempelkan tautan bayarnya di akhir pesan."),
  }),
  risk: "external_comm",
  scopes: ["customer", "event"],
  source: "pesan",
  // Isinya diperiksa di sini, sebelum pemilik ditanya. Pesan yang memuat angka karangan tidak pernah menjadi kartu.
  async load(tx, { text, payment_link_for: code }, { conversationId, customerId, knownFigures }) {
    const problem = outboundProblem(text, knownFigures);
    if (problem) throw new BusinessError("MESSAGE_REJECTED", problem);
    const bill = code ? await requireOpenBill(tx, await findCustomerOrder(tx, { code, customerId })) : null;
    const payUrl = bill && new URL(bill.url, env().APP_URL).href; // Tagihan simulasi hanya menyimpan path-nya.
    return { ...(await readRecipient(tx, conversationId)), payUrl };
  },
  rule: ({ facts: recipient, ctx }) => messageRule({ ...recipient, now: ctx.now }, ctx.mandate),
  usage: async (tx, { ctx: { now, conversationId } }) => ({
    fuse: "agent_messages_per_conversation_per_hour",
    total: (await countMessages(tx, now, conversationId)) + 1,
  }),
  card: ({ input, facts }) => ({
    title: "Kirim pesan ke pelanggan",
    button: "Kirim pesan ini",
    risk: "sedang",
    undo: "Pesan yang sudah terkirim tidak bisa ditarik.",
    impact: [{ label: "Isi pesan", after: textFor(input, facts.payUrl) }],
    evidence: [],
    form: null,
  }),
  async run(tx, { input, facts: { payUrl }, ctx: { tenantId, runId, conversationId } }): Promise<MessageResult> {
    const text = textFor(input, payUrl);
    const result = { sent: true, payment_link_attached: payUrl !== null } as const;
    const [latest] = await listLatestMessages(tx, conversationId, 1);
    if (latest?.sender === "agent" && latest.body === text) {
      return { ...result, note: "Pesan yang sama persis sudah terkirim sebelum ini, jadi tidak dikirim lagi." };
    }
    await sendAgentMessage(tx, { tenantId, conversationId, runId, text });
    return result;
  },
  describe: ({ payment_link_for }, output) => {
    if (output?.note) return "Pesan yang sama sudah terkirim, jadi tidak diulang";
    return payment_link_for ? `Mengirim pesan beserta tautan bayar ${payment_link_for}` : "Mengirim balasan ke pelanggan";
  },
});
