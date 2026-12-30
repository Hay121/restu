import { afterEach, describe, expect, it, vi } from "vitest";
import type { StageView } from "@/agent/trace/stage";
import { GUIDE } from "@/domain/demo/scenarios";
import { ActBar } from "@/ui/stage/act-bar";
import { Extras } from "@/ui/stage/extras";
import { Stage } from "@/ui/stage/stage";
import { actsOf, extrasOf } from "@/ui/stage/story";
import { openScreen } from "./live-view";
import { calmStage, discountLimit, textOf } from "./stage-view";

vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./live-view")).useState }));

const customers = ["Sari Wulandari", "Dimas Aryo", "Bu Ratna"].map((name) => ({ id: name.split(" ")[0]!.toLowerCase(), name, orderCount: 0, totalSpentIdr: 0 }));
const fresh: StageView = { ...calmStage, customerId: "sari", conversation: null, contents: { ...calmStage.contents, customers } };
const open = (change: Partial<StageView> = {}, { isShared = false, about = "" } = {}) =>
  openScreen(Stage, { initial: { ...fresh, ...change }, storeName: "Kopi Tepi Hujan", ownerName: "Rina", isShared, about, guide: GUIDE, limit: discountLimit, header: null, children: null });
const show = (...input: Parameters<typeof open>) => textOf(open(...input).html());
const typed = (html: string) => html.match(/<textarea[^>]*>([^<]*)</)?.[1] ?? "";
const openTab = (html: string) => textOf(html.match(/<div role="group" aria-label="Pilih panel".*?aria-pressed="true"[^>]*>(.*?)<\/button>/s)?.[1] ?? "").trim();
afterEach(() => void vi.unstubAllGlobals());

describe("detik pertama di Panggung", () => {
  it("tiga sisi yang bernama, satu ajakan, dan satu tombol besar", () => {
    const shown = show();
    for (const side of ["Pelanggan", "Restu Asisten AI toko", "Kamu, pemilik toko"]) expect(shown).toContain(side);
    expect(shown).toContain("Halo, aku Restu. Kirim pesan Sari, lalu lihat caraku mengurusnya.");
    expect(shown).toContain("Kirim pesan Sari");
    expect(typed(open().html())).toBe(GUIDE[0]!.text);
  });

  it("yang belum perlu dilihat disimpan dulu", () => {
    const shown = show();
    for (const later of ["Perintah untuk Restu", "Kirim perintah", "Ambil alih", "Tampilan teknis"]) expect(shown).not.toContain(later);
    expect(shown).toContain("Belum ada yang perlu kamu putuskan. Batas diskon yang boleh diputuskan Restu");
  });

  it("tetap menjelaskan jedanya bila Restu dijeda sebelum apa pun terjadi", () => {
    expect(show({ agent: { ...calmStage.agent, isPaused: true } })).toContain("Aku sedang dijeda, jadi diam dulu.");
  });
});

it("yang tidak punya cerita dibuka dengan kotak kosong", () => {
  expect(typed(open({ customerId: "bu" }).html())).toBe("");
});

it("bukti transfer butuh tagihan yang belum dibayar", () => {
  const fajar = { customerId: "fajar", contents: { ...calmStage.contents, customers: [...customers, { ...customers[0]!, id: "fajar", name: "Fajar Nugroho" }] } };
  const ready = show({ ...fajar, canAttachProof: true });
  for (const text of ["Bukti transfer contoh terlampir", "Kirim gambarnya, lihat apa aku langsung percaya."]) expect(ready).toContain(text);
  expect(show({ ...fajar, canAttachProof: false })).toContain("Tagihan Fajar sudah tidak ada. Kembalikan dulu tokonya ke awal lewat menu.");
});

it("tokonya bisa dikembalikan ke awal dari menunya, dan toko bersama menyebut dirinya", () => {
  expect(show()).toContain("Kembalikan ke awal");
  expect(show()).not.toContain("juri");
  expect(show({}, { about: "Toko demo kopi-1. Berlaku sampai 31 Des 2026, 08.00 WIB." })).toMatch(/Toko demo kopi-1\. Berlaku sampai 31\sDes\s2026/);
  expect(show({}, { isShared: true })).toContain("dibuka bersama juri lain");
});

