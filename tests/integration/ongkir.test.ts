import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { shippingQuotes } from "@/db/schema";
import { saveQuotes } from "@/domain/shipping/quotes";
import { mockShipping } from "@/integrations/shipping/mock";
import { call, freshStore, script, work } from "./agent-helpers";

// Tarif yang sama tidak ditanyakan berulang-ulang ke penyedianya selama masih berlaku (PRD §6.7).
const { inStore, storeId, startRun, readRun } = freshStore();
let ask = vi.spyOn(mockShipping, "getRates");
beforeEach(() => void (ask = vi.spyOn(mockShipping, "getRates")));

const check = async (items: object[], postal_code = "60281") => {
  const run = await startRun("Ongkirnya berapa?");
  await work(run, script({ calls: [call("check_shipping_rates", { items, postal_code })] }));
  const step = (await readRun(run)).steps.find((one) => one.type === "tool_result");
  if (step?.type !== "tool_result" || !step.payload.ok) throw new Error(JSON.stringify(step?.payload));
  return step.payload.data as { weight_gram: number; simulated?: true; options: { quote_id: string; service: string; cost_idr: number }[] };
};
const halimun = (qty: number) => [{ sku: "KTH-HLM-200", qty }];

describe("tarif yang disimpan", () => {
  it("dipakai lagi untuk paket yang sama, dengan nomor kutipan yang sama", async () => {
    const first = await check(halimun(1));
    const second = await check(halimun(1));
    expect(second).toEqual(first);
    expect(first).toMatchObject({ simulated: true, options: [{ service: "reguler", cost_idr: 22_000 }] });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("tidak dipakai untuk berat atau tujuan yang lain", async () => {
    await check(halimun(1));
    await check(halimun(6));
    await check(halimun(1), "40132");
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it("tidak dipakai sesudah kedaluwarsa", async () => {
    await check(halimun(1));
    vi.useFakeTimers({ now: Date.now() + 25 * 3_600_000, toFake: ["Date"] });
    try {
      await check(halimun(1));
    } finally {
      vi.useRealTimers();
    }
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("dari penyedia lain tidak dipakai: tarif Biteship bukan tarif simulasi", async () => {
    const { weight_gram: weightGram } = await check(halimun(1));
    await inStore((tx) => tx.delete(shippingQuotes).where(eq(shippingQuotes.provider, "mock"))).catch(() => {});
    ask.mockClear();
    const trip = { originPostal: "16122", destPostal: "80361", weightGram };
    await inStore((tx) => saveQuotes(tx, { tenantId: storeId(), provider: "biteship", ...trip }, [{ courier: "jne", service: "reg", costIdr: 1_000, eta: "2 hari" }], new Date()));
    const { options } = await check(halimun(1), "80361");
    expect(options.map(({ cost_idr }) => cost_idr)).toEqual([40_000]);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("kalau kurirnya banyak, model hanya diberi delapan yang termurah dan tahu berapa yang tidak disebut", async () => {
    const rates = Array.from({ length: 11 }, (_, index) => ({ courier: "jne", service: `layanan-${index}`, costIdr: 50_000 - index * 1_000, eta: "2 hari" }));
    ask.mockResolvedValueOnce(rates);
    const { options, ...rest } = await check(halimun(1));
    expect(options.map(({ cost_idr }) => cost_idr)).toEqual([40, 41, 42, 43, 44, 45, 46, 47].map((thousand) => thousand * 1_000));
    expect(rest).toMatchObject({ more_expensive_options: 3 });
  });

  it("yang termurah disebut lebih dulu, juga bila diambil dari simpanan", async () => {
    const costs = async () => (await check(halimun(1), "16680")).options.map(({ cost_idr }) => cost_idr);
    const fresh = await costs();
    expect(fresh).toHaveLength(2);
    expect(fresh).toEqual(fresh.toSorted((a, b) => a - b));
    expect(await costs()).toEqual(fresh);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("layanan yang tidak cocok untuk barangnya tidak pernah ditawarkan, walau tersimpan untuk paket lain seberat itu", async () => {
    // Cold brew hanya boleh dikirim instan. Kutipan regulernya tersimpan dari paket lain yang beratnya sama.
    const coldBrew = [{ sku: "KTH-CBR-1L", qty: 1 }];
    const { weight_gram: weightGram } = await check(coldBrew, "16680");
    const trip = { originPostal: "16122", destPostal: "16690", weightGram };
    await inStore((tx) => saveQuotes(tx, { tenantId: storeId(), provider: "mock", ...trip }, [{ courier: "simulasi", service: "reguler", costIdr: 1_000, eta: "2 hari" }], new Date()));
    ask.mockClear();
    const { options } = await check(coldBrew, "16690");
    expect(options.map(({ service }) => service)).toEqual(["instan"]);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
