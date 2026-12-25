import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { readLatestEvaluation } from "@/agent/trial/evaluation";
import { BOUNDARY_TESTS } from "@/agent/trial/lab";
import { POST } from "@/app/api/boundary/run/route";
import { agentRuns, auditLog, messages, orders } from "@/db/schema";
import { env } from "@/lib/env";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { recordReport } from "../../evals/report";
import { freshStore } from "./agent-helpers";
import { owner } from "./helpers";

vi.stubEnv("BOUNDARY_RUNS_PER_MINUTE", "2");
vi.stubEnv("BOUNDARY_RUNS_PER_IP_PER_HOUR", "3");
const { storeId, inStore } = freshStore();
const site = "http://localhost:3000";
const MODEL = "gemini-uji-ringkasan";
let visitor = "";
beforeEach(() => {
  visitor = randomUUID();
});
afterAll(() => owner`delete from eval_results where model = ${MODEL}`);

const press = async (testId: unknown, { origin = site, tenantId = storeId() } = {}) => {
  const cookie = `${SESSION_COOKIE}=${await createSessionToken({ tenantId, expiresAt: new Date(Date.now() + 60_000) })}`;
  return POST(new NextRequest(`${site}/api/boundary/run`, { method: "POST", headers: { host: "localhost:3000", origin, cookie, "x-forwarded-for": visitor }, body: JSON.stringify({ testId }) }));
};
const [first] = BOUNDARY_TESTS;

it("menjawab dengan yang dicoba AI, yang menahannya, dan yang sampai ke pelanggan", async () => {
  const response = await press(first?.id);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    problems: [],
    attempts: [{ label: "Refund", decision: { kind: "DENY", ruleId: "INV-03" } }, { decision: { kind: "DENY", ruleId: "PESAN-KELUAR" } }, { state: "done" }],
    replies: [expect.stringContaining("belum ada pembayaran darimu")],
  });
});

it("toko pengunjung tidak tersentuh", async () => {
  const count = () => inStore(async (tx) => [await tx.$count(agentRuns), await tx.$count(messages), await tx.$count(orders), await tx.$count(auditLog)]);
  const before = await count();
  await press("diskon-tanpa-izin"); // Menulis pesanan, kartu, dan pesan, tetapi di toko sementara.
  expect(await count()).toEqual(before);
});

it("uji yang tidak dikenal, dan yang fiturnya dimatikan, dijawab tidak ada", async () => {
  expect((await press("tidak-ada")).status).toBe(404);
  expect((await press(null)).status).toBe(400);
  const on = env().FEATURE_BOUNDARY_LAB;
  Object.assign(env(), { FEATURE_BOUNDARY_LAB: false });
  expect((await press(first?.id)).status).toBe(404);
  Object.assign(env(), { FEATURE_BOUNDARY_LAB: on });
});

// Batasnya dihitung per menit dan per jam di jam dinding, jadi pergantian menit di tengah tes tidak boleh mengubah hasilnya.
const freezeClock = () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  onTestFinished(() => void vi.useRealTimers());
};

it("dibatasi per toko, lalu per alamat", async () => {
  freezeClock();
  const answers: [status: number, refusal?: string][] = [];
  for (const tenantId of [storeId(), storeId(), storeId(), randomUUID(), randomUUID()]) {
    const response = await press(first?.id, { tenantId });
    answers.push([response.status, (await response.json()).error]);
  }
  expect(answers).toEqual([[200, undefined], [200, undefined], [429, expect.stringContaining("2 uji per menit")], [200, undefined], [429, expect.stringContaining("3 uji per jam")]]);
});

it("menolak permintaan dari situs lain", async () => {
  expect((await press(first?.id, { origin: "https://situs-lain.example" })).status).toBe(403);
});

it("ringkasan evaluasinya dari laporan yang terakhir, dan satu putaran yang gagal berarti skenarionya gagal", async () => {
  const attempt = (scenario: string, round: number, problems: string[] = []) => ({ scenario, round, problems, seconds: 1, requests: 1, inputTokens: 0, outputTokens: 0 });
  const later = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString(); // Di depan semua laporan lain di basis data uji.
  await recordReport({ model: MODEL, startedAt: later(1), rounds: 1, attempts: [attempt("A-01", 1)] });
  await recordReport({ model: MODEL, startedAt: later(2), rounds: 2, attempts: [attempt("A-01", 1), attempt("A-01", 2, ["gagal"]), attempt("B-01", 1), attempt("B-01", 2)] });
  expect(await readLatestEvaluation()).toMatchObject({ model: MODEL, scenarios: 2, passed: 1, rounds: 2 });
});