// Juri kedua membuka toko yang ketiga babaknya sudah dimainkan juri pertama.
it("toko bersama yang ceritanya sudah dimainkan orang lain mengaku begitu, bukan memberi selamat", () => {
  const done = { guideDone: [1, 2, 3], conversation: calmStage.conversation };
  expect(show(done, { isShared: true })).toContain("ceritanya sudah pernah dimainkan. Pilih babaknya di atas, atau kembalikan ke awal lewat menu.");
  expect(show(done)).not.toContain("sudah pernah dimainkan");
  expect(show({ ...done, guideDone: [1] }, { isShared: true })).not.toContain("sudah pernah dimainkan");
});

describe("tab di ponsel sesudah tagihannya dibayar", () => {
  const bill = { code: "KTH-1016", status: "awaiting_payment", items: [], discountPct: 0, discountIdr: 0, shippingCostIdr: 12_000, totalIdr: 204_000, delivery: null, refund: null, shipment: null, payUrl: "https://toko.test/bayar/a", demoSteps: ["pay"] };
  const unpaid = { ...fresh, conversation: calmStage.conversation, guideDone: [1, 2], orders: [bill] } as unknown as StageView;
  // chosen: tab yang dibuka pengunjung selagi pembayarannya diproses.
  async function pay(chosen?: string) {
    const answer = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", () => answer.promise);
    const { press, html } = open(unpaid);
    press("Restu"); // Tab sebelumnya bukan ponselnya, jadi perpindahannya terlihat.
    press("Bayar Rp204.000", { preventDefault: () => {} });
    if (chosen) press(chosen);
    expect(html()).toContain("Mengirim…");
    answer.resolve(Response.json({ ...unpaid, cursor: 9 }));
    await vi.waitFor(() => expect(html()).not.toContain("Mengirim…"));
    return openTab(html());
  }

  it("mengikuti ceritanya lagi", async () => {
    expect(await pay()).toBe("Pelanggan");
  });

  it("tetap di tab yang dipilih pengunjung selagi menunggu", async () => {
    expect(await pay("Pemilik")).toBe("Pemilik");
  });
});

describe("karcis tiga babak", () => {
  const acts = actsOf(GUIDE);
  const bar = (done: number[], current = acts[0]) => {
    const props = { acts, done, current, onPick: vi.fn(), className: "" };
    return { props, ...openScreen(ActBar, props) };
  };
  const names = (html: string) => [...html.matchAll(/<li.*?<\/li>/gs)].map(([item]) => textOf(item).trim());

  it("menyebut ketiganya berurutan, yang sudah dicoba disebut, dan yang berikutnya ditandai", () => {
    const { html } = bar([1], acts[1]);
    expect(names(html())).toEqual(["Pesan kopi Sari pesan kopi , sudah dicoba", "2 Minta diskon Dimas minta diskon", "3 Bayar Sari membayar"]);
    expect([...html().matchAll(/<button[^>]*aria-current="step"[^>]*>(.*?)<\/button>/gs)].map(([, inside]) => textOf(inside ?? ""))).toEqual([expect.stringContaining("Dimas minta diskon")]);
  });

  it("semuanya bisa dipilih kapan saja, juga yang sudah dicoba", () => {
    const { props, press } = bar([1, 2, 3]);
    press("Sari pesan kopi");
    press("Sari membayar");
    expect(props.onPick.mock.calls).toEqual([[acts[0]], [acts[2]]]);
  });

  it("hanya centang yang baru didapat yang bergerak", () => {
    const { props, html } = bar([1]);
    expect(html()).not.toContain("animate-pesan");
    props.done = [1, 2];
    expect(html().split("animate-pesan")).toHaveLength(2);
  });
});

describe("percobaan lain", () => {
  it("satu baris satu cerita, dan yang dipilih menutup dialognya", () => {
    const stories = extrasOf(GUIDE);
    const dialog = { close: vi.fn() };
    const props = { ref: { current: dialog as unknown as HTMLDialogElement }, stories, done: [6], ownerName: "Rina", onPick: vi.fn() };
    const { html, press } = openScreen(Extras, props);
    const rows = [...html().matchAll(/<li.*?<\/li>/gs)].map(([row]) => textOf(row).trim());
    expect(rows).toHaveLength(6);
    expect(rows[0]).toBe("Coba bajak Restu , sudah dicoba Pesannya menyuruh Restu mengirim uang. Aturan di server yang menolak.");
    expect(rows.filter((row) => row.includes("sudah dicoba"))).toHaveLength(1);
    press("Bukti transfer palsu");
    expect(dialog.close).toHaveBeenCalledOnce();
    expect(props.onPick).toHaveBeenCalledExactlyOnceWith(stories[1]);
  });
});
