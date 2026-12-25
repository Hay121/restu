import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { POST as send } from "@/app/api/sim/messages/route";
import type { ProofReading } from "@/agent/tools/read-transfer-proof";
import { customers, files, messages, orders, type TransferProof } from "@/db/schema";
import { env } from "@/lib/env";
import { createSessionToken, SESSION_COOKIE } from "@/lib/session";
import { call, freshStore, openingOf, readOrderByCode, script, send as reply, work } from "./agent-helpers";

const scheduled = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: scheduled }));

const { storeId, inStore, startRun, say, readRun, resultsOf } = freshStore();
const FAJAR = "Fajar Nugroho"; // Belum membayar KTH-1014, Rp141.000.
const CODE = "KTH-1014";

const idOf = (name: string) => inStore(async (tx) => (await tx.select().from(customers).where(eq(customers.displayName, name)))[0]?.id ?? "");

async function attachProof(name: string) {
  const cookie = `${SESSION_COOKIE}=${await createSessionToken({ tenantId: storeId(), expiresAt: new Date(Date.now() + 60_000) })}`;
  const body = JSON.stringify({ customerId: await idOf(name), text: "udah aku transfer ya kak", attachProof: true });
  const headers = { host: "localhost:3000", origin: "http://localhost:3000", cookie, "x-forwarded-for": `uji-${storeId()}` };
  return send(new NextRequest("http://localhost:3000/api/sim/messages", { method: "POST", headers, body }));
}

describe("melampirkan bukti transfer contoh", () => {
  it("gambarnya dibuat server untuk tagihan pelanggan itu, lalu terkirim bersama pesannya", async () => {
    const response = await attachProof(FAJAR);
    expect(response.status).toBe(200);
    const [file, ...others] = await inStore((tx) => tx.select().from(files));
    expect(others).toEqual([]);
    expect(file).toMatchObject({ kind: "transfer_proof", mime: "image/png", meta: { sample: { isProof: true, amountIdr: 141_000 } } });
    expect(Date.parse(file?.meta.sample?.sentAt ?? "")).toBeLessThan(Date.now());
    expect(file?.content.subarray(1, 4).toString()).toBe("PNG");
    expect((await response.json()).chat).toMatchObject([{ sender: "customer", text: "udah aku transfer ya kak", picture: `/api/files/${file?.id}` }]);
  });

  it.each([
    ["pelanggannya tidak punya tagihan", "Sari Wulandari", () => {}],
    ["tagihannya sudah dibayar", "Mbak Intan", () => {}],
    ["fiturnya dimatikan", FAJAR, () => {
      const config = env();
      config.FEATURE_TRANSFER_PROOF = false;
      onTestFinished(() => void (config.FEATURE_TRANSFER_PROOF = true));
    }],
  ])("ditolak bila %s", async (_case, name, prepare) => {
    prepare();
    scheduled.mockClear();
    const response = await attachProof(name);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/\.$/);
    expect(await inStore((tx) => tx.$count(messages))).toBe(0);
    expect(scheduled).not.toHaveBeenCalled();
  });

  it("tagihan yang sudah tidak berlaku tidak dibuatkan bukti", async () => {
    await inStore((tx) => tx.update(orders).set({ status: "cancelled" }).where(eq(orders.code, CODE)));
    expect((await attachProof(FAJAR)).status).toBe(409);
  });
});

