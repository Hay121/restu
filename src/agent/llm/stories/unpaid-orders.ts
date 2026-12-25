import { formatRupiah } from "../../../lib/money.ts";
import type { PaymentStatus } from "../../tools/check-payment-status.ts";
import type { FoundOrders } from "../../tools/query-orders.ts";
import type { BulkResult } from "../../tools/send-bulk-messages.ts";
import type { ScriptedTurn } from "../fake.ts";
import { call, plan, type Progress } from "./story.ts";

type Order = FoundOrders["orders"][number];
type Reasons = { order: Order; reason: string }[];

const SEARCH = "Cari pesanan yang belum dibayar";
const CHECK = "Pastikan pembayarannya satu per satu";
const COMPOSE = "Susun pengingatnya";
const ASK = "Minta restu untuk mengirim";
const SEND = "Kirim pengingatnya";
const RECHECK = "Jadwalkan pemeriksaan ulang";
const STEPS = [SEARCH, CHECK, COMPOSE, ASK, SEND, RECHECK, "Laporkan hasilnya"];
const REMIND_AFTER_HOURS = 24;

// Skenario 5: menagih semua yang belum dibayar lebih dari sekian jam. Yang ternyata sudah membayar tidak ditagih, dan
// pengingatnya baru terkirim sesudah pemilik membaca semuanya di satu kartu.
export function billUnpaid({ last, all, failed, isRejected, isPlanDone }: Progress, hours: number): ScriptedTurn {
  const found = last<FoundOrders>("query_orders");
  if (!found && failed.includes("query_orders")) return { text: "Daftar pesanannya belum bisa dibaca, jadi belum ada yang ditagih. Coba kirim lagi perintahmu." };
  if (!found) {
    const wanted = { status: ["awaiting_payment"], older_than_hours: hours };
    return { calls: [plan(STEPS, 0), call("query_orders", `Mencari tagihan yang belum dibayar lebih dari ${hours} jam.`, wanted)] };
  }

  const untouchable = found.orders.flatMap((order) => reasonToSkip(order) ?? []);
  const wanted = found.orders.filter((order) => !untouchable.some((skipped) => skipped.order === order));
  const checks = all<PaymentStatus>("check_payment_status");
  if (wanted.length > 0 && checks.length === 0 && !failed.includes("check_payment_status")) {
    const check = ({ order_code }: Order) => call("check_payment_status", "Yang ternyata sudah membayar tidak boleh ditagih.", { order_code });
    return { calls: [plan(STEPS, 1), ...wanted.map(check)] };
  }

  const stateOf = ({ order_code: code }: Order) => checks.find((check) => check.order_code === code)?.payment;
  const unpaid = wanted.filter((order) => stateOf(order) === "pending");
  const outcome = last<BulkResult>("send_bulk_messages");
  const isSettled = outcome !== undefined || failed.includes("send_bulk_messages");
  if (unpaid.length > 0 && !isSettled) {
    const messages = unpaid.map((order) => ({ order_code: order.order_code, text: reminderFor(order), payment_link: true }));
    return { calls: [plan(STEPS, 3), call("send_bulk_messages", `${unpaid.length} pesanan sudah dipastikan belum dibayar.`, { messages })] };
  }

  const reminded = outcome?.sent ?? [];
  const scheduled = all<{ due_at: string }>("schedule_followup");
  if (reminded.length > 0 && scheduled.length === 0 && !failed.includes("schedule_followup")) {
    const again = { hours: REMIND_AFTER_HOURS, note: "Pengingat bayar sudah dikirim lewat misi tagih. Periksa apakah sudah dibayar." };
    const recheck = ({ order_code }: { order_code: string }) => call("schedule_followup", "Supaya yang belum juga membayar tidak terlupa.", { order_code, ...again });
    return { calls: [plan(STEPS, STEPS.indexOf(RECHECK)), ...reminded.map(recheck)] };
  }

  if (!isPlanDone) {
    const unsent = found.orders.length === 0 ? [CHECK, COMPOSE, ASK, SEND] : unpaid.length === 0 ? [COMPOSE, ASK, SEND] : outcome ? [] : [SEND];
    const unneeded = scheduled.length > 0 ? unsent : [...unsent, RECHECK];
    return { calls: [plan(STEPS, STEPS.length, { skipped: unneeded })] };
  }
  const skipped = [...untouchable, ...wanted.flatMap((order) => reasonAfterCheck(order, stateOf(order)))];
  return { text: reportOf({ found, hours, unpaid, skipped, outcome, isRejected: isRejected("send_bulk_messages"), checkedAgainAt: scheduled[0]?.due_at }) };
}

