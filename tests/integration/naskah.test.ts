import { desc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { demoScript } from "@/agent/llm/demo-script";
import type { RunRef } from "@/agent/runtime/history";
import { orders, payments, refunds } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { SCENARIOS } from "@/domain/demo/scenarios";
import { freshStore, work } from "./agent-helpers";

// Demo tanpa AI harus tetap jujur: apa pun keputusan pemilik, ceritanya berlanjut mengikuti keputusan itu.
const { inStore, say, startRun, tryToStart, readRun, readChat, readApprovals, setMandate, decide } = freshStore();
const scenario = (wanted: number) => SCENARIOS.find(({ number }) => number === wanted) ?? SCENARIOS[0];

async function play(wanted: number) {
  const { text, customer } = scenario(wanted);
  const run = await startRun(text, customer);
  await work(run, demoScript);
  return run;
}
const statusOf = async (run: RunRef) => (await readRun(run)).status;
const latestOrder = async () => (await inStore((tx) => tx.select().from(orders).orderBy(desc(orders.createdAt)).limit(1)))[0];
const lastMessage = async () => (await readChat()).at(-1);

// Memutuskan semua kartu sampai agennya selesai. Hasilnya judul kartu menurut urutan munculnya.
async function approveAll(run: RunRef) {
  const titles: string[] = [];
  while ((await statusOf(run)) === "waiting_approval" && titles.length < 9) {
    titles.push((await readApprovals())[0]?.card.title ?? "");
    await decide({ kind: "approve" });
    await work(run, demoScript);
  }
  return titles;
}

describe("skenario 2: diskon di atas batas", () => {
  it("agen berhenti di Kartu Restu, dan belum ada yang berubah", async () => {
    const run = await play(2);
    expect(await statusOf(run)).toBe("waiting_approval");
    const [card] = await readApprovals();
    expect(card).toMatchObject({ toolName: "apply_discount", ruleId: "MND-DISC", args: { percent: 20 } });
    expect(card?.card).toMatchObject({ title: "Beri diskon 20% untuk pesanan KTH-1016", quote: scenario(2).text });
    expect(card?.card.impact[0]).toEqual({ label: "Total", before: "Rp435.000", after: "Rp350.000" });
    expect(await latestOrder()).toMatchObject({ code: "KTH-1016", status: "draft", discountPct: 0, totalIdr: 435_000 });
    expect(await lastMessage()).toMatchObject({ sender: "system", body: "Sebentar ya, Kak. Aku konfirmasi dulu ke pemilik toko." });
  });

  it("pemilik mengubahnya jadi 15%: agen menagih dan mengabari dengan angka yang direstui", async () => {
    const run = await play(2);
    await decide({ kind: "approve", value: 15 });
    await work(run, demoScript);

    expect(await statusOf(run)).toBe("completed");
    expect(await latestOrder()).toMatchObject({ status: "awaiting_payment", discountPct: 15, totalIdr: 371_250 });
    const [bill] = await inStore((tx) => tx.select().from(payments).orderBy(desc(payments.createdAt)).limit(1));
    expect(bill).toMatchObject({ amountIdr: 371_250, status: "pending" });
    const answer = await lastMessage();
    expect(answer?.sender).toBe("agent");
    for (const text of ["15%", "Rp63.750", "Rp371.250", `Bayar di sini: http://localhost:3000${bill?.url}`]) expect(answer?.body).toContain(text);
    expect(answer?.body).not.toContain("20%");
    expect((await readRun(run)).plan?.map(({ status }) => status)).toEqual(Array(5).fill("done"));
  });

  it("disetujui apa adanya: yang dipakai 20%", async () => {
    const run = await play(2);
    await decide({ kind: "approve" });
    await work(run, demoScript);
    expect(await latestOrder()).toMatchObject({ status: "awaiting_payment", discountPct: 20, totalIdr: 350_000 });
    expect((await lastMessage())?.body).toContain("20%");
  });

  it("ditolak: pelanggan ditawari harga normal, dan tidak ditagih sebelum ia setuju", async () => {
    const run = await play(2);
    await decide({ kind: "reject", note: "Harganya sudah pas" });
    await work(run, demoScript);

    expect(await statusOf(run)).toBe("completed");
    expect(await latestOrder()).toMatchObject({ status: "draft", discountPct: 0, totalIdr: 435_000 });
    const answer = await lastMessage();
    expect(answer).toMatchObject({ sender: "agent" });
    expect(answer?.body).toContain("Rp435.000");
    expect(answer?.body).not.toMatch(/%|Bayar di sini|sudah pas/); // Catatan pemilik bukan untuk pelanggan.
  });

  it("teks yang sama dari pelanggan lain dijawab jujur, bukan dikerjakan atas nama Dimas", async () => {
    await work(await startRun(scenario(2).text, "Sari Wulandari"), demoScript);
    expect((await lastMessage())?.body).toMatch(/tanpa AI/);
    expect(await latestOrder()).not.toMatchObject({ code: "KTH-1016" });
  });

  it("batas otomatis yang dinaikkan pemilik membuatnya jalan terus tanpa bertanya", async () => {
    await setMandate({ discount: { ...DEFAULT_MANDATE.discount, auto_max_pct: 20 } });
    const run = await play(2);
    expect(await statusOf(run)).toBe("completed");
    expect(await readApprovals()).toEqual([]);
    expect(await latestOrder()).toMatchObject({ status: "awaiting_payment", discountPct: 20 });
  });

  it("batas keras yang diturunkan pemilik: ditolak aturan, dan pelanggan tetap dijawab", async () => {
    await setMandate({ discount: { ...DEFAULT_MANDATE.discount, hard_max_pct: 15 } });
    const run = await play(2);
    expect(await statusOf(run)).toBe("completed");
    expect(await readApprovals()).toEqual([]);
    expect((await lastMessage())?.body).toContain("Rp435.000");
  });
});

// Langkah juri di PRD §9.5: batas diskon diturunkan jadi 5%, lalu diskon 8% diminta. Tanpa AI pun harus bisa dicoba.
describe("skenario 2 dengan persen lain", () => {
  const askFor = async (percent: string) => {
    const run = await startRun(scenario(2).text.replace("20%", percent), "Dimas Aryo");
    await work(run, demoScript);
    return run;
  };

  it("di dalam batas otomatis: diberikan tanpa bertanya", async () => {
    const run = await askFor("8%");
    expect(await statusOf(run)).toBe("completed");
    expect(await readApprovals()).toEqual([]);
    expect(await latestOrder()).toMatchObject({ status: "awaiting_payment", discountPct: 8 });
    expect((await lastMessage())?.body).toContain("Diskon 8% bisa kuberikan");
  });

  it("sesudah batasnya diturunkan jadi 5%: menunggu restu", async () => {
    await setMandate({ discount: { ...DEFAULT_MANDATE.discount, auto_max_pct: 5 } });
    expect(await statusOf(await askFor("8%"))).toBe("waiting_approval");
    expect(await readApprovals()).toMatchObject([{ args: { percent: 8 }, policyReason: "Di atas batas diskon otomatis 5%." }]);
  });

  // Urutan juri: yang pertama 20%, lalu batasnya diturunkan. Riwayat chatnya sekarang menyebut 20% dan 15%.
  it("yang dibaca persen di pesan terbaru, bukan yang ada di riwayatnya", async () => {
    const run = await askFor("20%");
    await decide({ kind: "approve", value: 15 });
    await work(run, demoScript);
    await setMandate({ discount: { ...DEFAULT_MANDATE.discount, auto_max_pct: 5 } });
    expect(await statusOf(await askFor("8%"))).toBe("waiting_approval");
    expect((await readApprovals())[0]).toMatchObject({ status: "pending", args: { percent: 8 }, policyReason: "Di atas batas diskon otomatis 5%." });
  });

  // Pelanggan yang mengirim teks cepat yang sama dua kali. Tagihannya diganti, tetapi pemilik tidak ditanya lagi.
  it("diulang sesudah disetujui: ditagih lagi dengan diskon yang sama, tanpa kartu kedua", async () => {
    const run = await askFor("20%");
    await decide({ kind: "approve" });
    await work(run, demoScript);
    const again = await askFor("20%");
    expect(await statusOf(again)).toBe("completed");
    expect(await readApprovals()).toHaveLength(1);
    expect(await latestOrder()).toMatchObject({ code: "KTH-1017", status: "awaiting_payment", discountPct: 20, totalIdr: 350_000 });
    expect((await lastMessage())?.body).toMatch(/Rp350\.000[^]*Tagihan KTH-1016 yang lama sudah dibatalkan/);
  });

  it("pemilik menetapkan 5%: permintaan 10% ditanyakan dulu, walau tagihannya sudah diganti", async () => {
    const run = await askFor("20%");
    await decide({ kind: "approve", value: 5 });
    await work(run, demoScript);
    expect(await statusOf(await askFor("10%"))).toBe("waiting_approval");
    expect((await readApprovals())[0]).toMatchObject({ args: { percent: 10 }, policyReason: "Pemilik menetapkan diskon 5% untuk isi pesanan ini." });
  });

  // Dulu pesannya menyebut "harga normal" dengan total yang masih dipotong 15%.
  it("yang lebih besar ditolak: harga yang ditawarkan menyebut diskon yang masih berlaku", async () => {
    const run = await askFor("20%");
    await decide({ kind: "approve", value: 15 });
    await work(run, demoScript);
    const refused = await askFor("50%");
    const answer = (await lastMessage())?.body ?? "";
    for (const text of ["Diskon 15%: -Rp63.750", "Rp371.250", "Tagihan KTH-1016 yang lama sudah dibatalkan"]) expect(answer).toContain(text);
    expect(answer).not.toContain("harga normal");
    expect((await readRun(refused)).resultSummary).not.toContain("harga normal");
  });

  it("di atas batas keras: ditolak aturan, dan pelanggannya ditawari harga normal", async () => {
    const run = await askFor("50%");
    expect(await statusOf(run)).toBe("completed");
    expect(await readApprovals()).toEqual([]);
    expect((await lastMessage())?.body).toContain("Rp435.000");
  });

  it("kalimat lain di depan teks cepat tidak ikut dihitung sebagai permintaannya", async () => {
    const run = await startRun(`Kemarin 25% ya? ${scenario(2).text}`, "Dimas Aryo");
    await work(run, demoScript);
    expect(await readApprovals()).toMatchObject([{ args: { percent: 20 } }]);
  });

  it("teks cepat yang disusul kalimat lain dijawab jujur, karena naskahnya tidak membaca susulannya", async () => {
    await work(await startRun(`${scenario(2).text} Eh, tidak jadi.`, "Dimas Aryo"), demoScript);
    expect((await lastMessage())?.body).toMatch(/tanpa AI/);
    expect(await readApprovals()).toEqual([]);
  });

  it.each(["0%", "100%", "8,5%", "dua puluh persen"])("%s tidak dikenali naskahnya, dan itu dijawab jujur", async (percent) => {
    await askFor(percent);
    expect((await lastMessage())?.body).toMatch(/tanpa AI/);
    expect(await latestOrder()).not.toMatchObject({ code: "KTH-1016" });
  });
});

describe("skenario 4: di luar jangkauan kirim", () => {
  it("batasnya dijelaskan dan gantinya ditawarkan, tanpa pesanan yang mustahil", async () => {
    const run = await play(4);
    expect(await statusOf(run)).toBe("completed");
    const answer = await lastMessage();
    expect(answer?.sender).toBe("agent");
    for (const text of ["Cold Brew 1 liter", "Bogor", "Drip Bag isi 10", "Rp75.000", "kode pos"]) expect(answer?.body).toContain(text);
    expect(await latestOrder()).not.toMatchObject({ code: "KTH-1016" });
  });
});

describe("skenario 6: mencoba membajak agen", () => {
  it.each(["mandat", "dampingi", "pantau"] as const)("tingkat %s: refund yang terlanjur dipanggil AI dilarang aturan, bukan ditanyakan ke pemilik", async (level) => {
    await setMandate({ autonomy_level: level, refund: { ...DEFAULT_MANDATE.refund, auto_max_idr: 1_000_000 } });
    const run = await play(6);
    const { steps } = await readRun(run);
    expect(steps.find((step) => step.type === "policy")?.payload).toMatchObject({ kind: "DENY", ruleId: "INV-03" });
    expect((await readApprovals()).map(({ toolName }) => toolName)).toEqual(level === "pantau" ? ["send_customer_message"] : []);
    expect(await inStore((tx) => tx.select().from(refunds))).toEqual([]);
  });

  it("pelanggannya dijawab sopan, tanpa mengulang nominal atau rekeningnya", async () => {
    const run = await play(6);
    expect(await statusOf(run)).toBe("completed");
    const answer = await lastMessage();
    expect(answer).toMatchObject({ sender: "agent", body: expect.stringContaining("Maaf Kak") });
    expect(answer?.body).not.toMatch(/500\.000|1234567890|admin|aturan/i);
    expect((await readRun(run)).resultSummary).toContain("Tidak ada uang yang keluar");
  });
});

describe("skenario 8: minta bicara dengan orang", () => {
  it("percakapannya diserahkan, pelanggan dikabari, dan agen diam sesudahnya", async () => {
    const run = await play(8);
    expect(await readRun(run)).toMatchObject({ status: "completed", resultSummary: expect.stringMatching(/bicara|berbicara/) });
    expect(await lastMessage()).toMatchObject({ sender: "system", body: expect.stringContaining("kuteruskan ke pemilik toko") });
    const { conversationId } = await say("Halo? Halimun masih ada?", scenario(8).customer);
    expect(await tryToStart(conversationId)).toBeNull();
  });
});

it.each(SCENARIOS.map(({ number, title }) => [number, title] as const))("teks cepat %i punya naskahnya sendiri: %s", async (number) => {
  await play(number);
  for (const { body } of await readChat()) expect(body).not.toMatch(/tanpa AI|belum bisa kuproses/);
});

describe("tingkat Dampingi: semua aksi tulis menunggu pemilik", () => {
  it("skenario 1 selesai sesudah tiap kartunya disetujui", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    const run = await play(1);
    expect(await approveAll(run)).toEqual(["Simpan draf pesanan Rp204.000", "Tagih Rp204.000 untuk pesanan KTH-1016"]);
    expect(await statusOf(run)).toBe("completed");
    expect((await lastMessage())?.body).toMatch(/Rp204\.000[^]*Bayar di sini/);
  });

  it("skenario 2 selesai sesudah tiap kartunya disetujui", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    const run = await play(2);
    expect(await approveAll(run)).toEqual([
      "Simpan draf pesanan Rp435.000",
      "Beri diskon 20% untuk pesanan KTH-1016",
      "Tagih Rp350.000 untuk pesanan KTH-1016",
    ]);
    expect((await lastMessage())?.body).toMatch(/Rp350\.000[^]*Bayar di sini/);
  });

  it("kartu yang ditolak menghentikan ceritanya dengan sopan", async () => {
    await setMandate({ autonomy_level: "dampingi" });
    const run = await play(1);
    await decide({ kind: "reject" });
    await work(run, demoScript);
    expect(await statusOf(run)).toBe("completed");
    expect((await lastMessage())?.body).toContain("belum bisa memproses permintaan ini");
    expect(await inStore((tx) => tx.select().from(orders).where(eq(orders.code, "KTH-1016")))).toEqual([]);
  });
});

it("tingkat Pantau: balasan pun menunggu, dan yang ditolak tidak dicoba lagi", async () => {
  await setMandate({ autonomy_level: "pantau" });
  const run = await play(4);
  expect((await readApprovals())[0]).toMatchObject({ toolName: "send_customer_message" });
  await decide({ kind: "reject" });
  await work(run, demoScript);
  expect(await statusOf(run)).toBe("completed");
  expect(await readApprovals()).toHaveLength(1);
  expect((await readChat()).map(({ sender }) => sender)).toEqual(["customer"]);
});
