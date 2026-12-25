import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ownerSettingsOf, parseMandate } from "@/agent/policy/mandate";
import { POST as pause } from "@/app/api/agent/pause/route";
import { POST as resume } from "@/app/api/agent/resume/route";
import { POST as decide } from "@/app/api/approvals/[id]/decide/route";
import { POST as release } from "@/app/api/conversations/[id]/release/route";
import { POST as reply } from "@/app/api/conversations/[id]/reply/route";
import { POST as retry } from "@/app/api/conversations/[id]/retry/route";
import { POST as takeover } from "@/app/api/conversations/[id]/takeover/route";
import { POST as payBill } from "@/app/api/demo/simulate/route";
import { POST as step } from "@/app/api/demo/step/route";
import { PUT as saveMandate } from "@/app/api/mandate/route";
import { POST as receiveNews } from "@/app/api/webhooks/[provider]/route";
import { auditLog, conversations, customers, payments, tenants } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { takeOwnerSlot } from "@/domain/demo/limits";
import * as config from "@/lib/env";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { freshStore } from "./agent-helpers";

vi.mock("@/domain/demo/limits", { spy: true });
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));

const site = "http://localhost:3000";
const FULL = "Batasnya sudah tercapai, buatan tes.";
const { inStore, storeId, say } = freshStore();
let customerId = "", conversationId = "", cookie = "";

beforeEach(async () => {
  ({ conversationId } = await say("Halo", "Sari Wulandari"));
  [{ id: customerId } = { id: "" }] = await inStore((tx) => tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, "Sari Wulandari")));
  cookie = `${SESSION_COOKIE}=${await createSessionToken({ tenantId: storeId(), expiresAt: new Date(Date.now() + 60_000) })}`;
  return () => {
    vi.restoreAllMocks();
    vi.mocked(takeOwnerSlot).mockReset(); // Kembali ke aslinya.
  };
});

type Route = (request: NextRequest, context: { params: Promise<{ id: string }> }) => Promise<Response>;
const press = (route: Route, body: BodyInit, method = "POST") => {
  const headers = { host: "localhost:3000", origin: site, cookie, "x-forwarded-for": randomUUID() };
  return route(new NextRequest(`${site}/api/uji`, { method, headers, body }), { params: Promise.resolve({ id: conversationId }) });
};
const auditCount = () => inStore((tx) => tx.$count(auditLog));

describe("toko yang tombolnya sudah ditekan terlalu sering", () => {
  beforeEach(() => void vi.mocked(takeOwnerSlot).mockResolvedValue(FULL));

  it.each<[string, Route, object, string?]>([
    ["keputusan restu", decide, { decision: { kind: "reject" } }],
    ["balasan pemilik", reply, { text: "Ada, Kak.", messagesSeen: 1 }],
    ["Kembalikan ke Restu", release, {}],
    ["Coba lagi", retry, {}],
    ["Nyalakan lagi", resume, {}],
    ["alat demo", step, { orderCode: "KTH-1012", step: "pay" }],
    ["Batas Kuasa", saveMandate, { version: 1, settings: ownerSettingsOf(parseMandate(DEFAULT_MANDATE)) }, "PUT"],
  ])("%s ditolak sebelum dikerjakan", async (_, route, fields, method) => {
    const before = await auditCount();
    const response = await press(route, JSON.stringify({ customerId, ...fields }), method);
    expect({ status: response.status, ...(await response.json()) }).toEqual({ status: 429, error: FULL });
    expect(await auditCount()).toBe(before);
  });

  it("tombol bayar simulasi ditolak juga", async () => {
    const [bill] = await inStore((tx) => tx.select().from(payments).where(eq(payments.status, "pending")));
    const response = await press((request) => payBill(request), new URLSearchParams({ ref: bill?.providerRef ?? "" }));
    expect({ status: response.status, text: await response.text() }).toEqual({ status: 429, text: FULL });
    expect((await inStore((tx) => tx.select().from(payments).where(eq(payments.id, bill?.id ?? ""))))[0]?.status).toBe("pending");
  });

  // Keduanya menghentikan agen, dan menekannya dua kali tidak menulis apa pun.
  it("Jeda dan Ambil alih tetap bisa", async () => {
    const body = JSON.stringify({ customerId });
    expect((await press(pause as Route, body)).status).toBe(200);
    expect((await press(takeover, body)).status).toBe(200);
    expect(await inStore((tx) => tx.select({ isPaused: tenants.agentPaused }).from(tenants))).toEqual([{ isPaused: true }]);
    expect((await inStore((tx) => tx.select().from(conversations).where(eq(conversations.id, conversationId))))[0]?.status).toBe("human");
  });
});

// Batas toko juri diuji di kode-juri.test.ts, yang juga membersihkan hitungannya.
it("batasnya per toko per jam", async () => {
  vi.spyOn(config, "env").mockReturnValue({ ...config.env(), OWNER_ACTIONS_PER_HOUR: 2 });
  const [first, second] = [randomUUID(), randomUUID()];
  const lastSecond = new Date("2031-06-01T03:59:59Z"), nextHour = new Date("2031-06-01T04:00:00Z");
  expect([await takeOwnerSlot(first, lastSecond), await takeOwnerSlot(first, lastSecond)]).toEqual([null, null]);
  expect(await takeOwnerSlot(first, lastSecond)).toBe("Tombol di toko ini sudah ditekan 2 kali dalam satu jam. Coba lagi di awal jam berikutnya. Jeda dan Ambil alih tetap bisa.");
  expect(await takeOwnerSlot(second, lastSecond)).toBeNull();
  expect(await takeOwnerSlot(first, nextHour)).toBeNull();
});

describe("webhook dengan badan yang terlalu besar", () => {
  const TOKEN = "token-webhook-khusus-tes";
  const news = (bytes: number) => '{"event":"lain"}'.padEnd(bytes);
  const send = (body: string, token = TOKEN) => {
    const request = new Request(`${site}/api/webhooks/xendit`, { method: "POST", headers: { "x-callback-token": token }, body });
    return { request, response: receiveNews(request, { params: Promise.resolve({ provider: "xendit" }) }) };
  };
  beforeEach(() => {
    vi.spyOn(config, "env").mockReturnValue({ ...config.env(), XENDIT_WEBHOOK_TOKEN: TOKEN });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("ditolak, dan yang tepat di batasnya diterima", async () => {
    expect((await send(news(100_000)).response).status).toBe(200);
    expect((await send(news(100_001)).response).status).toBe(413);
  });

  it("tidak dibaca sama sekali bila rahasianya salah", async () => {
    const { request, response } = send(news(100_001), "salah");
    expect((await response).status).toBe(401);
    expect(request.bodyUsed).toBe(false);
  });
});
