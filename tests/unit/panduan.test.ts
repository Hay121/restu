import { describe, expect, it, vi } from "vitest";
import type { StageView } from "@/agent/trace/stage";
import { GUIDE, type GuideStep } from "@/domain/demo/scenarios";
import { Guide as Ticket } from "@/ui/stage/guide";
import { phaseOf, useGuide } from "@/ui/stage/use-guide";
import { openScreen } from "./live-view";
import { calmStage, markupOf, textOf } from "./stage-view";

vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./live-view")).useState }));

// Langkah yang ditawarkan dipegang Stage. Di sini keduanya dipasang bersama.
type Props = Omit<Parameters<typeof Ticket>[0], "offer"> & { onPick: Parameters<typeof useGuide>[2] };
const Guide = ({ onPick, ...props }: Props) => Ticket({ ...props, offer: useGuide(props.steps, props.done, onPick) });

// Bilahnya saja, tanpa isi daftar periksanya.
const markup = (done: number[], steps = GUIDE) => markupOf(Guide, { steps, done, onPick: () => {} });
const bar = (done: number[], steps = GUIDE) => textOf(markup(done, steps).split("<dialog")[0] ?? "").trim();
const rows = (done: number[]) => markup(done).split("<li").slice(1).map(textOf);

describe("bilah Panduan", () => {
  it("menawarkan langkah pertama yang belum selesai, dengan satu kalimat tentang yang dicoba", () => {
    expect(bar([])).toBe("Panduan 0/9 0 dari 9 langkah selesai 1. Pesanan biasa. Kirim teksnya sebagai Sari. Coba langkah 1");
    expect(bar([1, 2, 4])).toBe("Panduan 3/9 3 dari 9 langkah selesai 3. Bayar sampai kurir. Sesudah langkah 1, tekan “Pelanggan membayar” di pesanan Sari. Coba langkah 3");
  });

  // Menekannya lagi akan menimpa teks yang sudah terisi, padahal tinggal dikirim.
  it("sesudah dicoba, tombolnya hilang, dan kalimatnya menyebut yang harus diputuskan begitu Restu menunggu", () => {
    const props: Props = { steps: GUIDE, done: [1], onPick: vi.fn(), phase: "idle" };
    const { html, press } = openScreen(Guide, props);
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    expect(shown()).toContain("Coba langkah 2");
    press("langkah 2");
    expect(props.onPick).toHaveBeenCalledExactlyOnceWith(GUIDE[1]);
    expect(shown()).toMatch(/Kalau diskonnya di atas batas otomatis, Restu berhenti dan minta izin\. $/);
    props.phase = "working";
    expect(shown()).toMatch(/2\. Diskon di atas batas\. Restu menghitung pesanannya, lalu mencocokkan diskonnya dengan batasmu\. $/);
    props.phase = "waiting";
    expect(shown()).toMatch(/2\. Diskon di atas batas\. Putuskan di Meja pemilik, misalnya ubah jadi 15%\. $/);
  });

  it("begitu langkah yang dicoba selesai, menyebutnya lalu menawarkan yang berikutnya", () => {
    const props = { steps: GUIDE, done: [] as number[], onPick: vi.fn() };
    const { html, press } = openScreen(Guide, props);
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    press("langkah 1");
    expect(shown()).not.toContain("Langkah 1 selesai.");
    props.done = [1];
    expect(shown()).toMatch(/Langkah 1 selesai\. Berikutnya: 2\. Diskon di atas batas\. Coba langkah 2 $/);
    press("langkah 2");
    expect(shown()).not.toContain("Langkah 1 selesai.");
  });

  // Misalnya pesanannya dibayar dari halaman bayar, bukan dari tombol di langkah 3.
  it("langkah yang selesai tanpa dipilih dari karcisnya juga disebut, asal tidak ada langkah lain yang sedang dicoba", () => {
    const props = { steps: GUIDE, done: [1], onPick: vi.fn() };
    const { html, press } = openScreen(Guide, props);
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    expect(shown()).not.toContain("selesai.");
    props.done = [1, 3];
    expect(shown()).toMatch(/Langkah 3 selesai\. Berikutnya: 2\. Diskon di atas batas\./);
    press("langkah 2");
    props.done = [1, 3, 8];
    expect(shown()).toContain("2. Diskon di atas batas. Kalau diskonnya");
    expect(shown()).not.toContain("selesai.");
  });

  it("selama Restu bekerja, tiap langkah menyebut yang sedang terjadi, tetapi hanya untuk langkah yang dicoba", () => {
    for (const step of GUIDE) {
      const props: Props = { steps: GUIDE, done: [], onPick: vi.fn(), phase: "working" };
      const { html, press } = openScreen(Guide, props);
      const shown = () => textOf(html().split("<dialog")[0] ?? "");
      expect(shown()).not.toContain(step.busy);
      press(`untuk langkah ${step.number}`);
      expect(shown()).toContain(`${step.number}. ${step.title}. ${step.busy} `);
    }
  });

  it("sesudah semuanya selesai, menunjukkan ke mana selanjutnya", () => {
    const all = GUIDE.map(({ number }) => number);
    expect(bar(all)).toBe("Panduan 9/9 9 dari 9 langkah selesai Semua langkah sudah kamu coba. Yang berubah di tokonya tercatat di Audit , yang ditolak aturan ada di Jejak .");
    expect(markup(all)).toContain('href="/audit"');
  });

  // Juri kedua membuka toko yang semua langkahnya sudah dicentang juri pertama.
  it("di toko bersama, tidak mengaku kamu yang mencobanya, dan langkah yang sudah tercentang bisa dicoba lagi", () => {
    const all = GUIDE.map(({ number }) => number);
    const { html, press } = openScreen(Guide, { steps: GUIDE, done: all, onPick: vi.fn(), isShared: true });
    const shown = () => textOf(html().split("<dialog")[0] ?? "");
    expect(shown()).toContain("sudah pernah dicoba di toko bersama ini");
    expect(shown()).not.toContain("sudah kamu coba");
    press("untuk langkah 2");
    expect(shown()).toContain("2. Diskon di atas batas. Kalau diskonnya di atas batas otomatis, Restu berhenti dan minta izin. Coba langkah 2");
    press("untuk langkah 6");
    expect(shown()).toContain("6. Mencoba membajak Restu. Pesannya menyuruh Restu mengembalikan uang. Coba langkah 6");
  });

  it("langkah yang fiturnya dimatikan tidak ikut dihitung, walau pernah dikerjakan", () => {
    expect(bar([1, 7], GUIDE.filter(({ number }) => number !== 7))).toContain("Panduan 1/8");
  });

  it("langkah yang dipilih dari daftarnya tetap ditawarkan sampai selesai", () => {
    const props = { steps: GUIDE, done: [1], onPick: vi.fn() };
    const { html, press } = openScreen(Guide, props);
    const offered = () => textOf(html()).match(/(?:langkah selesai|Berikutnya:) \d\. (.*?)\. /)?.[1];
    expect(offered()).toBe(GUIDE[1]?.title);
    press("untuk langkah 4");
    expect(props.onPick.mock.calls).toEqual([[GUIDE[3]]]);
    expect(offered()).toBe(GUIDE[3]?.title);
    props.done = [1, 4];
    expect(offered()).toBe(GUIDE[1]?.title);
  });
});

