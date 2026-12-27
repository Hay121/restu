import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { listApprovals } from "@/agent/approvals/read";
import type { LlmRequest } from "@/agent/llm/client";
import { DEFAULT_ACTIONS } from "@/agent/policy/mandate";
import { readStage } from "@/agent/trace/stage";
import { customers, orders, tenants } from "@/db/schema";
import { call, freshStore, script, send, work } from "./agent-helpers";

// Yang dibaca pemilik di layarnya: kartu yang menunggu, yang sudah diputuskan, dan keputusannya di Jejak.
const { inStore, say, startRun, setMandate, decide } = freshStore();
const draft = call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty: 5 }] });
const discount = (percent: number) => call("apply_discount", { order_code: "KTH-1016", percent });
const reply = { calls: [send("Siap, Kak.")] };

// quote_id yang baru dibaca model dari hasil cek ongkir.
function quoteOf({ messages }: LlmRequest, service: string) {
  const last = messages.at(-1);
  const output = last?.role === "tool" ? (last.results[0]?.output as { data: { options: { quote_id: string; service: string }[] } }) : null;
  return output?.data.options.find((option) => option.service === service)?.quote_id;
}

async function askForDiscount(percent = 20, name = "Dimas Aryo") {
  const run = await startRun("Halimun 5 ya, diskon dong", name);
  const llm = script({ calls: [draft] }, { calls: [discount(percent)] }, reply);
  await work(run, llm);
  return { ...run, resume: () => work(run, llm) };
}
const cards = (minutesLater = 0) => inStore((tx) => listApprovals(tx, new Date(Date.now() + minutesLater * 60_000)));
const stageOf = (name: string) =>
  inStore(async (tx) => {
    const [customer] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.displayName, name));
    return (await readStage(tx, customer?.id ?? "")).view;
  });
const discountIn = (view: Awaited<ReturnType<typeof stageOf>>) =>
  view.runs[0]?.events.find((event) => event.kind === "tool" && event.name === "apply_discount");

it("kartu yang menunggu tampil untuk semua pelanggan, dan layar bertanya sesekali sampai diputuskan", async () => {
  await askForDiscount();
  const view = await stageOf("Dimas Aryo");
  expect(view).toMatchObject({ activity: "waiting", askAgainMs: 5_000 });
  expect(view.approvals).toMatchObject([
    {
      status: "pending",
      customerName: "Dimas Aryo",
      reason: "Untuk tes.",
      ruleId: "MND-DISC",
      policyReason: "Di atas batas diskon otomatis 10%.",
      minutesLeft: 30,
      minutesGiven: 30,
      newMessages: [],
      decidedAt: null,
      outcome: null,
      card: { title: "Beri diskon 20% untuk pesanan KTH-1016" },
    },
  ]);
  expect(discountIn(view)).toMatchObject({ state: "running", approval: { status: "pending", time: null, change: null } });
  const cardless = view.runs[0]?.events.filter((event) => event.kind === "tool" && event.approval === null);
  expect(cardless, "langkah lain di Jejak tidak ikut membawa kartunya").toMatchObject([{ name: "upsert_draft_order" }]);
  expect(await stageOf("Sari Wulandari")).toMatchObject({ activity: "idle", askAgainMs: 5_000, approvals: [{ customerName: "Dimas Aryo" }] });
});

it("sisa waktunya dihitung server dan tidak pernah negatif", async () => {
  await askForDiscount();
  expect((await cards(2))[0]).toMatchObject({ minutesLeft: 28, minutesGiven: 30 });
  expect((await cards(45))[0]).toMatchObject({ minutesLeft: 0, minutesGiven: 30 });
});

it("keputusan pemilik terlihat di kartu dan di Jejak, dan hasilnya menyusul sesudah dikerjakan", async () => {
  const { resume } = await askForDiscount();
  await decide({ kind: "approve", value: 15 });
  const decided = { status: "edited_approved", card: { title: "Beri diskon 15% untuk pesanan KTH-1016" }, asked: "20%", change: "15%", decidedAt: expect.stringMatching(/^\d\d\.\d\d$/) };
  expect(await cards()).toMatchObject([{ ...decided, outcome: null }]);
  await resume();
  expect(await cards()).toMatchObject([
    { ...decided, outcome: { isDone: true, text: "Diskon 15% untuk KTH-1016. Total jadi Rp361.250" } },
  ]);
  const view = await stageOf("Dimas Aryo");
  expect(view).toMatchObject({ activity: "idle", askAgainMs: null });
  expect(discountIn(view)).toMatchObject({ state: "done", approval: { status: "edited_approved", change: "15%" }, sentence: "Diskon 15% untuk KTH-1016. Total jadi Rp361.250" });
});

