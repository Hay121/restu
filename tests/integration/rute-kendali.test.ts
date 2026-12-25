import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { listConversations } from "@/agent/runtime/conversations";
import { readStage } from "@/agent/trace/stage";
import { POST as pause } from "@/app/api/agent/pause/route";
import { POST as resume } from "@/app/api/agent/resume/route";
import { POST as release } from "@/app/api/conversations/[id]/release/route";
import { POST as reply } from "@/app/api/conversations/[id]/reply/route";
import { POST as retry } from "@/app/api/conversations/[id]/retry/route";
import { POST as takeover } from "@/app/api/conversations/[id]/takeover/route";
import { POST as mission } from "@/app/api/missions/route";
import { agentRuns, conversations, customers, messages } from "@/db/schema";
import { createSandbox } from "@/domain/demo/sandbox";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { freshStore } from "./agent-helpers";
import { owner } from "./helpers";

// after() hanya ada di dalam server Next.js. Di sini yang diperiksa hanya percakapan mana yang dijadwalkan.
const scheduled = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: scheduled }));

vi.mock("@/agent/trace/stage", { spy: true });

const site = "http://localhost:3000";
const visitor = randomUUID(); // Jatah pesannya dihitung per alamat, jadi tes lain tidak ikut terpakai jatahnya.
vi.stubEnv("SIM_MESSAGES_PER_MINUTE", "1");
vi.stubEnv("MISSIONS_PER_MINUTE", "2");
const { inStore, storeId, say, startRun, readChat } = freshStore();
let sari = "";
let conversationId = "";
let cookie = "";

const cookieFor = async (tenantId: string) =>
  `${SESSION_COOKIE}=${await createSessionToken({ tenantId, expiresAt: new Date(Date.now() + 60_000) })}`;

beforeEach(async () => {
  scheduled.mockReset();
  ({ conversationId } = await say("Halimun ada?"));
  [{ id: sari } = { id: "" }] = await inStore((tx) => tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, "Sari Wulandari")));
  cookie = await cookieFor(storeId());
});

type Options = { origin?: string; by?: string; customerId?: string; id?: string; text?: string; messagesSeen?: number };
const press = (route: typeof takeover) => ({ origin = site, by = cookie, customerId = sari, id = conversationId, text = "Ada, Kak.", messagesSeen = 1 }: Options = {}) => {
  const headers = { host: "localhost:3000", origin, cookie: by, "x-forwarded-for": visitor };
  const body = JSON.stringify({ customerId, text, messagesSeen, id: randomUUID() }); // Yang berlaku id di alamatnya, bukan di badannya.
  const request = new NextRequest(`${site}/api/uji`, { method: "POST", headers, body });
  return route(request, { params: Promise.resolve({ id }) });
};
const buttons = {
  "Ambil alih": press(takeover),
  "Kembalikan ke Restu": press(release),
  "Kirim balasan": press(reply),
  "Coba lagi": press(retry),
  Jeda: press((request) => pause(request)),
  "Nyalakan lagi": press((request) => resume(request)),
  "Kirim misi": press((request) => mission(request)),
};
const names = Object.keys(buttons) as (keyof typeof buttons)[];
const setStatus = (status: "agent" | "human") => inStore((tx) => tx.update(conversations).set({ status }).where(eq(conversations.id, conversationId)));
// Batasnya dihitung menurut menit jam dinding, jadi tanpa ini tesnya gagal bila menitnya berganti di tengah jalan.
const freezeClock = () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  onTestFinished(() => void vi.useRealTimers());
};
const workScheduled = async () => {
  for (const [job] of scheduled.mock.calls) await job();
  return inStore((tx) => tx.select().from(agentRuns));
};

