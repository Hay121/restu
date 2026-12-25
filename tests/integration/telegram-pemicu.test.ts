import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { syncTelegram } from "@/agent/runtime/telegram";
import { workOn } from "@/agent/runtime/triggers";
import { POST as pause } from "@/app/api/agent/pause/route";
import { POST as decideRoute } from "@/app/api/approvals/[id]/decide/route";
import { POST as takeover } from "@/app/api/conversations/[id]/takeover/route";
import { agentRuns, conversations, customers } from "@/db/schema";
import * as logger from "@/lib/logger";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { networkError } from "../unit/penyedia-tiruan";
import { call, freshStore, script } from "./agent-helpers";
import { askForDiscount, fakeTelegram, linkAccount, setTelegram } from "./telegram-tiruan";

// after() hanya ada di dalam server Next.js, jadi pekerjaannya dikumpulkan, lalu dijalankan tesnya sendiri.
const scheduled = vi.hoisted(() => vi.fn<(run: () => Promise<unknown>) => void>());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: scheduled }));

const store = freshStore();
const { storeId, inStore, say, readApprovals } = store;
let telegram: ReturnType<typeof fakeTelegram>;
beforeEach(async () => {
  scheduled.mockReset();
  telegram = fakeTelegram();
  await linkAccount(storeId());
  return () => vi.unstubAllGlobals();
});

const ask = async () => {
  const { conversationId } = await say("Boleh bayar di tempat?");
  await workOn({ tenantId: storeId(), conversationId }, { llm: script({ calls: [call("ask_owner", { question: "Boleh bayar di tempat?" })] }) });
};
const readRuns = () => inStore((tx) => tx.select({ status: agentRuns.status }).from(agentRuns));

it("kartu baru langsung dikirim begitu agennya berhenti untuk menunggu", async () => {
  await ask();
  expect(telegram.messages).toMatchObject([{ text: expect.stringContaining("Boleh bayar di tempat?") }]);
});

it("Telegram yang mati tidak mengganggu kerja agen", async () => {
  const logged = vi.spyOn(logger, "logError").mockImplementation(() => {});
  telegram.onCall(() => Promise.reject(networkError("ECONNREFUSED")));
  await ask();
  expect(await readRuns()).toEqual([{ status: "waiting_approval" }]);
  expect(await readApprovals()).toMatchObject([{ status: "pending" }]);
  expect(logged.mock.calls.map(([event]) => event)).toEqual(["kartu belum sama dengan yang di Telegram"]);
});

const site = "http://localhost:3000";
type Route = (request: NextRequest, context: { params: Promise<{ id: string }> }) => Promise<Response>;
async function press(route: Route, id: string, input: object = {}) {
  const [customer] = await inStore((tx) => tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, "Dimas Aryo")));
  const cookie = `${SESSION_COOKIE}=${await createSessionToken({ tenantId: storeId(), expiresAt: new Date(Date.now() + 60_000) })}`;
  const body = JSON.stringify({ customerId: customer?.id, ...input });
  const response = await route(new NextRequest(`${site}/api/uji`, { method: "POST", headers: { host: "localhost:3000", origin: site, cookie }, body }), { params: Promise.resolve({ id }) });
  expect(response.status).toBe(200);
}
const approve = async () => press(decideRoute, (await readApprovals())[0]?.id ?? "", { decision: { kind: "approve", messagesSeen: 0 } });

it("keputusan di web langsung menghapus tombolnya, tanpa menunggu agennya selesai", async () => {
  const run = await askForDiscount(store);
  await syncTelegram(storeId());
  await approve();
  expect(scheduled).toHaveBeenCalledTimes(2); // Agennya melanjutkan, dan pesannya disunting, masing-masing sendiri.
  await scheduled.mock.lastCall?.[0]();
  expect(telegram.messages).toMatchObject([{ text: expect.stringContaining("Direstui lewat web"), buttons: [] }]);
  expect((await store.readRun(run)).status).toBe("running");
});

it.each<[string, () => Promise<unknown>]>([
  ["Jeda", () => press(pause as Route, "")],
  ["Ambil alih", async () => press(takeover, (await inStore((tx) => tx.select().from(conversations)))[0]?.id ?? "")],
])("%s mencabut kartunya di Telegram juga", async (_case, pressIt) => {
  await askForDiscount(store);
  await syncTelegram(storeId());
  await pressIt();
  await scheduled.mock.lastCall?.[0]();
  expect(telegram.messages).toMatchObject([{ text: expect.stringContaining("Dibatalkan, karena Restu dihentikan"), buttons: [] }]);
});

it("selama fiturnya mati tidak ada yang dijadwalkan selain agennya", async () => {
  setTelegram({ FEATURE_TELEGRAM: false });
  await askForDiscount(store);
  await approve();
  expect(scheduled).toHaveBeenCalledTimes(1);
});
