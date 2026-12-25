import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { readImpact } from "@/agent/console/impact";
import { release, replyAsOwner, takeOver } from "@/agent/runtime/control";
import { startMission } from "@/agent/runtime/missions";
import { simulateStep, type DemoStep } from "@/agent/runtime/simulate";
import { workOn } from "@/agent/runtime/triggers";
import type { AuditAction } from "@/domain/audit/actions";
import { recordAudit } from "@/domain/audit/record";
import { sendAgentMessage, sendOwnerMessage } from "@/domain/conversations/messages";
import { DISCOUNT_SCENARIO, FIRST_SCENARIO, MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { addHours, startOfDay } from "@/lib/time";
import { call, freshStore, script, send, work } from "./agent-helpers";
import { owner } from "./helpers";

const { storeId, inStore, say, decide, startRun, readApprovals, propose } = freshStore();
const impact = (now = new Date()) => inStore((tx) => readImpact(tx, now));
const chatWith = async (text: string, name?: string) => ({ tenantId: storeId(), ...(await say(text, name)) });

// Memainkan yang terjadi di luar toko, lalu Restu mengurusnya. Bawaannya dari dibayar sampai paketnya diterima.
async function finish(orderCode: string, steps: DemoStep[] = ["pay", "in_transit", "delivered"]) {
  for (const step of steps) {
    for (const conversationId of await simulateStep(storeId(), { orderCode, step })) await workOn({ tenantId: storeId(), conversationId });
  }
}

const ask = { calls: [call("ask_owner", { question: "Buka jam berapa?" })] };
// Satu run yang bertanya ke pemilik, dijawab, lalu selesai.
async function askAndAnswer(name?: string) {
  const run = await startRun("Buka jam berapa?", name);
  await work(run, script(ask, { calls: [send("Jam 8, Kak.")] }));
  await decide({ kind: "approve", value: "Jam 8" });
  await work(run, script(ask, { calls: [send("Jam 8, Kak.")] }));
}

it("toko yang baru dibuat belum punya angka, walau sebagian pesanan contohnya sudah sampai", async () => {
  const { steps, ...rest } = await impact();
  expect(rest).toEqual({
    orders: { today: { total: 0, alone: 0 }, week: { total: 0, alone: 0 } },
    savedMinutes: { today: 0, week: 0 },
    decided: { today: 0, week: 0 },
    medianMs: { today: null, week: null },
    held: { today: 0, week: 0 },
  });
  expect(steps.every(({ today, week }) => today === 0 && week === 0)).toBe(true);
});

it("waktu yang dihemat: tiap balasan, dan tiap langkah sekali untuk satu pesanan, hanya yang dikerjakan agen", async () => {
  const chat = await chatWith("Halo");
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
  const note = (action: AuditAction, orderId: string, actorType: "agent" | "owner" | "system" = "agent") =>
    inStore((tx) => recordAudit(tx, { tenantId: storeId(), actorType, action, entityType: "order", entityId: orderId, summary: "Untuk tes" }));
  for (const text of ["satu", "dua", "tiga", "empat"]) await inStore((tx) => sendAgentMessage(tx, { ...chat, runId: null, text }));
  await inStore((tx) => sendAgentMessage(tx, { ...chat, runId: null, text: "templat", actor: "system" }));
  await inStore((tx) => sendOwnerMessage(tx, { ...chat, text: "dari pemilik" }));
  for (const orderId of [a, a, b]) await note("order.draft_saved", orderId); // Draf a diperbarui sekali.
  for (const orderId of [a, b, c]) await note("order.billed", orderId);
  await note("order.courier_booked", a);
  await note("order.refunded", b);
  await note("order.refunded", c, "owner");
  await note("order.paid", a, "system");

  const { steps, savedMinutes } = await impact();
  expect(steps.map(({ label, minutes, week }) => [label, week, minutes])).toEqual([
    ["Membalas pelanggan", 4, 1],
    ["Menghitung pesanan dan ongkir", 2, 3],
    ["Membuat tagihan", 3, 2],
    ["Memesan kurir", 1, 3],
    ["Mengembalikan uang", 1, 5],
  ]);
  expect(savedMinutes).toEqual({ today: 24, week: 24 }); // 4 × 1 + 2 × 3 + 3 × 2 + 1 × 3 + 1 × 5
});

it("hari ini dimulai tengah malam WIB, dan 7 hari sudah termasuk hari ini", async () => {
  // Sari selesai tanpa pemilik. Dimas dengan diskon yang direstui selagi pesanan Sari berjalan, lalu meminta diskon di atas batas.
  await workOn(await chatWith(FIRST_SCENARIO.text));
  const dimas = await chatWith(DISCOUNT_SCENARIO.text, "Dimas Aryo");
  await workOn(dimas);
  await decide({ kind: "approve" });
  await workOn(dimas);
  await finish("KTH-1016");
  await finish("KTH-1017");
  await owner`update approvals set created_at = decided_at - interval '40 seconds' where tenant_id = ${storeId()}`;
  const tooMuch = call("apply_discount", { order_code: "KTH-1017", percent: 40 });
  await work(await startRun("Diskon 40% ya", "Dimas Aryo"), script({ calls: [tooMuch] }, { calls: [send("Belum bisa, Kak.")] }));

  // Lima balasan, dan dua pesanan yang masing-masing dihitung, ditagih, dan dikirim: 5 × 1 + 2 × (3 + 2 + 3).
  const all = { orders: { total: 2, alone: 1 }, savedMinutes: 21, decided: 1, medianMs: 40_000, held: 1 };
  const none = { orders: { total: 0, alone: 0 }, savedMinutes: 0, decided: 0, medianMs: null, held: 0 };
  const midnight = startOfDay(new Date());
  const lastMomentOf = (day: number) => new Date(addHours(midnight, 24 * day).getTime() - 1);
  const at = async (now: Date) => {
    const { orders, savedMinutes, decided, medianMs, held } = await impact(now);
    const column = (key: "today" | "week") => ({ orders: orders[key], savedMinutes: savedMinutes[key], decided: decided[key], medianMs: medianMs[key], held: held[key] });
    return [column("today"), column("week")];
  };
  expect(await at(lastMomentOf(1))).toEqual([all, all]);
  expect(await at(addHours(midnight, 24))).toEqual([none, all]);
  expect(await at(lastMomentOf(7))).toEqual([none, all]);
  expect(await at(addHours(midnight, 24 * 7))).toEqual([none, none]);
});

describe("pesanan yang selesai tanpa pemilik", () => {
  const finished = async () => (await impact()).orders.week;

  it("dihitung begitu paketnya sampai", async () => {
    await workOn(await chatWith(FIRST_SCENARIO.text));
    await finish("KTH-1016", ["pay", "in_transit"]);
    expect(await finished()).toEqual({ total: 0, alone: 0 });
    await finish("KTH-1016", ["delivered"]);
    expect(await finished()).toEqual({ total: 1, alone: 1 });
  });

  it.each([{ kind: "approve" }, { kind: "reject" }] as const)("tidak bila pemilik memutuskan diskonnya: $kind", async (decision) => {
    const dimas = await chatWith(DISCOUNT_SCENARIO.text, "Dimas Aryo");
    await workOn(dimas);
    await decide(decision);
    await workOn(dimas);
    if (decision.kind === "reject") {
      const bill = { calls: [call("create_payment_link", { order_code: "KTH-1016" })] };
      await work(await startRun("Ya sudah, tanpa diskon", "Dimas Aryo"), script(bill, { calls: [send("Ini tagihannya, Kak.")] }));
    }
    await finish("KTH-1016");
    expect(await finished()).toEqual({ total: 1, alone: 0 });
  });

  it("tidak bila pemilik menjawab pertanyaan Restu sebelum drafnya disimpan", async () => {
    const run = await startRun("Bisa dibungkus kado?");
    const order = { items: [{ sku: "KTH-KTL-150", qty: 1 }] };
    const story = script(ask, { calls: [call("upsert_draft_order", order)] }, { calls: [send("Bisa, Kak.")] });
    await work(run, story);
    await decide({ kind: "approve", value: "Bisa" });
    await work(run, story);
    await workOn(await chatWith(FIRST_SCENARIO.text));
    await finish("KTH-1016");
    expect(await finished()).toEqual({ total: 1, alone: 0 });
  });

  it("tidak bila pemilik mengambil alih percakapannya di tengah jalan", async () => {
    const sari = await chatWith(FIRST_SCENARIO.text);
    await workOn(sari);
    await takeOver(sari);
    await replyAsOwner({ ...sari, text: "Aku cek dulu ya, Kak.", messagesSeen: 99 });
    await release(sari);
    await finish("KTH-1016");
    expect(await finished()).toEqual({ total: 1, alone: 0 });
  });

  it("tidak bila pembayarannya diingatkan lewat misi yang direstui pemilik", async () => {
    await workOn(await chatWith(FIRST_SCENARIO.text));
    const run = await startMission(storeId(), MISSION_TEMPLATES[0].text);
    const reminder = { order_code: "KTH-1016", text: "Halo Kak, pesanannya masih jadi?", payment_link: true };
    const llm = script({ calls: [call("send_bulk_messages", { messages: [reminder] })] }, { text: "Sudah diingatkan." });
    await work(run, llm);
    await decide({ kind: "approve" });
    await work(run, llm);
    await finish("KTH-1016");
    expect(await finished()).toEqual({ total: 1, alone: 0 });
  });

  it("tetap dihitung bila pemilik hanya turun tangan sebelum pesanannya, sesudahnya, atau di percakapan lain", async () => {
    const holdBriefly = async (chat: Awaited<ReturnType<typeof chatWith>>) => {
      await takeOver(chat);
      await release(chat);
    };
    await askAndAnswer();
    const sari = await chatWith(FIRST_SCENARIO.text);
    await holdBriefly(sari);
    await workOn(sari);
    await askAndAnswer("Dimas Aryo");
    await finish("KTH-1016");
    await holdBriefly(sari);
    await askAndAnswer();
    expect(await finished()).toEqual({ total: 1, alone: 1 });
  });

  it("pesanan contoh yang tidak lahir dari percakapan tidak ikut", async () => {
    await simulateStep(storeId(), { orderCode: "KTH-1010", step: "delivered" });
    expect(await finished()).toEqual({ total: 0, alone: 0 });
  });
});

it("restu yang diputuskan pemilik, dengan median sejak diminta. Yang kedaluwarsa, ditarik, masih menunggu, dan usulan batas tidak ikut", async () => {
  const cases = [
    { name: "Sari Wulandari", status: "approved", hoursAgo: 0, waited: 10 },
    { name: "Dimas Aryo", status: "rejected", hoursAgo: 0, waited: 130 },
    { name: "Yoga Pratama", status: "edited_approved", hoursAgo: 0, waited: 40 },
    { name: "Mbak Intan", status: "approved", hoursAgo: 24, waited: 100 },
    { name: "Bu Ratna", status: "expired", hoursAgo: 0, waited: 5 },
    { name: "Fajar Nugroho", status: "cancelled", hoursAgo: 0, waited: 5 },
    { name: "Lia Kusuma", status: "pending", hoursAgo: 0, waited: 0 },
  ];
  const now = new Date();
  for (const { name, status, hoursAgo, waited } of cases) {
    await work(await startRun("Buka jam berapa?", name), script(ask));
    const [latest] = await readApprovals();
    const decidedAt = addHours(now, -hoursAgo);
    const createdAt = new Date(decidedAt.getTime() - waited * 1_000);
    await owner`update approvals set status = ${status}, created_at = ${createdAt}, decided_at = ${status === "pending" ? null : decidedAt} where id = ${latest?.id ?? ""}`;
  }
  await propose();
  await decide({ kind: "approve" }); // Naik Kepercayaan: tidak ada pelanggan atau misi yang menunggunya.
  expect(await impact()).toMatchObject({
    decided: { today: 3, week: 4 },
    medianMs: { today: 40_000, week: 70_000 }, // 10, 40, 130 detik. Dengan yang kemarin: 10, 40, 100, 130, jadi tengahnya (40 + 100) / 2.
  });
});
