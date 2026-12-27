import { describe, expect, it, onTestFinished } from "vitest";
import { listCards, listHistory } from "@/agent/console/decisions";
import { workOn } from "@/agent/runtime/triggers";
import { agentRuns, approvals } from "@/db/schema";
import { DISCOUNT_SCENARIO } from "@/domain/demo/scenarios";
import { env } from "@/lib/env";
import { freshStore } from "./agent-helpers";

const { storeId, inStore, say, decide, propose } = freshStore();
const cards = () => inStore((tx) => listCards(tx));
const decided = () => inStore((tx) => listHistory(tx, "diputuskan"));
const lapsed = () => inStore((tx) => listHistory(tx, "kedaluwarsa"));

// Kartu diskon untuk Dimas, seperti di skenario 2.
async function askDiscount() {
  const conversation = { tenantId: storeId(), ...(await say(DISCOUNT_SCENARIO.text, "Dimas Aryo")) };
  await workOn(conversation);
  return conversation;
}

it("kartu yang menunggu membawa run dan percakapan asalnya", async () => {
  const { conversationId } = await askDiscount();
  const [run] = await inStore((tx) => tx.select({ id: agentRuns.id }).from(agentRuns));
  expect(await cards()).toMatchObject([{ status: "pending", customerName: "Dimas Aryo", conversationId, runId: run?.id }]);
  expect(await decided()).toEqual([]);
  expect(await lapsed()).toEqual([]);
});

it("alasan penolakan hanya bisa disimpan sebagai catatan bila fiturnya menyala", async () => {
  await askDiscount();
  expect(await cards()).toMatchObject([{ canSaveNote: true }]);
  const config = env();
  config.FEATURE_TRUST = false;
  onTestFinished(() => void (config.FEATURE_TRUST = true));
  expect(await cards()).toMatchObject([{ canSaveNote: false }]);
});

describe("usulan Naik Kepercayaan", () => {
  const nobody = { runId: null, conversationId: null, customerId: null, customerName: null };

  it("menunggu bersama kartu lain, tanpa run dan pelanggan, lalu masuk riwayat", async () => {
    await askDiscount();
    await propose();
    expect((await cards()).map(({ isProposal }) => isProposal)).toEqual([false, true]);
    expect((await cards())[1]).toMatchObject({ ...nobody, isQuestion: false, newMessages: [], card: { title: "Naikkan batas diskon otomatis dari 10% jadi 20%" } });

    await decide({ kind: "approve" });
    expect(await decided()).toMatchObject([{ ...nobody, status: "approved", isProposal: true, change: null, outcome: null }]);
  });

  it("yang lewat waktunya ada di daftar lain", async () => {
    await propose();
    await decide({ kind: "approve" }, new Date(Date.now() + 86_400_000));
    expect(await lapsed()).toMatchObject([{ ...nobody, status: "expired", isProposal: true }]);
  });
});

describe("riwayat keputusan", () => {
  it("menyebut yang diubah pemilik, lalu hasilnya sesudah dikerjakan", async () => {
    const conversation = await askDiscount();
    await decide({ kind: "approve", value: 15 });
    expect(await decided()).toMatchObject([{ status: "edited_approved", via: "web", title: "Beri diskon 15% untuk pesanan KTH-1016", asked: "20%", change: "15%", customerName: "Dimas Aryo", decidedAt: expect.stringMatching(/ WIB$/), outcome: null }]);
    await workOn(conversation);
    expect(await decided()).toMatchObject([{ outcome: { isDone: true, text: expect.stringContaining("Diskon 15%") } }]);
  });

  it("menyimpan alasan penolakannya", async () => {
    await askDiscount();
    await decide({ kind: "reject", note: "Harganya sudah pas" });
    expect(await decided()).toMatchObject([{ status: "rejected", note: "Harganya sudah pas", outcome: null }]);
    expect(await lapsed()).toEqual([]);
  });

  it("yang tidak sempat diputuskan ada di daftar lain", async () => {
    await askDiscount();
    await decide({ kind: "approve" }, new Date(Date.now() + 86_400_000)); // Dibuka lagi sesudah waktunya habis.
    expect(await lapsed()).toMatchObject([{ status: "expired", via: null, outcome: null }]);
    expect(await decided()).toEqual([]);
  });

  it("kartu dari misi ikut terbaca walau tidak punya pelanggan, dan yang terbaru di atas", async () => {
    await askDiscount();
    await decide({ kind: "reject" });
    await inStore(async (tx) => {
      const tenantId = storeId();
      const [run] = await tx.insert(agentRuns).values({ tenantId, triggerType: "owner_mission", scope: "mission", goal: "Tagih", status: "completed", mandateVersion: 1, autonomyLevel: "mandat" }).returning();
      const card = { title: "Kirim pengingat ke 2 pelanggan", button: "Kirim", risk: "sedang" as const, undo: "Tidak bisa ditarik.", impact: [], evidence: [], quote: null, form: null };
      const answer = { status: "approved" as const, decidedAt: new Date(Date.now() + 1_000), expiresAt: new Date(), seal: "uji" };
      await tx.insert(approvals).values({ tenantId, runId: run?.id ?? "", callId: "p1", toolName: "send_customer_message", args: {}, ruleId: "UJI", policyReason: "Uji.", card, ...answer });
    });
    expect(await decided()).toMatchObject([
      { customerId: null, customerName: null, conversationId: null, outcome: { isDone: false, text: "Tidak dikerjakan, karena pekerjaannya berhenti lebih dulu." } },
      { customerName: "Dimas Aryo" },
    ]);
  });
});