describe("yang ditolak", () => {
  it.each(names)("%s: dari situs lain, tanpa sesi, atau untuk pelanggan yang tidak ada", async (name) => {
    const button = buttons[name];
    for (const [options, status] of [
      [{ origin: "https://jahat.example.com" }, 403],
      [{ by: "" }, 401],
      [{ customerId: "bukan-id" }, 400],
      [{ customerId: randomUUID() }, 404],
    ] as const) {
      const response = await button(options);
      expect(response.status).toBe(status);
      expect((await response.json()).error).toMatch(/\.$/);
    }
    expect(scheduled).not.toHaveBeenCalled();
    expect(await inStore((tx) => listConversations(tx))).toMatchObject([{ isTakenOver: false, activity: "working" }]);
  });

  it.each(["Ambil alih", "Kembalikan ke Restu", "Kirim balasan", "Coba lagi"] as const)("%s di percakapan toko lain", async (name) => {
    const { tenantId } = await createSandbox();
    try {
      const [stranger] = await owner`select id from customers where tenant_id = ${tenantId} limit 1`;
      const response = await buttons[name]({ by: await cookieFor(tenantId), customerId: stranger?.id });
      expect(response.status).toBe(409);
      expect(await inStore((tx) => listConversations(tx))).toMatchObject([{ isTakenOver: false, unanswered: ["Halimun ada?"] }]);
    } finally {
      await owner`delete from tenants where id = ${tenantId}`;
    }
  });

  it.each([
    ["kosong", 400, () => buttons["Kirim balasan"]({ text: "   " })],
    ["lebih dari 500 huruf", 400, () => buttons["Kirim balasan"]({ text: "a".repeat(501) })],
    ["di percakapan yang masih dipegang agen", 409, () => buttons["Kirim balasan"]()],
    ["yang tidak menyebut sampai mana pesannya terbaca", 400, () => buttons["Kirim balasan"]({ messagesSeen: -1 })],
  ])("balasan %s", async (_case, status, attempt) => {
    expect((await attempt()).status).toBe(status);
    expect(await readChat()).toHaveLength(1);
  });
});

it("Jeda, lalu Nyalakan lagi: isinya langsung tampil, dan pesan yang tertinggal dijadwalkan", async () => {
  expect(await (await buttons.Jeda()).json()).toMatchObject({ agent: { isPaused: true, level: "mandat" }, activity: "idle", askAgainMs: null });
  expect(scheduled).not.toHaveBeenCalled();
  expect(await (await buttons["Nyalakan lagi"]()).json()).toMatchObject({ agent: { isPaused: false }, activity: "working", askAgainMs: 0 });
  expect(await workScheduled()).toMatchObject([{ conversationId, status: "completed" }]);
});

it("Jeda selagi agen bekerja: layar terus bertanya sampai agennya benar-benar berhenti", async () => {
  await startRun("Yang 200 gram ya");
  expect(await (await buttons.Jeda()).json()).toMatchObject({ activity: "stopping", askAgainMs: 0 });
});

it("menyalakan lagi mengerjakan paling banyak tiga percakapan sekaligus", async () => {
  for (const name of ["Mbak Intan", "Bu Ratna", "Yoga Pratama", "Lia Kusuma"]) await say("Halo", name);
  await buttons.Jeda();
  await buttons["Nyalakan lagi"]();
  expect(await workScheduled()).toHaveLength(3);
});

it("Ambil alih, balas, lalu kembalikan", async () => {
  await say("Halo", "Dimas Aryo"); // Masih dipegang agen, jadi tidak disebut menunggu balasan pemilik.
  expect(await (await buttons["Ambil alih"]()).json()).toMatchObject({
    conversation: { id: conversationId, isTakenOver: true, unanswered: ["Halimun ada?"] },
    awaitingReply: [{ customerId: sari, customerName: "Sari Wulandari" }],
    activity: "idle",
  });
  expect(await (await buttons["Kirim balasan"]({ text: "  Ada, Kak.  " })).json()).toMatchObject({
    conversation: { unanswered: [] },
    awaitingReply: [],
    chat: [{ sender: "customer" }, { sender: "owner", text: "Ada, Kak." }],
  });
  expect(await (await buttons["Kembalikan ke Restu"]()).json()).toMatchObject({ conversation: { isTakenOver: false }, activity: "idle" });
  expect(await workScheduled()).toEqual([]);
});

