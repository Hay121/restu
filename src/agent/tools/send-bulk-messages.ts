import { z } from "zod";
import type { ApprovalCard, BulkMessage, ORDER_STATUSES, Recipient } from "../../db/schema.ts";
import { BusinessError } from "../../domain/errors.ts";
import { contactProblem, messageAboutOrder, readContacts, type Contact } from "../../domain/orders/contacts.ts";
import { payLine } from "../../domain/payments/bill.ts";
import { countBulkMessages } from "../../domain/store/usage.ts";
import { formatRupiah } from "../../lib/money.ts";
import { formatAge } from "../../lib/time.ts";
import { outboundProblem, type Figures } from "../guards/outbound.ts";
import { bulkRule } from "../policy/rules.ts";
import { goodsLine } from "./card-lines.ts";
import { orderCode, reason } from "./inputs.ts";
import { STATUS_TEXT } from "./query-orders.ts";
import { defineTool } from "./tool.ts";

export const MAX_MESSAGES = 50;
const PROBLEMS_SHOWN = 5;
const NAMES_SHOWN = 3;

export const bulkMessage = z.object({
  order_code: orderCode,
  text: z.string().trim().min(1).max(600).describe("Pesan untuk pemesan itu saja. Nominalnya harus milik pesanan ini."),
  payment_link: z.boolean().describe("true supaya sistem menempelkan tautan bayar pesanan ini di akhir pesan."),
});

type Person = { order_code: string; customer: string };
export type BulkResult = { sent: Person[]; skipped: (Person & { reason: string })[] };

export const sendBulkMessages = defineTool({
  name: "send_bulk_messages",
  label: "Kirim pesan massal",
  description:
    "Mengirim satu pesan untuk tiap pesanan ke pemesannya, misalnya pengingat bayar. Selalu menunggu restu: pemilik membaca semuanya di satu kartu, " +
    "jadi kumpulkan semua pesannya dalam satu panggilan. Tulis nominal persis seperti di hasil tool, dan jangan menulis tautan.",
  input: z.object({ reason, messages: z.array(bulkMessage).min(1).max(MAX_MESSAGES) }),
  risk: "external_comm",
  scopes: ["mission"],
  source: "pesan",
  // Sebelum pemilik ditanya semuanya harus beres. Sesudah ia setuju, yang keadaannya berubah dilewati dan disebut di hasilnya,
  // dan kalimatnya sudah menjadi tanggung jawab pemilik.
  async load(tx, { messages }, { now, approvalId }) {
    const contacts = await readContacts(tx, messages.map(({ order_code: code }) => code));
    const problems = approvalId ? [] : messages.flatMap((message, index) => problemsOf(message, contacts, messages.slice(0, index)));
    if (problems.length > 0) {
      const shown = problems.slice(0, PROBLEMS_SHOWN).join(" ");
      const rest = problems.length > PROBLEMS_SHOWN ? ` Masih ada ${problems.length - PROBLEMS_SHOWN} lagi.` : "";
      throw new BusinessError("MESSAGE_REJECTED", `Belum ada yang dikirim. ${shown}${rest}`);
    }
    return { contacts, sentToday: await countBulkMessages(tx, now) };
  },
  rule: ({ input, facts, ctx }) => bulkRule(facts.sentToday + input.messages.length, ctx.mandate),
  card: ({ input: { messages }, facts: { contacts }, ctx }) => ({
    title: `Kirim ${messages.length} pesan ke pelanggan`,
    button: "Kirim",
    risk: "sedang",
    undo: "Pesan yang sudah terkirim tidak bisa ditarik.",
    impact: [],
    evidence: [],
    form: {
      field: "messages",
      value: messages,
      recipients: messages.flatMap(({ order_code: code }) => describeContact(contacts.get(code), ctx.now)),
    },
  }),
  async run(tx, { input: { messages }, facts: { contacts }, ctx: { tenantId, runId, approvalId, approvedCard } }): Promise<BulkResult> {
    const result: BulkResult = { sent: [], skipped: [] };
    const asked = recipientsOn(approvedCard);
    for (const message of messages) {
      const contact = contacts.get(message.order_code);
      if (!contact) throw new Error(`Pesanan ${message.order_code} tidak ada di toko ini.`);
      const person = { order_code: message.order_code, customer: contact.customerName };
      const problem = problemNow(message, contact) ?? whyOutdated(contact, asked.find(({ orderCode: code }) => code === message.order_code));
      if (problem) {
        result.skipped.push({ ...person, reason: problem });
        continue;
      }
      const link = message.payment_link && contact.payUrl ? [payLine(contact.payUrl)] : [];
      await messageAboutOrder(tx, { tenantId, runId, approvalId, contact, text: [message.text, ...link].join("\n\n") });
      result.sent.push(person);
    }
    // Disebut satu per satu: agen hanya tahu siapa yang ia minta, jadi tanpa ini semuanya ia laporkan terkirim.
    const removed = asked.filter(({ orderCode: code }) => !messages.some((message) => message.order_code === code));
    result.skipped.push(...removed.map(({ orderCode, customerName }) => ({ order_code: orderCode, customer: customerName, reason: "dikeluarkan pemilik dari daftar penerima" })));
    return result;
  },
  describe({ messages }, output) {
    if (!output) return `Mengirim ${messages.length} pesan ke pelanggan`;
    const names = output.sent.map(({ customer }) => customer);
    const done = names.length === 0 ? "Tidak ada pesan yang terkirim" : names.length > NAMES_SHOWN ? `${names.length} pesan terkirim` : `Pesan terkirim ke ${listNames(names)}`;
    return output.skipped.length > 0 ? `${done}, ${output.skipped.length} dilewati` : done;
  },
});

