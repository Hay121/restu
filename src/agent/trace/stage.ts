import { and, count, desc, eq, inArray, ne, type SQL } from "drizzle-orm";
import { agentRuns, agentSteps, auditLog, mandates, payments, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { listLatestMessages } from "../../domain/conversations/messages.ts";
import { findCustomer } from "../../domain/customers/find.ts";
import { listDoneSteps } from "../../domain/demo/guide.ts";
import { readStoreContents } from "../../domain/demo/store.ts";
import { listRecentOrders } from "../../domain/orders/find.ts";
import { listWaitingFollowUps } from "../../domain/orders/followup.ts";
import { NEXT_PARCEL_STEPS } from "../../domain/shipping/simulate.ts";
import { courierName } from "../../lib/courier.ts";
import { env } from "../../lib/env.ts";
import { formatClock, formatWib } from "../../lib/time.ts";
import { listApprovals } from "../approvals/read.ts";
import { parseMandate } from "../policy/mandate.ts";
import { listConversations } from "../runtime/conversations.ts";
import { findMission } from "../runtime/missions.ts";
import type { DemoStep } from "../runtime/simulate.ts";
import { collectSecrets } from "./mask.ts";
import { readTrace } from "./read.ts";
import { readStuckRun } from "./runs.ts";

const MESSAGES_SHOWN = 50;
const RUNS_SHOWN = 3;
const CHECK_MS = 5_000;

export type StageView = Awaited<ReturnType<typeof readStage>>["view"];

// Bertambah setiap kali ada yang berubah di toko ini: setiap aksi tulis masuk audit (INV-10), dan setiap
// langkah agen masuk agent_steps. Kedua tabel itu hanya bisa bertambah, jadi jumlah barisnya cukup sebagai penanda.
export async function readCursor(tx: Tx): Promise<number> {
  const [audits] = await tx.select({ total: count() }).from(auditLog);
  const [steps] = await tx.select({ total: count() }).from(agentSteps);
  return (audits?.total ?? 0) + (steps?.total ?? 0);
}

// Isi Panggung Demo untuk satu pelanggan. Dipakai halaman saat pertama dibuka dan /api/sync sesudahnya.
export async function readStage(tx: Tx, customerId: string) {
  const cursor = await readCursor(tx); // Dibaca paling awal: perubahan yang menyusul terlihat di pembacaan berikutnya.
  const customer = await findCustomer(tx, customerId);
  const conversations = await listConversations(tx);
  const opened = conversations.find((conversation) => conversation.customerId === customerId);
  const mission = await findMission(tx);
  const isAgentBusy = mission?.status === "running" || conversations.some(({ activity }) => activity === "working" || activity === "stopping");

  // Misi berlaku untuk seluruh toko, jadi tampil siapa pun pelanggan yang dibuka. Cukup yang terakhir: sisanya ada di konsol.
  const runs = [...(opened ? await listLatestRuns(tx, eq(agentRuns.conversationId, opened.id), RUNS_SHOWN) : []), ...(await listLatestRuns(tx, eq(agentRuns.scope, "mission"), 1))];
  // Yang sedang dikerjakan paling atas, lalu yang terakhir berubah: misi bisa mulai lebih dulu dan selesai belakangan, karena
  // sempat menunggu restu.
  runs.sort((one, other) => isRunning(other) - isRunning(one) || lastChange(other) - lastChange(one));
  const chat = opened ? await listLatestMessages(tx, opened.id, MESSAGES_SHOWN) : [];
  const recentOrders = await listRecentOrders(tx, customerId);
  const orders = await describeOrders(tx, recentOrders);
  const secrets = collectSecrets([customer, recentOrders]);
  const cards = await listApprovals(tx);
  const isAwaitingNews = cards.some(({ status }) => status === "pending") || orders.some(({ awaitsProvider }) => awaitsProvider);

  return {
    // Di seluruh toko, bukan hanya pada pelanggan yang sedang dibuka. null berarti misinya.
    abandoned: [...conversations.filter(({ isAbandoned }) => isAbandoned).map(({ id }) => id), ...(mission?.isAbandoned ? [null] : [])],
    view: {
      cursor,
      customerId,
      agent: await readAgent(tx),
      // Percakapan yang dibuka. null bila pelanggannya belum pernah menulis.
      conversation: opened ? { id: opened.id, isBlocked: opened.isBlocked, isTakenOver: opened.isTakenOver, unanswered: opened.unanswered, openTask: opened.openTask } : null,
      activity: opened?.activity ?? "idle",
      isMissionActive: mission !== null,
      // Pelanggan yang percakapannya sudah di tangan pemilik dan masih menunggu balasannya, di seluruh toko.
      awaitingReply: conversations
        .filter(({ isTakenOver, unanswered }) => isTakenOver && unanswered.length > 0)
        .map(({ customerId: id, customerName }) => ({ customerId: id, customerName })),
      // Kapan layar bertanya lagi. 0: langsung, dan jawabannya ditahan sampai ada kabar dari agen. Cukup sesekali selama yang
      // ditunggu keputusan pemilik, habisnya waktu, atau kabar dari penyedia asli. null: tidak ada yang ditunggu.
      askAgainMs: isAgentBusy ? 0 : isAwaitingNews ? CHECK_MS : null,
      approvals: cards,
      chat: chat.map(({ id, sender, body, picture, createdAt }) => ({ id, sender, text: body, picture, time: formatClock(createdAt) })),
      canAttachProof: env().FEATURE_TRANSFER_PROOF && orders.some(({ status }) => status === "awaiting_payment"), // Hanya gambar contoh buatan server.
      orders,
      runs: await Promise.all(runs.map((run) => readTrace(tx, run, secrets))),
      stuckRun: opened ? await readStuckRun(tx, opened, secrets) : null, // Yang dikabarkan selama percakapannya macet.
      guideDone: await listDoneSteps(tx), // Nomor langkah Panduan yang sudah terjadi.
      contents: await readStoreContents(tx),
    },
  };
}

type Run = typeof agentRuns.$inferSelect;
const isRunning = ({ status }: Run) => Number(status === "running");
const lastChange = ({ startedAt, finishedAt }: Run) => (finishedAt ?? startedAt).getTime();

async function readAgent(tx: Tx) {
  const [store] = await tx.select({ isPaused: tenants.agentPaused, blownBecause: tenants.pausedReason }).from(tenants);
  const [mandate] = await tx.select().from(mandates);
  if (!store || !mandate) throw new Error("Data toko tidak lengkap.");
  return { ...store, level: parseMandate(mandate.settings).autonomy_level };
}

// Peristiwa yang masih antre belum punya apa-apa untuk ditampilkan.
const listLatestRuns = (tx: Tx, wanted: SQL, limit: number) =>
  tx
    .select()
    .from(agentRuns)
    .where(and(wanted, ne(agentRuns.status, "queued")))
    .orderBy(desc(agentRuns.startedAt))
    .limit(limit);

async function describeOrders(tx: Tx, orders: Awaited<ReturnType<typeof listRecentOrders>>) {
  const bills = await tx
    .select({ orderId: payments.orderId, url: payments.url, provider: payments.provider })
    .from(payments)
    .where(and(inArray(payments.orderId, orders.map((order) => order.id)), eq(payments.status, "pending")));
  const followUps = await listWaitingFollowUps(tx, orders.map((order) => order.id));
  return orders.map(({ id, code, status, items, discountPct, discountIdr, shippingCostIdr, totalIdr, refund, shipping, shipment }) => {
    const bill = bills.find(({ orderId }) => orderId === id);
    const followUp = followUps.find(({ orderId }) => orderId === id);
    return {
      code,
      status,
      items: items.map(({ name, qty, note, unitPriceIdr }) => ({ name, qty, note, totalIdr: unitPriceIdr * qty })),
      discountPct,
      discountIdr,
      shippingCostIdr,
      totalIdr,
      refund: refund && { amountIdr: refund.amountIdr, goods: refund.items.map(({ qty, name }) => `${qty} ${name}`).join(", "), status: refund.status },
      delivery: shipping && `${courierName(shipping)} ke ${shipping.address.city} ${shipping.address.postalCode}`,
      shipment: shipment && { courier: courierName(shipment), waybill: shipment.waybill, isSimulated: shipment.provider === "mock" },
      payUrl: bill?.url ?? null,
      followUpAt: followUp ? formatWib(followUp.at) : null,
      demoSteps: [...demoStepsFor(bill, shipment), ...(followUp ? (["follow_up"] as const) : [])],
      // Penyedia asli mengabari lewat webhook, kadang beberapa detik sesudah pembelinya kembali dari halaman bayar.
      awaitsProvider: isElsewhere(bill) || (isElsewhere(shipment) && NEXT_PARCEL_STEPS[shipment.status].length > 0),
    };
  });
}

const isElsewhere = <Record extends { provider: string }>(record: Record | null | undefined): record is Record => record != null && record.provider !== "mock";

// Yang bisa dimainkan lewat tombol. Hanya untuk penyedia simulasi: pembayaran dan kurir sungguhan tidak bisa dipura-purakan.
function demoStepsFor(bill: { provider: string } | undefined, shipment: Awaited<ReturnType<typeof listRecentOrders>>[number]["shipment"]): DemoStep[] {
  if (bill?.provider === "mock") return ["pay"];
  if (shipment?.provider !== "mock") return [];
  return NEXT_PARCEL_STEPS[shipment.status].filter((step) => step !== "booked");
}
