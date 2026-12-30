import { describe, expect, it, vi } from "vitest";
import type { StageView } from "@/agent/trace/stage";
import { OrderCard } from "@/ui/stage/order-card";
import { OrderNotes } from "@/ui/stage/order-notes";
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
const openNotes = (...orders: Partial<Order>[]) => openNotesAbout(undefined, ...orders);
const openNotesAbout = (focus: string | undefined, ...orders: Partial<Order>[]) => {
  const props: Parameters<typeof OrderNotes>[0] = { focus, orders: orders.map((change) => ({ ...order, ...change })), customerName: "Yoga Pratama", isWorking: false, act: async () => null, children: "Belum ada yang berjalan" };
  const { html } = openScreen(OrderNotes, props);
  const parts = () => {
    const [running = "", old = ""] = html().split("Pesanan lama");
    return { running: textOf(running).trim(), old: textOf(old).trim() };
  };
  return { props, parts };
};

describe("nota pesanan yang sudah selesai", () => {
  it("terlipat jadi satu baris di bawah yang masih berjalan, dan uang yang kembali tetap disebut di sana", () => {
    const { running, old } = openNotes({ refund }, { code: "KTH-1016", status: "paid" }).parts();
    expect(running).toMatch(/KTH-1016 .*Total Rp148\.000/);
    expect(running).not.toMatch(/KTH-1015|Belum ada yang berjalan/);
    expect(old).toMatch(/Yoga \(1\) .*KTH-1015 Sampai Rp65\.000 dikembalikan/);
    expect(openNotes({ status: "refunded", refund }).parts().old).not.toContain("dikembalikan");
  });

  it("selama tidak ada yang berjalan, tempatnya dipakai isi penggantinya", () => {
    expect(openNotes({}).parts().running).toContain("Belum ada yang berjalan");
    expect(openNotes().parts()).toEqual({ running: "Belum ada yang berjalan", old: "" });
  });

  it("tetap terbuka bila selesainya selagi dilihat, supaya akhir ceritanya terbaca", () => {
    const { props, parts } = openNotes({ status: "shipped", demoSteps: ["delivered"] });
    expect(parts().running).toContain("Paketnya sampai");
    props.orders = [order];
    expect(parts().running).toMatch(/Sampai .*Total Rp148\.000/);
    expect(parts().old).toBe("");
  });

  // Nota kedua di bawah capnya ikut meminta perhatian, padahal ceritanya bukan tentang pesanan itu.
  it("selagi capnya membicarakan satu pesanan, yang lain ikut terlipat walau masih berjalan", () => {
    const { props, parts } = openNotesAbout("KTH-1017", { code: "KTH-1017", status: "paid" }, { code: "KTH-1010", status: "shipped", demoSteps: ["delivered"] }, {});
    const [opened = "", folded = ""] = parts().running.split("Pesanan lain");
    expect(opened).toMatch(/KTH-1017 .*Total Rp148\.000/);
    expect(opened).not.toMatch(/KTH-1010|KTH-1015/);
    expect(folded).toMatch(/^ Yoga \(2\) .*KTH-1010 .*Paketnya sampai .*KTH-1015/);
    props.focus = undefined;
    expect(parts().running).toMatch(/KTH-1017 .*KTH-1010/);
    expect(parts().old).toMatch(/^Yoga \(1\) .*KTH-1015/);
  });

  it("skuternya diantar sampai ke rumah hanya bila sampainya selagi dilihat", () => {
    const { props, html } = open({ status: "shipped", demoSteps: ["delivered"] });
    expect(html()).not.toContain("animate-tiba");
    props.order = order;
    expect(html()).toContain("animate-tiba");
    expect(open({ demoSteps: ["follow_up"] }).html()).not.toContain("animate-tiba");
  });

  it.each<[string, Partial<Order>]>([
    ["uangnya sedang dikembalikan", { status: "refunded", refund: { ...refund, status: "pending" } }],
    ["uangnya gagal dikembalikan", { status: "refunded", refund: { ...refund, status: "failed" } }],
    ["masih ada kejadian yang bisa dimainkan", { demoSteps: ["follow_up"] }],
  ])("tidak dilipat selama %s", (_case, change) => {
    const { running, old } = openNotes(change).parts();
    expect(running).toContain("KTH-1015");
    expect(old).toBe("");
  });
});

describe("alat demo di bawah nota pesanan", () => {
  const TOOLS = "Mainkan kelanjutannya (alat demo)";
  const paid = { ...order, status: "paid" as const };
  const played = (now: Partial<Order>, isWorking: boolean) => {
    const { props, html } = open({ status: "shipped", demoSteps: ["in_transit", "cancelled"] });
    expect(textOf(html())).toContain(`${TOOLS} Paketnya diantar Kurir batal`);
    Object.assign(props, { order: { ...paid, ...now }, isWorking });
    return textOf(html());
  };

  it("terlipat sampai dicari, supaya tidak dikira tombol pemilik toko", () => {
    const html = open({ status: "shipped", demoSteps: ["in_transit"] }).html();
    expect(html).toMatch(/<details(?![^>]*open)[^>]*><summary[^>]*>.*alat demo/s);
  });

  it("tetap di tempatnya sesudah tombolnya ditekan, supaya isi panelnya tidak melompat", () => {
    expect(played({}, true)).toContain(`${TOOLS} Restu sedang memesan kurirnya.`);
    expect(played({ status: "shipped" }, true)).toContain(`${TOOLS} Restu sedang menanggapi kabar ini.`);
    expect(played({}, false)).toContain(`${TOOLS} Kurirnya belum dipesan.`);
    expect(played({ status: "delivered" }, false)).toContain(`${TOOLS} Paketnya sudah sampai di rumah.`);
    expect(played({ status: "cancelled" }, false)).toContain(`${TOOLS} Pesanan ini berhenti di sini.`);
  });

  // Tombol yang sama di dua tempat membuat orang ragu mana yang harus ditekan.
  it("membayar tidak ditawarkan di sini, karena sudah ada di ponsel pelanggannya", () => {
    expect(textOf(open({ status: "awaiting_payment", demoSteps: ["pay"], payUrl: "https://toko.test/bayar/a" }).html())).not.toMatch(/alat demo|[Bb]ayar di sini|halaman bayar|Pelanggan membayar/);
  });

  it("jalannya tepat di atas alatnya, beserta nama tahapnya, dan kurirnya tepat di bawah jalannya", () => {
    const shipment = { courier: "instan (simulasi)", waybill: "SIM-12345678", isSimulated: true };
    expect(textOf(open({ status: "shipped", shipment, demoSteps: ["delivered"] }).html())).toMatch(/Total Rp148\.000 Dikirim Kurir instan \(simulasi\), resi SIM-12345678 Mainkan kelanjutannya/);
  });

  it("tidak ada untuk pesanan yang sejak awal tidak punya kejadian untuk dimainkan", () => {
    expect(textOf(open(paid).html())).not.toContain("alat demo");
  });
});
