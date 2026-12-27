import { describe, expect, it, vi } from "vitest";
import type { StageView } from "@/agent/trace/stage";
import { OrderCard } from "@/ui/stage/order-card";
import { openScreen } from "./live-view";
import { textOf } from "./stage-view";

vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./live-view")).useState }));

type Order = StageView["orders"][number];
const order: Order = {
  code: "KTH-1015",
  status: "delivered",
  items: [{ name: "Cold Brew 1 liter", qty: 2, note: null, totalIdr: 130_000 }],
  discountPct: 0,
  discountIdr: 0,
  shippingCostIdr: 18_000,
  totalIdr: 148_000,
  refund: null,
  delivery: "instan (simulasi) ke Bogor 16122",
  shipment: null,
  payUrl: null,
  followUpAt: null,
  demoSteps: [],
  awaitsProvider: false,
};
const refund = { amountIdr: 65_000, goods: "1 Cold Brew 1 liter", status: "succeeded" as const };
const open = (change: Partial<Order> = {}) => {
  const props = { order: { ...order, ...change }, isWorking: false, act: async () => null };
  return { props, ...openScreen(OrderCard, props) };
};
const rowOf = (html: string) => textOf(html.split("</summary>")[0] ?? "");

describe("nota pesanan yang sudah selesai", () => {
  it("terlipat jadi satu baris, dan uang yang kembali tetap disebut di sana", () => {
    expect(open().html()).toContain("<details");
    expect(rowOf(open({ refund }).html())).toMatch(/Sampai .*Rp65\.000 dikembalikan/);
    expect(rowOf(open({ status: "refunded", refund }).html())).not.toContain("dikembalikan");
  });

  it("tetap terbuka bila selesainya selagi dilihat, supaya akhir ceritanya terbaca", () => {
    const { props, html } = open({ status: "shipped", demoSteps: ["delivered"] });
    expect(textOf(html())).toContain("Paketnya sampai");
    props.order = order;
    expect(html()).not.toContain("<details");
    expect(textOf(html())).toMatch(/Sampai .*Total Rp148\.000/);
  });

  it("skuternya diantar sampai ke rumah hanya bila sampainya selagi dilihat", () => {
    const { props, html } = open({ status: "shipped", demoSteps: ["delivered"] });
    expect(html()).not.toContain("animate-tiba");
    props.order = order;
    expect(html()).toContain("animate-tiba");
    expect(open({ demoSteps: ["follow_up"] }).html()).not.toContain("animate-tiba");
  });

  it.each(["pending", "failed"] as const)("tidak dilipat selama uangnya belum kembali (%s)", (status) => {
    expect(open({ status: "refunded", refund: { ...refund, status } }).html()).not.toContain("<details");
  });
});

describe("alat demo di bawah nota pesanan", () => {
  const paid = { ...order, status: "paid" as const };
  const played = (now: Partial<Order>, isWorking: boolean) => {
    const { props, html } = open({ status: "awaiting_payment", demoSteps: ["pay"] });
    expect(textOf(html())).toContain("Alat demo: tekan untuk memainkan kejadiannya. Pelanggan membayar");
    Object.assign(props, { order: { ...paid, ...now }, isWorking });
    return textOf(html());
  };

  it("tetap di tempatnya sesudah tombolnya ditekan, supaya isi panelnya tidak melompat", () => {
    expect(played({}, true)).toContain("Alat demo: kejadian berikutnya menunggu Restu. Restu sedang memesan kurirnya.");
    expect(played({}, false)).toContain("Alat demo: belum ada kejadian berikutnya. Kurirnya belum dipesan.");
    expect(played({ status: "delivered" }, false)).toContain("Alat demo: semua kejadiannya sudah dimainkan. Paketnya sudah sampai di rumah.");
    expect(played({ status: "cancelled" }, false)).toContain("Alat demo: belum ada kejadian berikutnya.");
  });

  it("jalannya tepat di atas alatnya, beserta nama tahapnya, dan kurirnya tepat di bawah jalannya", () => {
    const shipment = { courier: "instan (simulasi)", waybill: "SIM-12345678", isSimulated: true };
    expect(textOf(open({ status: "shipped", shipment, demoSteps: ["delivered"] }).html())).toMatch(/Total Rp148\.000 Dikirim Kurir instan \(simulasi\), resi SIM-12345678 Alat demo/);
  });

  it("tidak ada untuk pesanan yang sejak awal tidak punya kejadian untuk dimainkan", () => {
    expect(textOf(open(paid).html())).not.toContain("Alat demo");
  });
});
