import { and, desc, eq, ne } from "drizzle-orm";
import { agentRuns, messages } from "../../db/schema.ts";
import type { Tx } from "../../db/tenant.ts";
import { listLatestMessages } from "../../domain/conversations/messages.ts";
import { findCustomer } from "../../domain/customers/find.ts";
import { listRecentOrders } from "../../domain/orders/find.ts";
import { formatClock } from "../../lib/time.ts";
import { listConversations } from "../runtime/conversations.ts";
import { collectSecrets } from "../trace/mask.ts";
import { readTrace, type ToolEvent, type Trace } from "../trace/read.ts";
import { readStuckRun } from "../trace/runs.ts";

const MESSAGES_SHOWN = 50;
const RUNS_SHOWN = 10;

type Conversation = Awaited<ReturnType<typeof listConversations>>[number];
type Message = Awaited<ReturnType<typeof listLatestMessages>>[number];
type Step = Pick<ToolEvent, "id" | "label"> & {
  decision: Pick<NonNullable<ToolEvent["decision"]>, "kind"> | null;
  approval: Pick<NonNullable<ToolEvent["approval"]>, "status" | "isQuestion"> | null;
};
type Bubble = Pick<Message, "id" | "sender" | "picture"> & { text: string; time: string };
type Entry = ({ kind: "message" } & Bubble) | { kind: "steps"; runId: string; steps: Step[] };
export type ChatRow = Awaited<ReturnType<typeof listChats>>[number];
export type ChatView = NonNullable<Awaited<ReturnType<typeof readChat>>>;

// Percakapan yang harus diurus pemilik: dipegangnya sendiri dan masih ada yang ditunggu, ditahan karena Restu dijeda, atau
// Restu berhenti sebelum selesai.
export const isLeftToOwner = ({ isTakenOver, isOnHold, unanswered, openTask, activity }: Conversation) =>
  (isTakenOver && (unanswered.length > 0 || openTask !== null)) || isOnHold || activity === "stuck";

// Semua percakapan dengan pesan terakhirnya. Yang menunggu pemilik di atas, lalu yang terbaru.
export async function listChats(tx: Tx, now = Date.now()) {
  const newest = await tx
    .selectDistinctOn([messages.conversationId], { conversationId: messages.conversationId, sender: messages.sender, text: messages.body, at: messages.createdAt })
    .from(messages)
    .orderBy(messages.conversationId, desc(messages.createdAt), desc(messages.id));
  const chats = (await listConversations(tx, now)).flatMap((chat) => {
    const latest = newest.find(({ conversationId }) => conversationId === chat.id);
    return latest ? [{ ...chat, needsYou: chat.activity === "waiting" || isLeftToOwner(chat), latest }] : [];
  });
  return chats.sort((a, b) => Number(b.needsYou) - Number(a.needsYou) || b.latest.at.getTime() - a.latest.at.getTime());
}

// Satu percakapan untuk dibaca pemilik: pesannya, langkah agen di antaranya, dan pesanan pelanggannya. null bila tidak ada
// di toko ini.
export async function readChat(tx: Tx, conversationId: string, now = Date.now()) {
  const chat = (await listConversations(tx, now)).find(({ id }) => id === conversationId);
  if (!chat) return null;
  const customer = await findCustomer(tx, chat.customerId);
  const orders = await listRecentOrders(tx, chat.customerId);
  const shown = await listLatestMessages(tx, conversationId, MESSAGES_SHOWN);
  // Peristiwa yang masih antre belum punya langkah.
  const hasStarted = and(eq(agentRuns.conversationId, conversationId), ne(agentRuns.status, "queued"));
  const runs = await tx.select().from(agentRuns).where(hasStarted).orderBy(desc(agentRuns.startedAt)).limit(RUNS_SHOWN);
  const secrets = collectSecrets([customer, orders]);
  const traces = await Promise.all(runs.map((run) => readTrace(tx, run, secrets)));
  return {
    ...chat,
    customer: { name: customer.displayName, orderCount: customer.orderCount, totalSpentIdr: customer.totalSpentIdr },
    orders: orders.map(({ code, status, totalIdr }) => ({ code, status, totalIdr })),
    newsRun: chat.activity === "stuck" ? await readStuckRun(tx, chat, secrets) : (traces[0] ?? null), // Yang dikabarkan di atas percakapannya.
    timeline: timelineOf(shown, traces),
  };
}

// Pesan dan langkah agen menurut waktunya. Langkah yang berurutan dari satu run dikumpulkan, karena semuanya menuju
// Jejak yang sama.
function timelineOf(shown: Message[], traces: Trace[]): Entry[] {
  const oldest = shown[0]?.createdAt.toISOString() ?? "";
  const bubbles = shown.map(({ id, sender, body, picture, createdAt }) => ({
    at: createdAt.toISOString(),
    entry: { kind: "message" as const, id, sender, text: body, picture, time: formatClock(createdAt) },
  }));
  const steps = traces.flatMap(({ id: runId, events }) =>
    events.flatMap((event) => {
      if (event.kind !== "tool" || event.at < oldest || !isWorthShowing(event)) return [];
      const { id, at, label, decision, approval } = event;
      return { at, entry: { kind: "steps" as const, runId, steps: [{ id, label, decision, approval }] } };
    }),
  );
  const timeline: Entry[] = [];
  for (const { entry } of [...bubbles, ...steps].sort((a, b) => a.at.localeCompare(b.at))) {
    const previous = timeline.at(-1);
    if (entry.kind === "steps" && previous?.kind === "steps" && previous.runId === entry.runId) previous.steps.push(...entry.steps);
    else timeline.push(entry);
  }
  return timeline;
}

// Rencana ada di Jejak, dan pesan yang terkirim sudah tampil sebagai gelembungnya sendiri. Yang ditolak sebelum mesin
// kebijakan ditanya, misalnya karena isiannya salah, tidak pernah menjadi aksi; sebabnya ada di Jejak.
const isWorthShowing = ({ name, state, decision, approval }: ToolEvent) =>
  name !== "update_plan" && !(name === "send_customer_message" && state === "done") && (decision ?? approval) !== null;
