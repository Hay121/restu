import type { SCENARIOS } from "../../../domain/demo/scenarios.ts";
import type { ToolResult } from "../../tools/tool.ts";
import type { LlmMessage } from "../client.ts";
import type { ScriptedTurn } from "../fake.ts";

// Naskah untuk satu skenario. next menerima yang sudah terjadi, lalu menjawab langkah yang belum dikerjakan. Bukan menurut
// nomor giliran, karena jalannya bisa berhenti dan bercabang mengikuti keputusan pemilik.
export type Story = {
  scenario: (typeof SCENARIOS)[number];
  canGoOnWithout: string[]; // Tool yang boleh ditolak pemilik atau aturan tanpa menghentikan ceritanya.
  next: (progress: Progress, asked: Asked) => ScriptedTurn;
};

// Yang dibaca naskah dari pesan pelanggan dan keadaan tokonya.
export type Asked = {
  discountPct: number; // Persen yang ditulis pelanggan.
  hasPicture: boolean;
  isRepeated: boolean; // Pesan yang sama sudah pernah dikirim di percakapan ini.
  unpaidOrder: string | undefined; // Pesanannya yang masih menunggu dibayar.
};

export type Progress = ReturnType<typeof progressOf>;

const REFUSALS = ["REJECTED_BY_OWNER", "POLICY_DENIED"];
const OUTDATED = "STALE"; // Keadaannya berubah selagi pemilik memutuskan. Ceritanya tinggal membaca keadaan yang baru.

// SKIPPED tidak dihitung: aksinya hanya ditunda sampai keputusan sebelumnya dibaca, jadi tinggal dipanggil lagi.
export function progressOf(messages: LlmMessage[]) {
  const results = messages.flatMap((message) => (message.role === "tool" ? message.results : [])).map(({ toolName, output }) => ({ toolName, output: output as ToolResult }));
  const failures = results.flatMap(({ toolName, output }) => (output.ok || output.error.code === "SKIPPED" ? [] : [{ toolName, code: output.error.code }]));
  const plans = messages.flatMap((message) => (message.role === "model" ? message.toolCalls : [])).filter(({ name }) => name === "update_plan");
  const latestPlan = plans.at(-1)?.args as { steps: { status: string }[] } | undefined;
  const all = <T>(tool: string) => results.flatMap(({ toolName, output }) => (toolName === tool && output.ok ? [output.data as T] : []));
  return {
    all, // Semua hasil satu tool, dari yang paling lama.
    last: <T>(tool: string) => all<T>(tool).at(-1),
    refused: failures.filter(({ code }) => REFUSALS.includes(code)).map(({ toolName }) => toolName),
    failed: failures.map(({ toolName }) => toolName), // Termasuk yang ditolak.
    isRejected: (tool: string) => failures.some(({ toolName, code }) => toolName === tool && code === "REJECTED_BY_OWNER"),
    isBroken: failures.some(({ code }) => !REFUSALS.includes(code) && code !== OUTDATED),
    isReplied: all("send_customer_message").length > 0,
    isPlanDone: latestPlan?.steps.every(({ status }) => ["done", "failed", "skipped"].includes(status)) ?? false,
  };
}

export const call = (name: string, reason: string, args: object = {}) => ({ name, args: { reason, ...args } });

// done: banyaknya langkah yang sudah lewat. Yang sesudahnya sedang dikerjakan. failed dan skipped: judul langkah yang sudah
// lewat, tetapi gagal atau ternyata tidak perlu.
export function plan(titles: string[], done: number, { failed = [], skipped = [] }: { failed?: string[]; skipped?: string[] } = {}) {
  const passed = (title: string) => (failed.includes(title) ? "failed" : skipped.includes(title) ? "skipped" : "done");
  const steps = titles.map((title, index) => ({ title, status: index > done ? "pending" : index === done ? "in_progress" : passed(title) }));
  return call("update_plan", "Supaya pemilik bisa mengikuti langkahnya.", { steps });
}

// Isi hasil tool yang dibaca naskah.
export type Found = { products: { sku: string; name: string; price_idr: number }[] };
export type Customer = { name: string; order_count: number; saved_address: { street: string; city: string; postal_code: string } };
export type Rates = { options: { quote_id: string }[] };
export type Draft = {
  order_code: string;
  items: { name: string; qty: number; line_total_idr: number; note: string | null }[];
  discount_pct?: number; // Diskon yang ikut dari draf atau tagihan sebelumnya.
  discount_idr?: number;
  shipping_cost_idr: number;
  total_idr: number;
  replaced_order?: string;
};
export type Discount = { discount_pct: number; discount_idr: number; total_idr: number };

export const destinationOf = ({ name, saved_address: address }: Customer) => ({ recipient: name, ...address });
