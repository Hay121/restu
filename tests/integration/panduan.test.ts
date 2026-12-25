import { desc, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { demoScript } from "@/agent/llm/demo-script";
import { pauseAgent, resumeAgent } from "@/agent/runtime/control";
import type { RunRef } from "@/agent/runtime/history";
import { startMission } from "@/agent/runtime/missions";
import { readStage } from "@/agent/trace/stage";
import { approvals, customers, payments } from "@/db/schema";
import { listDoneSteps } from "@/domain/demo/guide";
import { makeSampleProof } from "@/domain/demo/sample-proof";
import { GUIDE, listGuide, MISSION_TEMPLATES } from "@/domain/demo/scenarios";
import { pauseStore } from "@/domain/store/pause";
import { freshStore, saveDraft, work } from "./agent-helpers";

// Centang di Panduan berasal dari catatan toko: langkahnya harus benar-benar terjadi, siapa pun yang memulainya.
const { inStore, storeId, say, startRun, tryToStart, readRun, decide, pay } = freshStore();
const done = () => inStore(listDoneSteps);

async function begin(number: number) {
  const { customer, text = "", hasProof } = GUIDE.find((step) => step.number === number) ?? {};
  const [sender] = await inStore((tx) => tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, customer ?? "")));
  return startRun(text, customer, (hasProof && (await makeSampleProof(storeId(), sender?.id ?? ""))) || undefined);
}
async function start(number: number) {
  const run = await begin(number);
  await work(run, demoScript);
  return run;
}
const beginMission = () => startMission(storeId(), GUIDE.find(({ number }) => number === 5)?.text ?? "");
async function approve(run: RunRef, value?: unknown) {
  await decide({ kind: "approve", value });
  await work(run, demoScript);
}

it("toko baru belum tercentang, walau isi contohnya sudah berisi pesanan lunas dan kiriman", async () => {
  expect(await done()).toEqual([]);
});

it("tiap langkah tercentang begitu terjadi, bukan begitu teksnya terkirim", async () => {
  await say(GUIDE[0]?.text ?? "");
  expect(await done()).toEqual([]);
  const { conversationId } = await say("Itu saja ya kak.");
  const first = await tryToStart(conversationId);
  if (!first) throw new Error("Run tidak dibuat.");
  await work(first, demoScript);
  expect(await done()).toEqual([]); // Naskahnya tidak membaca susulan itu, jadi tidak ada tagihan.

  await start(1);
  expect(await done()).toEqual([1]);

  const discount = await start(2);
  expect(await done()).toEqual([1]); // Kartunya masih menunggu pemilik.
  await approve(discount, 15);
  expect(await done()).toEqual([1, 2]);

  const [bill] = await inStore((tx) => tx.select().from(payments).where(eq(payments.amountIdr, 204_000)).orderBy(desc(payments.createdAt)).limit(1));
  const [paidConversation] = await pay(bill?.providerRef ?? "");
  expect(await done()).toEqual([1, 2]); // Lunas, tetapi kurirnya belum dipesan.
  const courier = await tryToStart(paidConversation ?? "");
  if (!courier) throw new Error("Run tidak dibuat.");
  await work(courier, demoScript);
  expect(await done()).toEqual([1, 2, 3]);

  await start(4);
  expect(await done()).toEqual([1, 2, 3, 4]);

  const mission = await beginMission();
  await work(mission, demoScript);
  expect(await done()).toEqual([1, 2, 3, 4]); // Pesan massalnya masih menunggu pemilik.
  await approve(mission);
  expect(await readRun(mission)).toMatchObject({ status: "completed" });
  expect(await done()).toEqual([1, 2, 3, 4, 5]);

  await start(6);
  await start(7);
  expect(await done()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  await start(8);
  expect(await done()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  await pauseAgent(storeId());
  await resumeAgent(storeId());
  expect(await done()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const [anyone] = await inStore((tx) => tx.select({ id: customers.id }).from(customers).limit(1));
  expect((await inStore((tx) => readStage(tx, anyone?.id ?? ""))).view.guideDone).toHaveLength(GUIDE.length);
});

it("yang mirip tetapi bukan langkahnya tidak ikut tercentang", async () => {
  // Draf tanpa tagihan, jeda oleh sekring, dan kartu diskon yang ditarik karena tokonya dijeda.
  const { conversationId } = await say("Halo kak");
  await inStore((tx) => saveDraft(tx, { tenantId: storeId(), conversationId, name: "Sari Wulandari" }));
  await inStore((tx) => pauseStore(tx, storeId(), "Refund otomatis hari ini sudah 5 kali."));
  expect(await done()).toEqual([]);
  await resumeAgent(storeId());
  await start(2);
  await inStore((tx) => tx.update(approvals).set({ status: "cancelled", decidedAt: new Date() }));
  expect(await done()).toEqual([]);
});

it("misi lain bukan langkah menagih, dan pesan massal yang ditolak pemilik tetap dihitung", async () => {
  await work(await startMission(storeId(), MISSION_TEMPLATES[1].text), demoScript);
  expect(await done()).toEqual([]);
  const mission = await beginMission();
  await work(mission, demoScript);
  await decide({ kind: "reject" });
  await work(mission, demoScript);
  expect(await done()).toEqual([5]);
});

it("diskon yang ditolak pemilik tetap dihitung, karena pemiliklah yang memutuskan", async () => {
  const run = await start(2);
  await decide({ kind: "reject" });
  await work(run, demoScript);
  expect(await done()).toEqual([2]);
});

// Dimas juga mendapat tagihan sesudah diskonnya disetujui, padahal langkah pertama milik Sari.
it("diskon yang disetujui apa adanya hanya mencentang langkah diskon", async () => {
  await approve(await start(2));
  expect(await done()).toEqual([2]);
});

it("kartu yang direstui untuk hal lain bukan langkah diskon", async () => {
  const mission = await beginMission();
  await work(mission, demoScript);
  await approve(mission);
  expect(await done()).toEqual([5]);
});

it.each([4, 6, 7])("langkah %s belum tercentang selama Restu masih mengerjakannya", async (number) => {
  const run = await begin(number);
  expect(await done()).toEqual([]);
  await work(run, demoScript);
  expect(await done()).toEqual([number]);
});

it("langkahnya bernomor urut, dan yang fiturnya dimatikan ikut hilang", () => {
  expect(GUIDE.map(({ number }) => number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(listGuide({ mayAttachProof: true })).toEqual(GUIDE);
  expect(listGuide({ mayAttachProof: false }).map(({ number }) => number)).toEqual([1, 2, 3, 4, 5, 6, 8, 9]);
});