it("balasan yang sudah tersimpan tidak terkirim dua kali saat dicoba lagi", async () => {
  await setStatus("human");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(readStage).mockRejectedValueOnce(new Error("sambungan terputus"));
  expect((await buttons["Kirim balasan"]()).status).toBe(500);
  expect((await buttons["Kirim balasan"]()).status).toBe(200);
  expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "owner"]);

  // Kalimat yang sama untuk pertanyaan yang baru tetap terkirim.
  await say("Kalau Puntang?");
  await buttons["Kirim balasan"]();
  expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "owner", "customer", "owner"]);
});

it("balasan ditolak bila pelanggannya baru saja menulis lagi", async () => {
  await setStatus("human");
  await say("Eh, tidak jadi deh");
  const refused = await buttons["Kirim balasan"]();
  expect(refused.status).toBe(409);
  expect((await refused.json()).error).toContain("baru saja menulis lagi");
});

it("yang dikembalikan sebelum dibalas langsung dijadwalkan untuk agen", async () => {
  await setStatus("human");
  expect(await (await buttons["Kembalikan ke Restu"]()).json()).toMatchObject({ activity: "working", askAgainMs: 0 });
  expect(await workScheduled()).toMatchObject([{ conversationId, status: "completed" }]);
});

it("Coba lagi memotong jatah pesan, dan berhenti begitu jatahnya habis", async () => {
  freezeClock();
  const exhaust = () => inStore((tx) => tx.update(messages).set({ attempts: 3 }));
  await exhaust();
  expect(await (await buttons["Coba lagi"]()).json()).toMatchObject({ activity: "working" });
  expect(scheduled).toHaveBeenCalledTimes(1);
  await exhaust();
  const refused = await buttons["Coba lagi"]();
  expect(refused.status).toBe(429);
  expect((await refused.json()).error).toContain("1 pesan per menit");
  expect(scheduled).toHaveBeenCalledTimes(1);
});

it("Kirim misi: dikerjakan sesudah jawabannya sampai, dan jatahnya terpisah dari jatah pesan per menit", async () => {
  freezeClock();
  const text = "Tagih yang belum bayar.";
  expect(await (await buttons["Kirim misi"]({ text: `  ${text}  ` })).json()).toMatchObject({ customerId: sari, askAgainMs: 0 });
  expect(scheduled).toHaveBeenCalledTimes(1);
  expect(await workScheduled()).toMatchObject([{ scope: "mission", goal: text, status: "completed" }]);

  await buttons["Kirim misi"]({ text });
  const refused = await buttons["Kirim misi"]({ text });
  expect(refused.status).toBe(429);
  expect((await refused.json()).error).toContain("2 misi per menit");
  expect((await buttons["Coba lagi"]()).status).not.toBe(429);
});

it.each([
  ["terlalu pendek", 400, "Tagi", async () => {}],
  ["lebih dari 300 huruf", 400, "a".repeat(301), async () => {}],
  ["selama toko dijeda", 409, "Tagih yang belum bayar.", () => buttons.Jeda()],
  ["selagi misi lain berjalan", 409, "Tagih yang belum bayar.", () => buttons["Kirim misi"]({ text: "Cek stok hari ini." })],
])("misi %s ditolak dengan kalimat untuk pemilik", async (_case, status, text, prepare) => {
  await prepare();
  scheduled.mockReset();
  const response = await buttons["Kirim misi"]({ text });
  expect(response.status).toBe(status);
  expect((await response.json()).error).toMatch(/\.$/);
  expect(scheduled).not.toHaveBeenCalled();
});

it("Coba lagi ditolak bila agennya masih bekerja", async () => {
  await startRun("Halo", "Dimas Aryo");
  expect((await buttons["Coba lagi"]()).status).toBe(409);
});