it("pertanyaan ditandai di kartu dan di Jejak, dan jawabannya tampil di keduanya", async () => {
  const run = await startRun("Bisa jadi kado?");
  const llm = script({ calls: [call("ask_owner", { question: "Boleh dikirim sebagai kado?" })] }, reply);
  await work(run, llm);
  expect(await cards()).toMatchObject([{ isQuestion: true, status: "pending", card: { title: "Boleh dikirim sebagai kado?" } }]);
  await decide({ kind: "approve", value: "Boleh" });
  await work(run, llm);
  expect(await cards()).toMatchObject([{ status: "approved", change: "Boleh", outcome: { isDone: true, text: "Restu sudah membaca jawabanmu." } }]);
  const [event] = (await stageOf("Sari Wulandari")).runs[0]?.events.filter(({ kind }) => kind === "tool") ?? [];
  expect(event).toMatchObject({ sentence: "Boleh dikirim sebagai kado?", approval: { isQuestion: true, status: "approved", change: "Boleh" } });
});

it("catatan penolakan tampil, tanpa hasil karena tidak ada yang dikerjakan", async () => {
  const { resume } = await askForDiscount();
  await decide({ kind: "reject", note: "Harganya sudah pas" });
  await resume();
  expect(await cards()).toMatchObject([{ status: "rejected", note: "Harganya sudah pas", change: null, outcome: null }]);
  expect(discountIn(await stageOf("Dimas Aryo"))).toMatchObject({ approval: { status: "rejected", note: "Harganya sudah pas" } });
});

it("yang disetujui tetapi tidak jadi dikerjakan menyebut sebabnya", async () => {
  const stale = await askForDiscount();
  await inStore((tx) => tx.update(orders).set({ subtotalIdr: 850_000, totalIdr: 850_000 }).where(eq(orders.code, "KTH-1016")));
  await decide({ kind: "approve" });
  await stale.resume();
  expect((await cards())[0]?.outcome).toEqual({ isDone: false, text: "Keadaannya sudah berubah sejak kartu ini dibuat, jadi tidak dikerjakan." });

  const stopped = await askForDiscount(19);
  await decide({ kind: "approve" });
  await inStore((tx) => tx.update(tenants).set({ agentPaused: true }));
  await stopped.resume();
  expect((await cards())[0]?.outcome).toEqual({ isDone: false, text: "Tidak dikerjakan, karena pekerjaannya berhenti lebih dulu." });
});

it("pesan susulan pelanggan ikut tampil di kartunya", async () => {
  await askForDiscount();
  await say("Eh, tidak jadi deh", "Dimas Aryo");
  expect((await cards())[0]?.newMessages).toEqual(["Eh, tidak jadi deh"]);
});

it("kartu draf dan tagihan menyebut layanan kurir dan diskon yang ikut", async () => {
  const items = [{ sku: "KTH-HLM-200", qty: 5 }];
  const destination = { recipient: "Dimas Aryo", street: "Jl. Contoh No. 5", city: "Bogor", postal_code: "16680" };
  const rates = { calls: [call("check_shipping_rates", { items, postal_code: "16680" })] };
  const complete = (request: LlmRequest) => ({ calls: [call("upsert_draft_order", { items, destination, shipping_quote_id: quoteOf(request, "instan") })] });
  const latest = async () => (await cards())[0]?.card.impact;

  await work(await startRun("Halimun 5, kirim instan ya, diskon 10%", "Dimas Aryo"), script(rates, complete, { calls: [discount(10)] }, reply));
  await setMandate({ actions: { ...DEFAULT_ACTIONS, upsert_draft_order: "ask", create_payment_link: "ask" } });
  const lines = [{ label: "Kurir", after: "instan (simulasi)" }, { label: "Diskon", after: "10% (Rp42.500)" }];

  const draftRun = await startRun("Jadi pesan ya", "Dimas Aryo");
  const llm = script(rates, complete, { calls: [call("create_payment_link", { order_code: "KTH-1016" })] }, reply);
  await work(draftRun, llm);
  expect(await latest()).toEqual(expect.arrayContaining(lines));
  await decide({ kind: "approve" });
  await work(draftRun, llm);
  expect((await cards())[0]?.card.title).toBe("Tagih Rp400.500 untuk pesanan KTH-1016");
  expect(await latest()).toEqual(expect.arrayContaining(lines));
});

it("yang menunggu selalu di atas, dari yang paling cepat habis, lalu lima keputusan terakhir", async () => {
  const askToSave = async (name: string, ttlMinutes: number) => {
    await setMandate({ autonomy_level: "dampingi", approval: { ttl_minutes: ttlMinutes } });
    await work(await startRun("Halimun 1", name), script({ calls: [call("upsert_draft_order", { items: [{ sku: "KTH-HLM-200", qty: 1 }] })] }));
  };
  for (const name of ["Mbak Intan", "Bu Ratna", "Sari Wulandari", "Fajar Nugroho", "Lia Kusuma", "Yoga Pratama"]) {
    await askToSave(name, 30);
    await decide({ kind: "reject" });
  }
  await askToSave("Dimas Aryo", 30);
  await askToSave("Pembeli Iseng", 10);
  expect((await cards()).map(({ status, customerName }) => `${status} ${customerName}`)).toEqual([
    "pending Pembeli Iseng",
    "pending Dimas Aryo",
    ...["Yoga Pratama", "Lia Kusuma", "Fajar Nugroho", "Sari Wulandari", "Bu Ratna"].map((name) => `rejected ${name}`),
  ]);
});