const list = new Intl.ListFormat("id-ID");
const listNames = (names: string[]) => list.format(names);

const NOT_PAYABLE: Partial<Record<(typeof ORDER_STATUSES)[number], string>> = {
  draft: "pesanannya belum ditagih",
  awaiting_payment: "tagihannya sudah ditutup",
  cancelled: "pesanannya sudah dibatalkan",
};

// Yang bisa berubah selama pemilik membaca kartunya: pelanggannya membayar, atau percakapannya diambil alih.
function problemNow({ payment_link: wantsLink }: BulkMessage, contact: Contact): string | null {
  const blocked = contactProblem(contact);
  if (blocked || !wantsLink || contact.payUrl) return blocked;
  return NOT_PAYABLE[contact.order.status] ?? "pesanannya sudah dibayar";
}

const recipientsOn = (card: ApprovalCard | null): Recipient[] => (card?.form?.field === "messages" ? card.form.recipients : []);

// Pesannya ditulis untuk keadaan saat itu, dan sistem tidak menebak maksud kalimatnya. Pesanan lunas yang lalu disiapkan atau
// dikirim masih wajar dikabari. Yang dilewati: yang tadinya belum dibayar, yang dananya kembali, dan yang isinya lain.
function whyOutdated({ order: { status, totalIdr } }: Contact, asked: Recipient | undefined): string | null {
  if (!asked) return null;
  const wasUnpaid = asked.status === "draft" || asked.status === "awaiting_payment";
  if (status !== asked.status && (wasUnpaid || status === "refunded")) {
    return `statusnya berubah jadi ${STATUS_TEXT[status]} sejak pesannya ditulis`;
  }
  return totalIdr === asked.totalIdr ? null : "isi pesanannya berubah sejak pesannya ditulis";
}

function problemsOf(message: BulkMessage, contacts: Map<string, Contact>, earlier: BulkMessage[]): string[] {
  const { order_code: code, text } = message;
  const contact = contacts.get(code);
  if (!contact) return [`${code}: tidak ada di toko ini.`];
  if (earlier.some((other) => other.order_code === code)) return [`${code}: disebut dua kali. Satu pesan untuk tiap pesanan.`];
  const problem = problemNow(message, contact);
  if (problem) return [`${code}: ${problem}. Keluarkan dari daftar, lalu sebut di laporanmu.`];
  const wrongText = outboundProblem(text, figuresOf(contact), { link: "payment_link" });
  return wrongText ? [`${code}: ${wrongText} Nominalnya harus milik pesanan ini.`] : [];
}

// Hanya angka milik pesanan itu sendiri, jadi total orang lain yang tertukar ketahuan.
const figuresOf = ({ order, items }: Contact): Figures => ({
  idr: [order.subtotalIdr, order.discountIdr, order.shippingCostIdr, order.totalIdr, ...items.flatMap(({ unitPriceIdr, qty }) => [unitPriceIdr, unitPriceIdr * qty])],
  pct: [order.discountPct],
});

// Kartunya dihitung lagi sesudah disetujui, tanpa penerima yang sudah dibuang pemilik.
function describeContact(contact: Contact | undefined, now: Date) {
  if (!contact) return [];
  const { order, items, customerName, lastMessagedAt } = contact;
  const goods = goodsLine(items.map(({ qty, name }) => ({ qty, name, note: null }))).after;
  const about = `${order.code}, ${goods}, ${formatRupiah(order.totalIdr)}, dipesan ${formatAge(order.createdAt, now)}`;
  const lastContact = lastMessagedAt && `Terakhir dihubungi ${formatAge(lastMessagedAt, now)}`;
  return [{ orderCode: order.code, customerName, about, lastContact, status: order.status, totalIdr: order.totalIdr }];
}