function reasonToSkip(order: Order): Reasons | null {
  const { cannot_message: problem, last_messaged_hours_ago: hours } = order;
  if (problem) return [{ order, reason: problem }];
  if (hours === undefined || hours >= REMIND_AFTER_HOURS) return null;
  return [{ order, reason: hours === 0 ? "baru saja dihubungi" : `sudah dihubungi ${hours} jam lalu` }];
}

const CHECKED: Partial<Record<PaymentStatus["payment"], string>> = {
  paid: "ternyata sudah membayar",
  expired: "tagihannya sudah kedaluwarsa",
  cancelled: "pesanannya sudah dibatalkan",
  unbilled: "belum ditagih",
};
function reasonAfterCheck(order: Order, state: PaymentStatus["payment"] | undefined): Reasons {
  if (state === "pending") return [];
  return [{ order, reason: (state && CHECKED[state]) ?? "pembayarannya belum bisa dipastikan" }];
}

type Report = { found: FoundOrders; hours: number; unpaid: Order[]; skipped: Reasons; outcome: BulkResult | undefined; isRejected: boolean; checkedAgainAt: string | undefined };

function reportOf({ found, hours, unpaid, skipped, outcome, isRejected, checkedAgainAt }: Report): string {
  const unsent = outcome?.skipped.map(({ customer, order_code: code, reason }) => `${customer} (${code}) ${reason}`) ?? [];
  const mentioned = [...(outcome?.sent ?? []), ...(outcome?.skipped ?? [])].map(({ order_code: code }) => code);
  const removed = outcome ? unpaid.filter(({ order_code: code }) => !mentioned.includes(code)) : [];
  const passed = [...skipped.map(({ order, reason }) => `${nameOf(order)} ${reason}`), ...unsent, ...removed.map((order) => `${nameOf(order)} kamu keluarkan dari daftar`)];
  return [
    headline(),
    ...(checkedAgainAt ? [`Pembayarannya kuperiksa lagi ${checkedAgainAt}.`] : []),
    ...(passed.length > 0 ? [`Yang dilewati: ${list(passed)}.`] : []),
    ...(found.remaining > 0 ? [`Masih ada ${found.remaining} pesanan lain yang belum kuperiksa.`] : []),
  ].join(" ");

  function headline(): string {
    if (found.orders.length === 0) return `Tidak ada yang perlu ditagih. Tidak ada pesanan yang belum dibayar lebih dari ${hours} jam.`;
    if (unpaid.length === 0) return "Tidak ada yang perlu ditagih.";
    if (outcome && outcome.sent.length === 0) return "Tidak ada pengingat yang terkirim.";
    if (outcome) return `Pengingat bayar terkirim ke ${list(outcome.sent.map(({ customer, order_code: code }) => `${customer} (${code})`))}.`;
    const waiting = `Yang belum dibayar: ${list(unpaid.map((order) => `${nameOf(order)} ${formatRupiah(order.total_idr)}`))}.`;
    return `${isRejected ? "Pengingatnya tidak kukirim, sesuai keputusanmu." : "Pengingatnya belum bisa dikirim."} ${waiting}`;
  }
}

const nameOf = ({ customer, order_code: code }: Order) => `${customer} (${code})`;
const listing = new Intl.ListFormat("id-ID");
const list = (parts: string[]) => listing.format(parts);

const reminderFor = ({ customer, order_code: code, goods, total_idr: total }: Order) =>
  `Halo ${addressed(customer)}! Aku Restu, asisten AI toko ini. Pesanan ${code} belum dibayar: ${goods}, totalnya ${formatRupiah(total)}. ` +
  "Kalau masih jadi, bisa dibayar lewat tautan di bawah, ya. Kalau batal, kabari saja di sini.";

// "Bu Ratna" sudah berisi sapaan, sedangkan "Fajar Nugroho" belum.
const HAS_TITLE = /^(Bu|Ibu|Pak|Bapak|Mbak|Mas|Kak|Bang)\s/;
const addressed = (name: string) => (HAS_TITLE.test(name) ? name : `Kak ${name.split(" ")[0]}`);