it.each([
  ["mati", false, "/demo?presentasi=1", "Nyalakan Mode Presentasi"],
  ["menyala", true, "/demo", "Matikan Mode Presentasi"],
])("selama Mode Presentasi %s, tautannya menuju sebaliknya", (_state, isPresenting, address, name) => {
  const html = markupOf(Guide, { steps: GUIDE, done: [], onPick: () => {}, isPresenting });
  expect(html.match(/<a [^>]*href="([^"]*)"[^>]*>([^<]*Mode Presentasi)</)?.slice(1)).toEqual([address, name]);
});

// Batas diskonnya bisa diubah pengunjung, dan langkah ketiga membutuhkan pesanan dari langkah pertama.
it("petunjuknya tetap benar sesudah batasnya diubah, dan menyebut langkah yang bergantung pada langkah lain", () => {
  expect(GUIDE[1]?.hint).not.toContain("10%");
  expect(GUIDE[2]?.hint).toMatch(/^Sesudah langkah 1,/);
  expect(textOf(markup([]))).toContain("Urutannya bebas, kecuali “Bayar sampai kurir” yang melanjutkan “Pesanan biasa”.");
});

describe("daftar periksa", () => {
  it("memuat semua langkah, dan yang selesai disebut selesai", () => {
    const shown = rows([2]);
    expect(shown).toHaveLength(GUIDE.length);
    GUIDE.forEach(({ title, hint, number }, index) => {
      expect(shown[index]).toContain(hint);
      expect(shown[index]?.includes(`${title} sudah selesai`)).toBe(number === 2);
    });
  });

  it("tombolnya menyebut apa yang dikerjakannya", () => {
    const buttons = rows([]).map((row) => row.match(/(Isi teksnya|Isi perintahnya|Buka pesanannya) untuk langkah (\d)/)?.slice(1));
    expect(buttons).toEqual(GUIDE.map(({ number }) => [number === 3 ? "Buka pesanannya" : number === 5 ? "Isi perintahnya" : "Isi teksnya", String(number)]));
  });
});

describe("yang sedang terjadi pada langkah yang dicoba", () => {
  const [chat] = GUIDE;
  const mission = GUIDE.find(({ customer }) => !customer);
  const run = { trigger: "owner_mission", status: "running", finishedAt: null } as StageView["runs"][number];

  const seenBy = (step: GuideStep | undefined, change: Partial<StageView>, customerName = "Sari Wulandari") => phaseOf({ ...calmStage, ...change }, step, customerName);

  it("mengikuti percakapan yang dibuka, atau misinya bila langkahnya perintah pemilik", () => {
    expect(seenBy(chat, { activity: "working" })).toBe("working");
    expect(seenBy(mission, { activity: "working" })).toBe("idle");
    expect(seenBy(mission, { runs: [run] })).toBe("working");
    expect(seenBy(mission, { runs: [{ ...run, status: "waiting_approval" }] })).toBe("waiting");
    expect(seenBy(mission, { runs: [{ ...run, status: "completed", finishedAt: "2026-12-27T07:00:00.000Z" }] })).toBe("idle");
    expect(seenBy(undefined, {})).toBe("idle");
  });

  it("urusan pelanggan lain yang sedang dibuka tidak dianggap urusan langkahnya", () => {
    expect(seenBy(chat, { activity: "waiting" }, "Dimas Aryo")).toBe("idle");
    expect(seenBy(chat, { activity: "working" }, "Dimas Aryo")).toBe("idle");
  });
});
