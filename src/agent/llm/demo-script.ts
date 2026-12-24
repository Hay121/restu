import { FIRST_SCENARIO } from "../../domain/demo/scenarios.ts";
import { formatRupiah } from "../../lib/money.ts";
import type { ToolResult } from "../tools/tool.ts";
import type { LlmClient, LlmMessage } from "./client.ts";
import { scriptedClient, type ScriptedTurn } from "./fake.ts";

export const SCRIPT_MODEL_ID = "naskah";

const OTHER_TEXT =
  "Demo ini sedang berjalan tanpa AI, jadi aku belum bisa menjawab pesan itu. " +
  `Yang bisa dicoba hanya teks cepat nomor ${FIRST_SCENARIO.number}, "${FIRST_SCENARIO.title}", sebagai ${FIRST_SCENARIO.customer}.`;
const FAILED_TEXT =
  "Maaf Kak, pesanannya belum bisa kuproses. Mungkin stok di toko demo ini sudah habis. Coba buat toko baru dari halaman depan.";

// Dipakai saat LLM_MODE=fake. Hanya memutar skenario 1, dengan angka dan kode dari hasil tool yang sebenarnya.
// Teks dan pelanggan lain dijawab jujur, supaya tidak ada pesanan yang dibuat padahal tidak diminta.
export const demoScript: LlmClient = scriptedClient(SCRIPT_MODEL_ID, ({ messages }) => {
  const question = messages.findLastIndex((message) => message.role === "user");
  const sinceQuestion = messages.slice(question + 1);
  const turnIndex = sinceQuestion.filter((message) => message.role === "model").length;

  const results = sinceQuestion.flatMap((message) => (message.role === "tool" ? message.results : []));
  if (results.some((result) => !(result.output as ToolResult).ok)) return reply(FAILED_TEXT, results);
  if (!isAboutSari(messages[0]) || !asksFirstScenario(messages[question])) return reply(OTHER_TEXT, results);

  const read = <T>(tool: string) => results.filter(({ toolName }) => toolName === tool).map(({ output }) => (output as { data: T }).data);
  return SCRIPT[turnIndex]?.(read) ?? { text: "Selesai." };
});

// Bentuk teksnya disusun prompts/context.ts. Teks cepatnya boleh didahului sapaan, asalkan ia yang terakhir.
const asksFirstScenario = (message: LlmMessage | undefined) =>
  message?.role === "user" && message.text.includes(`${FIRST_SCENARIO.text}</pesan_pelanggan>`);
const isAboutSari = (opening: LlmMessage | undefined) =>
  opening?.role === "user" && opening.text.includes(`<pelanggan>{"nama":"${FIRST_SCENARIO.customer}"`);

const call = (name: string, reason: string, args: object = {}) => ({ name, args: { reason, ...args } });

function reply(text: string, results: { toolName: string }[]): ScriptedTurn {
  if (results.some(({ toolName }) => toolName === "send_customer_message")) return { text: "Pelanggan sudah dibalas." };
  return { calls: [call("send_customer_message", "Pelanggan perlu tahu apa yang bisa dilakukan.", { text })] };
}

const PLAN = ["Cari produk yang diminta", "Cek ongkir ke Tebet", "Simpan draf pesanan", "Buat tagihan", "Kirim ringkasan dan tautan bayar"];

const plan = (done: number) =>
  call("update_plan", "Supaya pemilik bisa mengikuti langkahnya.", {
    steps: PLAN.map((title, index) => ({ title, status: index < done ? "done" : index === done ? "in_progress" : "pending" })),
  });

type Read = <T>(tool: string) => T[];
type Customer = { name: string; saved_address: { street: string; city: string; postal_code: string } };
type Draft = {
  order_code: string;
  items: { name: string; qty: number; line_total_idr: number; note: string | null }[];
  shipping_cost_idr: number;
  total_idr: number;
  replaced_order?: string;
};

function wantedItems(read: Read) {
  const [halimun, keripik] = read<{ products: { sku: string }[] }>("search_products").map(({ products }) => products[0]?.sku);
  return [
    { sku: halimun, qty: 2, note: "giling halus" },
    { sku: keripik, qty: 1 },
  ];
}

const SCRIPT: ((read: Read) => ScriptedTurn)[] = [
  () => ({
    calls: [
      plan(0),
      call("search_products", "Mencocokkan kopi yang disebut pelanggan dengan katalog.", { query: "halimun 200" }),
      call("search_products", "Mencocokkan camilan yang disebut pelanggan dengan katalog.", { query: "keripik talas" }),
      call("get_customer_context", "Pelanggan hanya menyebut kota, jadi alamat lengkapnya dicari di catatan."),
    ],
  }),
  (read) => ({
    calls: [
      call("check_shipping_rates", "Ongkir dibutuhkan untuk menghitung total.", { items: wantedItems(read), postal_code: "12810" }),
    ],
  }),
  (read) => {
    const [customer] = read<Customer>("get_customer_context");
    const [rates] = read<{ options: { quote_id: string }[] }>("check_shipping_rates");
    return {
      calls: [
        plan(2),
        call("upsert_draft_order", "Barang, tujuan, dan ongkirnya sudah jelas, jadi stoknya bisa diamankan.", {
          items: wantedItems(read),
          destination: { recipient: customer?.name, ...customer?.saved_address },
          shipping_quote_id: rates?.options[0]?.quote_id,
        }),
      ],
    };
  },
  (read) => {
    const [customer] = read<Customer>("get_customer_context");
    const [draft] = read<Draft>("upsert_draft_order");
    if (!customer || !draft) return { text: "Draf pesanan tidak ditemukan." };
    const goods = draft.items.map(({ qty, name, note, line_total_idr }) => `${qty} ${name}${note ? ` (${note})` : ""} ${formatRupiah(line_total_idr)}`);
    return {
      calls: [
        plan(3),
        call("create_payment_link", "Pesanan sudah lengkap dan nilainya di dalam batas otomatis.", { order_code: draft.order_code }),
        call("send_customer_message", "Pelanggan menunggu rincian dan tautan bayarnya.", {
          text: [
            "Halo Kak! Aku Restu, asisten AI toko ini. Pesanannya sudah kucatat ya:",
            ...goods,
            `Ongkir ${formatRupiah(draft.shipping_cost_idr)}, jadi totalnya ${formatRupiah(draft.total_idr)}.`,
            `Dikirim ke ${customer.saved_address.street}, ${customer.saved_address.city}.`,
            ...(draft.replaced_order ? [`Tagihan ${draft.replaced_order} yang lama sudah dibatalkan.`] : []),
          ].join("\n"),
          payment_link_for: draft.order_code,
        }),
      ],
    };
  },
  () => ({ calls: [plan(5)] }),
  (read) => {
    const [draft] = read<Draft>("upsert_draft_order");
    return { text: `Pesanan ${draft?.order_code} sebesar ${formatRupiah(draft?.total_idr ?? 0)} sudah ditagih.` };
  },
];
