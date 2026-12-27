import { asc, eq } from "drizzle-orm";
import { approvals, mandates, tenants } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { openDemoStore } from "../../domain/demo/store.ts";
import { listApprovals } from "../approvals/read.ts";
import { parseMandate } from "../policy/mandate.ts";
import { listConversations } from "../runtime/conversations.ts";
import { findMission } from "../runtime/missions.ts";
import { readCursor } from "../trace/stage.ts";
import { isLeftToOwner } from "./chats.ts";

const MINUTE_MS = 60_000;
// Jarak bertanya selama agen tidak bekerja. Tidak pernah berhenti, karena di konsol perubahan juga datang dari luar layar
// ini: pelanggan yang menulis, kabar pembayaran, atau tab lain.
const QUIET_CHECK_MS = 5_000;

export type Shell = NonNullable<Awaited<ReturnType<typeof readShell>>>;

// Yang tampil di semua layar konsol: tokonya, status agen, dan siapa saja yang menunggu pemilik. null bila tokonya
// sudah terhapus.
export async function readShell(tx: Tx, now = Date.now()) {
  const store = await openDemoStore(tx);
  if (!store) return null;
  const { mark } = await readMark(tx, now);
  const cards = await listApprovals(tx, new Date(now));
  const chats = await listConversations(tx, now);
  return {
    mark,
    store,
    agent: await readAgent(tx),
    pending: cards.filter(({ status }) => status === "pending").map(({ customerId, customerName, isQuestion, isProposal, card }) => ({ customerId, customerName, isQuestion, isProposal, card })),
    needsYou: chats.filter(isLeftToOwner).map(({ customerName, isTakenOver, isOnHold, unanswered }) => ({ customerName, awaitsReply: (isTakenOver || isOnHold) && unanswered.length > 0 })),
  };
}

// Kabar singkat untuk layar yang sedang terbuka: apakah isinya sudah berubah, dan kapan bertanya lagi.
// abandoned: percakapan yang ditinggal pekerjanya, di seluruh toko. null berarti misinya.
export async function readPulse(tx: Tx, now = Date.now()) {
  const [store] = await tx.select({ id: tenants.id }).from(tenants);
  if (!store) return null;
  const { cursor, mark } = await readMark(tx, now);
  const chats = await listConversations(tx, now);
  const mission = await findMission(tx, now);
  const isAgentBusy = mission?.status === "running" || chats.some(({ activity }) => activity === "working" || activity === "stopping");
  return {
    cursor,
    mark,
    askAgainMs: isAgentBusy ? 0 : QUIET_CHECK_MS,
    abandoned: [...chats.filter(({ isAbandoned }) => isAbandoned).map(({ id }) => id), ...(mission?.isAbandoned ? [null] : [])],
  };
}

// Penanda isi layar. Berganti bila ada yang berubah di toko, dan tiap kali sisa waktu sebuah kartu berkurang semenit.
async function readMark(tx: Tx, now: number) {
  const cursor = await readCursor(tx);
  const cards = await tx.select({ expiresAt: approvals.expiresAt }).from(approvals).where(eq(approvals.status, "pending")).orderBy(asc(approvals.expiresAt));
  const minutes = cards.map(({ expiresAt }) => Math.ceil((expiresAt.getTime() - now) / MINUTE_MS));
  return { cursor, mark: [cursor, ...minutes].join(".") };
}

async function readAgent(tx: Tx) {
  const [store] = await tx.select({ isPaused: tenants.agentPaused, blownBecause: tenants.pausedReason }).from(tenants);
  const [mandate] = await tx.select().from(mandates);
  if (!store || !mandate) throw new Error("Data toko tidak lengkap.");
  return { ...store, level: parseMandate(mandate.settings).autonomy_level };
}