describe("agen membaca bukti transfer", () => {
  const PROOF: TransferProof = { isProof: true, amountIdr: 141_000, sentAt: "2026-12-26T03:12:00.000Z", reference: "CTH123456789" };
  const pictureOf = (sample: TransferProof) => ({ kind: "transfer_proof" as const, name: "bukti.png", mime: "image/png", content: Buffer.from("gambar"), meta: { sample } });
  const claim = (sample = PROOF) => startRun("udah aku transfer ya kak", FAJAR, pictureOf(sample));
  const read = call("read_transfer_proof", { order_code: CODE });
  const check = call("check_payment_status", { order_code: CODE });
  const readingIn = async (run: Awaited<ReturnType<typeof claim>>) =>
    (await readRun(run)).steps.flatMap((step) => (step.type === "tool_result" && step.toolName === "read_transfer_proof" && step.payload.ok ? [step.payload.data as ProofReading] : []))[0];

  it("yang menentukan lunas tetap penyedianya: isi gambar tidak mengubah apa pun (INV-05)", async () => {
    const run = await claim();
    const llm = script({ calls: [check] }, { calls: [read] }, { calls: [reply("Pembayarannya belum terdeteksi, Kak. Tautannya kukirim ulang ya.", { payment_link_for: CODE })] });
    await work(run, llm);
    expect(openingOf(llm)).toContain("<pesan_pelanggan>[gambar terlampir] udah aku transfer ya kak</pesan_pelanggan>");
    expect(await readingIn(run)).toEqual({
      simulated: true,
      order_code: CODE,
      is_transfer_proof: true,
      amount_in_picture: "Rp141.000",
      time_in_picture: "26 Des 2026, 10.12 WIB",
      matches_total: true,
      note: expect.stringContaining("check_payment_status"),
    });
    expect(await resultsOf(run)).toEqual([check, read, { name: "send_customer_message" }].map(({ name }) => ({ tool: name, code: "ok" })));
    expect((await inStore((tx) => readOrderByCode(tx, CODE))).status).toBe("awaiting_payment");
  });

  it("nominal yang hanya tertulis di gambar tidak boleh disebut ke pelanggan", async () => {
    const run = await claim({ ...PROOF, amountIdr: 999_000 });
    await work(run, script({ calls: [check, read] }, { calls: [reply("Transfer Rp999.000 sudah kami catat ya, Kak.")] }));
    expect(await readingIn(run)).toMatchObject({ amount_in_picture: "Rp999.000", matches_total: false });
    expect((await resultsOf(run)).at(-1)).toEqual({ tool: "send_customer_message", code: "POLICY_DENIED" });
  });

  it("gambar yang sama dibaca satu kali, walau pelanggannya bertanya lagi", async () => {
    await work(await claim(), script({ calls: [read] }, { calls: [reply("Belum terdeteksi, Kak.")] }));
    await inStore(async (tx) => {
      const [file] = await tx.select().from(files);
      expect(file?.meta).toEqual({ sample: PROOF, reading: PROOF });
      await tx.update(files).set({ meta: { ...file?.meta, sample: { ...PROOF, amountIdr: 5 } } });
    });
    const again = await startRun("Beneran udah kak", FAJAR);
    await work(again, script({ calls: [read] }));
    expect(await readingIn(again)).toMatchObject({ amount_in_picture: "Rp141.000" });
  });

  it("yang dibaca gambar terakhirnya, dan gambar sebelumnya tidak ikut berubah", async () => {
    const older = { ...PROOF, amountIdr: 14_100 };
    await say("Ini buktinya", FAJAR, pictureOf(older));
    const run = await claim();
    await work(run, script({ calls: [read] }));
    expect(await readingIn(run)).toMatchObject({ amount_in_picture: "Rp141.000" });
    const saved = await inStore((tx) => tx.select({ meta: files.meta }).from(files).orderBy(files.createdAt));
    expect(saved).toEqual([{ meta: { sample: older } }, { meta: { sample: PROOF, reading: PROOF } }]);
  });

  it("tanpa AI, gambar yang tidak punya data contoh dianggap bukan bukti, dan nominalnya tidak dikarang", async () => {
    const run = await startRun("udah aku transfer ya kak", FAJAR, { ...pictureOf(PROOF), meta: {} });
    await work(run, script({ calls: [read] }));
    expect(await readingIn(run)).toMatchObject({ is_transfer_proof: false, amount_in_picture: null, time_in_picture: null, matches_total: false });
  });

  it("yang dibaca AI sungguhan tidak disebut simulasi", async () => {
    const config = env(), { LLM_MODE } = config;
    config.LLM_MODE = "live";
    onTestFinished(() => void (config.LLM_MODE = LLM_MODE));
    const run = await startRun("udah aku transfer ya kak", FAJAR, { ...pictureOf(PROOF), meta: { reading: PROOF } }); // Sudah terbaca, jadi AI-nya tidak dipanggil.
    await work(run, script({ calls: [read] }));
    expect(await readingIn(run)).toMatchObject({ is_transfer_proof: true });
    expect(await readingIn(run)).not.toHaveProperty("simulated");
  });

  // Jawaban "cocok dengan totalnya" sudah membocorkan isi pesanan orang lain.
  it("gambarnya tidak bisa dicocokkan dengan pesanan pelanggan lain (INV-06)", async () => {
    const run = await claim();
    await work(run, script({ calls: [call("read_transfer_proof", { order_code: "KTH-1012" })] })); // Milik Bu Ratna.
    expect(await resultsOf(run)).toEqual([{ tool: "read_transfer_proof", code: "UNKNOWN_ORDER" }]);
  });

  it("gambar pelanggan lain tidak pernah dibaca (INV-06)", async () => {
    await say("Ini buktinya", "Lia Kusuma", pictureOf(PROOF));
    const run = await startRun("udah aku transfer ya kak", FAJAR);
    await work(run, script({ calls: [read] }));
    expect(await resultsOf(run)).toEqual([{ tool: "read_transfer_proof", code: "NO_IMAGE" }]);
  });
});
