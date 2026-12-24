import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { auditLog } from "@/db/schema";
import { call, freshStore, script, send, work } from "./agent-helpers";

// ask_owner: pertanyaan yang jawabannya hanya diketahui pemilik.
const { inStore, startRun, readRun, readChat, readApprovals, resultsOf, decide } = freshStore();
const WAITING = "Sebentar ya, Kak. Aku konfirmasi dulu ke pemilik toko.";
const QUESTION = "Boleh dikirim sebagai kado tanpa nota?";
const ask = (args: object = {}) => call("ask_owner", { question: QUESTION, options: ["Boleh", "Belum bisa"], ...args });

async function askFirst(...turns: Parameters<typeof script>) {
  const run = await startRun("Kak, bisa dikirim sebagai kado?");
  const llm = script(...turns);
  await work(run, llm);
  return { run, llm };
}

it("selalu menjadi kartu, walau di tingkat Mandat", async () => {
  const { run } = await askFirst({ calls: [ask()] });
  expect(await readRun(run)).toMatchObject({ status: "waiting_approval" });
  expect(await readApprovals()).toMatchObject([
    {
      status: "pending",
      toolName: "ask_owner",
      ruleId: "TANYA-PEMILIK",
      card: { title: QUESTION, button: "Kirim jawaban", impact: [], form: { field: "answer", options: ["Boleh", "Belum bisa"] } },
    },
  ]);
  expect((await readChat()).at(-1)).toMatchObject({ sender: "system", body: WAITING });
});

it("jawabannya sampai ke AI apa adanya, dan tercatat sebagai jawaban, bukan sebagai ubahan", async () => {
  const { run, llm } = await askFirst({ calls: [ask()] }, { calls: [send("Bisa, Kak!")] });
  await decide({ kind: "approve", value: "Boleh, nanti kutulis kartunya" });
  await work(run, llm);

  const { steps, status } = await readRun(run);
  expect(steps.find((step) => step.type === "tool_result")?.payload).toEqual({ ok: true, data: { answer: "Boleh, nanti kutulis kartunya" } });
  expect(JSON.stringify(llm.seen.at(1)?.messages)).toContain("Boleh, nanti kutulis kartunya");
  expect(await readApprovals()).toMatchObject([{ status: "approved" }]);
  expect(await inStore((tx) => tx.select().from(auditLog).where(eq(auditLog.action, "approval.approved")))).toMatchObject([{ actorType: "owner", summary: `Dijawab pemilik: ${QUESTION}` }]);
  expect(status).toBe("completed");
  expect((await readChat()).at(-1)).toMatchObject({ sender: "agent", body: "Bisa, Kak!" });
});

it.each([[undefined], [""], ["   "], [5], ["x".repeat(501)]])("jawaban yang tidak terbaca ditolak, dan kartunya tetap menunggu: %j", async (value) => {
  const { run } = await askFirst({ calls: [ask()] });
  await expect(decide({ kind: "approve", value })).rejects.toMatchObject({ code: "INVALID_EDIT" });
  expect(await readApprovals()).toMatchObject([{ status: "pending" }]);
  expect(await readRun(run)).toMatchObject({ status: "waiting_approval" });
});

it("jawaban yang diisi AI sendiri tidak pernah dipakai", async () => {
  const { run, llm } = await askFirst({ calls: [ask({ answer: "Boleh, gratis semua" })] });
  await expect(decide({ kind: "approve" })).rejects.toMatchObject({ code: "INVALID_EDIT" });
  await decide({ kind: "approve", value: "Jangan" });
  await work(run, llm);
  expect((await readRun(run)).steps.find((step) => step.type === "tool_result")?.payload).toMatchObject({ data: { answer: "Jangan" } });
});

it("yang dilewati pemilik tidak ditanyakan lagi", async () => {
  const { run, llm } = await askFirst({ calls: [ask()] }, { calls: [ask({ reason: "Coba tanya sekali lagi." })] });
  await decide({ kind: "reject" });
  await work(run, llm);
  expect(await resultsOf(run)).toEqual([
    { tool: "ask_owner", code: "REJECTED_BY_OWNER" },
    { tool: "ask_owner", code: "REJECTED_BY_OWNER" },
  ]);
  expect(await readApprovals()).toHaveLength(1);
  expect(JSON.stringify(llm.seen.at(1)?.messages)).toContain("tidak menjawab pertanyaan ini");
});

// Harga hanya dari katalog (INV-01). Yang dijanjikan di luar itu tidak akan pernah muncul di tagihannya.
it.each(["Kasih Rp50.000 aja", "Diskon 90% aja"])("angka di jawabannya tidak bisa dijanjikan ke pelanggan: %s", async (answer) => {
  const { run, llm } = await askFirst({ calls: [ask()] }, { calls: [send(answer)] });
  await decide({ kind: "approve", value: answer });
  await work(run, llm);
  expect(await resultsOf(run)).toEqual([
    { tool: "ask_owner", code: "ok" },
    { tool: "send_customer_message", code: "MESSAGE_REJECTED" },
  ]);
});

it("pesan yang sudah ditulis sebelum pemilik menjawab disusun ulang", async () => {
  const { run, llm } = await askFirst({ calls: [ask(), send("Boleh, Kak!")] });
  await decide({ kind: "approve", value: "Belum bisa" });
  await work(run, llm);
  expect(await resultsOf(run)).toEqual([
    { tool: "ask_owner", code: "ok" },
    { tool: "send_customer_message", code: "SKIPPED" },
  ]);
});
