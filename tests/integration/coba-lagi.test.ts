import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { withdrawApprovals } from "@/agent/approvals/decide";
import { LlmUnavailableError } from "@/agent/llm/chain";
import type { LlmClient } from "@/agent/llm/client";
import { release, replyAsOwner, retry, takeOver } from "@/agent/runtime/control";
import { listConversations } from "@/agent/runtime/conversations";
import { auditLog, messages } from "@/db/schema";
import { call, freshStore, openingOf, script, send, work } from "./agent-helpers";

// Pesan yang belum terjawab tetapi tidak akan dicoba agen dengan sendirinya.
const { inStore, storeId, say, startRun, tryToStart, readRun, readChat, readApprovals, setMandate } = freshStore();
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

const broken: LlmClient = { generate: () => Promise.reject(new LlmUnavailableError("utama: habis", "out_of_quota")) };
const conversation = async () => {
  const [first] = await inStore((tx) => listConversations(tx));
  if (!first) throw new Error("Belum ada percakapan.");
  return first;
};
const ref = async () => ({ tenantId: storeId(), conversationId: (await conversation()).id });
const start = async () => {
  const run = await tryToStart((await conversation()).id);
  if (!run) throw new Error("Run tidak dibuat.");
  return run;
};

it("run yang gagal tidak diulang sendiri, tetapi bisa dicoba lagi oleh pemilik", async () => {
  await work(await startRun("Halimun ada?"), broken);
  expect(await conversation()).toMatchObject({ activity: "stuck", unanswered: ["Halimun ada?"] });
  expect(await tryToStart((await conversation()).id)).toBeNull();

  await retry(await ref());
  expect(await conversation()).toMatchObject({ activity: "working" });
  const llm = script({ calls: [send("Ada, Kak.")] });
  await work(await start(), llm);
  expect(openingOf(llm)).toContain("<pesan_pelanggan>Halimun ada?</pesan_pelanggan>");
  expect(await conversation()).toMatchObject({ activity: "idle", unanswered: [] });
  const audits = await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "conversation.retried")));
  expect(audits).toMatchObject([{ actorType: "owner" }]);
});

it("pesan dari run yang gagal ikut dijawab begitu pelanggannya menulis lagi", async () => {
  await work(await startRun("Halimun dua, kirim ke Tebet"), broken);
  const llm = script({ calls: [send("Siap, Kak.")] });
  await work(await startRun("Halo?"), llm);
  expect(openingOf(llm)).toContain("<pesan_pelanggan>Halimun dua, kirim ke Tebet\nHalo?</pesan_pelanggan>");
  const saved = await inStore((tx) => tx.select().from(messages).where(eq(messages.sender, "customer")).orderBy(asc(messages.createdAt)));
  expect(saved).toMatchObject([{ attempts: 2, answeredAt: expect.any(Date) }, { attempts: 1, answeredAt: expect.any(Date) }]);
});

it("yang gagal sesudah sempat membalas tetap dianggap belum beres", async () => {
  const run = await startRun("Halimun ada? Kirim ke Tebet berapa?");
  const first = script({ calls: [send("Ada, Kak. Ongkirnya kucek dulu ya.")] });
  let turns = 0;
  await work(run, { generate: (request) => (turns++ === 0 ? first.generate(request) : broken.generate(request)) });
  expect((await readRun(run)).status).toBe("failed");
  expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer", "agent", "system"]);
  expect(await conversation()).toMatchObject({ activity: "stuck" });
});

