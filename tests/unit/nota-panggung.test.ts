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
  const props = { order: { ...order, ...change }, act: async () => null };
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

  it.each(["pending", "failed"] as const)("tidak dilipat selama uangnya belum kembali (%s)", (status) => {
    expect(open({ status: "refunded", refund: { ...refund, status } }).html()).not.toContain("<details");
  });
});