describe("pesan susulan di run yang sama", () => {
  const [FIRST, SECOND] = ["Halimun ada?", "Boleh dikirim sebagai kado?"];
  const settled = { calls: [send("Ada, Kak.")] };
  const promised = { calls: [send("Ada, Kak. Ongkirnya kucek dulu ya.")] };
  const askOwner = { calls: [call("ask_owner", { question: "Boleh dikirim sebagai kado?" })] };
  // Susulannya datang selagi model menulis giliran keduanya.
  const interrupted = (turn: object) => async () => {
    await say(SECOND);
    return turn;
  };
  const finished = { text: "Stoknya sudah dijawab." };
  const looksUp = { calls: [call("search_products", { query: "halimun" })] };

  it("kartunya tidak membuka lagi pertanyaan yang sudah tuntas", async () => {
    await work(await startRun(FIRST), script(settled, interrupted(finished), askOwner));
    expect(await conversation()).toMatchObject({ activity: "waiting", unanswered: [SECOND] });
  });

  it("pertanyaan yang belum tuntas saat susulannya datang ikut dibuka", async () => {
    await work(await startRun(FIRST), script(promised, interrupted(looksUp), askOwner));
    expect(await conversation()).toMatchObject({ activity: "waiting", unanswered: [FIRST, SECOND] });
  });

  it("yang diserahkan ke pemilik juga hanya yang belum tuntas", async () => {
    await work(await startRun(FIRST), script(settled, interrupted(finished), { calls: [call("handover_to_human")] }));
    expect(await conversation()).toMatchObject({ isTakenOver: true, unanswered: [SECOND] });
  });

  it("begitu juga bila run-nya gagal", async () => {
    const run = await startRun(FIRST);
    const first = script(settled, interrupted(finished));
    let turns = 0;
    await work(run, { generate: (request) => (turns++ < 2 ? first.generate(request) : broken.generate(request)) });
    expect((await readRun(run)).status).toBe("failed");
    expect(await conversation()).toMatchObject({ activity: "stuck", unanswered: [SECOND] });
  });
});

it("kartu yang habis waktunya bisa dimintakan lagi", async () => {
  await setMandate({ autonomy_level: "dampingi" });
  const ask = { calls: [call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty: 1 }] })] };
  await work(await startRun("Halimun 1"), script(ask));
  await withdrawApprovals(storeId(), new Date(Date.now() + 3_600_000));
  expect(await conversation()).toMatchObject({ activity: "stuck" });

  await retry(await ref());
  await work(await start(), script(ask));
  expect((await readApprovals()).map(({ status }) => status)).toEqual(["pending", "expired"]);
});

it("yang sudah dihentikan tiga kali dimulai lagi dari hitungan nol", async () => {
  await say("Halimun ada?");
  await inStore((tx) => tx.update(messages).set({ attempts: 3 }));
  expect(await conversation()).toMatchObject({ activity: "stuck" });
  await retry(await ref());
  expect(await inStore((tx) => tx.select().from(messages))).toMatchObject([{ attempts: 0 }]);
  expect(await conversation()).toMatchObject({ activity: "working" });
});

it.each([
  ["sedang dikerjakan", async () => void (await startRun("Halimun ada?"))],
  ["baru datang", async () => void (await say("Halimun ada?"))],
  ["sudah dijawab agen", async () => work(await startRun("Halimun ada?"), script({ calls: [send("Ada, Kak.")] }))],
  ["memang tidak perlu dibalas", async () => work(await startRun("Makasih ya"), script({ text: "Tidak perlu dibalas." }, { text: "Tidak perlu dibalas." }))],
  ["sudah dibalas pemilik", async () => {
    await work(await startRun("Halimun ada?"), broken);
    await takeOver(await ref());
    await replyAsOwner({ ...(await ref()), text: "Ada, Kak.", messagesSeen: 1 });
    await release(await ref());
  }],
  ["sedang di tangan pemilik", async () => {
    await work(await startRun("Halimun ada?"), broken);
    await takeOver(await ref());
  }],
])("tidak ada yang perlu dicoba lagi bila pesannya %s", async (_case, prepare) => {
  await prepare();
  const before = await inStore((tx) => tx.select().from(messages));
  await expect(retry(await ref())).rejects.toMatchObject({ code: "NOTHING_TO_RETRY" });
  expect(await inStore((tx) => tx.select().from(messages))).toEqual(before);
});
