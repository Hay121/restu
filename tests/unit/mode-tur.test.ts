import { afterEach, describe, expect, it, vi } from "vitest";
import TourPage from "@/app/tur/page";
import { readRecordings } from "@/app/tur/recordings";
import { changeBetween, viewAt } from "@/lib/recording";
import { captionOf } from "@/ui/stage/caption";
import { Phone } from "@/ui/stage/phone";
import { TracePanel } from "@/ui/stage/trace-panel";
import { TourControls } from "@/ui/tour/controls";
import { busiestTab } from "@/ui/tour/follow";
import { RecordingNote } from "@/ui/tour/recording-note";
import { calmStage, deskMarkup, markupOf, textOf } from "./stage-view";

const address = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams(address.query) }));
afterEach(() => {
  address.query = "";
  vi.unstubAllEnvs();
});

describe("rekaman", () => {
  it("menyimpan yang berubah saja, dan bisa dirakit kembali di saat mana pun", () => {
    const views = [
      { chat: ["halo"], run: null, count: 1 },
      { chat: ["halo"], run: { steps: [1] }, count: 1 },
      { chat: ["halo", "siap"], run: { steps: [1] }, count: 1 },
    ];
    const frames = views.map((view, index) => ({ at: index * 100, change: changeBetween(views[index - 1] ?? {}, view) }));
    expect(frames.map(({ change }) => change)).toEqual([views[0], { run: { steps: [1] } }, { chat: ["halo", "siap"] }]);
    expect(views.map((_, index) => viewAt(frames, index))).toEqual(views);
  });

  const recordings = readRecordings();
  it("ada untuk skenario 1, 2, 3, dan 5", () => {
    expect(recordings.map(({ step }) => step).sort()).toEqual([1, 2, 3, 5]);
  });

  // Bila bentuk layarnya berubah sesudah direkam, tesnya gagal di sini dan rekamannya perlu dibuat ulang.
  it.each(recordings.map((recording) => [recording.step, recording] as const))("langkah %i masih cocok dengan layar sekarang, dari awal sampai selesai", (_step, { frames, models }) => {
    expect(Object.keys(frames[0]?.change ?? {}).sort()).toEqual(Object.keys(calmStage).sort());
    expect(frames[0]?.at).toBe(0);
    expect(models.length).toBeGreaterThan(0);

    const captions = frames.map(({ at }, index) => {
      if (index > 0) expect(at).toBeGreaterThan(frames[index - 1]?.at ?? 0);
      const stage = viewAt(frames, index);
      const shown = [
        deskMarkup(stage),
        markupOf(TracePanel, { ...stage, isLoading: false }),
        markupOf(Phone, {
          storeName: "Kopi Tepi Hujan", customerName: "Sari", chat: stage.chat, isTakenOver: false, isPaused: false, activity: stage.activity, isLoading: false, isSlow: false, problem: null,
          sendRef: { current: null }, draft: "", onDraft: () => {}, onSend: () => {}, isSending: false, proof: "unavailable", onProof: () => {},
        }),
      ].join();
      expect(shown).not.toMatch(/undefined|NaN|\[object/);
      expect(shown).not.toContain("href="); // Tautannya milik toko yang sudah terhapus.
      return captionOf(stage);
    });
    expect(captions.at(-1)).toMatch(/^Selesai/);
    for (const caption of captions) expect(caption).not.toMatch(/undefined|null/);
  });

  it("yang nomor 2 memperlihatkan pemilik mengubah diskonnya", () => {
    const { frames = [] } = recordings.find(({ step }) => step === 2) ?? {};
    const cards = frames.map((_, index) => viewAt(frames, index).approvals.map(({ status }) => status).join());
    expect(new Set(cards)).toEqual(new Set(["", "pending", "edited_approved"]));
    expect(viewAt(frames, frames.length - 1).orders[0]?.discountPct).toBe(15);
  });

  // Di ponsel hanya satu panel yang tampak, jadi tayangannya pindah sendiri ke panel yang ada kejadiannya.
  it.each([
    [1, "phone trace phone"],
    [2, "phone trace desk trace phone"],
    [3, "phone trace phone"],
    [5, "desk trace desk trace desk"],
  ])("langkah %i: panelnya berganti mengikuti kejadiannya", (step, path) => {
    const { frames = [] } = recordings.find((recording) => recording.step === step) ?? {};
    const tabs = frames.map((_, index) => busiestTab(viewAt(frames, index), step === 5));
    expect(tabs.filter((tab, index) => tab !== tabs[index - 1]).join(" ")).toBe(path);
  });

  it("yang nomor 3 tidak menyebut kuitansinya tautan bayar", () => {
    const { frames = [] } = recordings.find(({ step }) => step === 3) ?? {};
    const texts = viewAt(frames, frames.length - 1).chat.map(({ text }) => text).join("\n");
    expect(texts).toContain("Bayar di sini: (tautan bayar)");
    expect(texts).toContain("Kuitansi: (tautan kuitansi)");
  });
});

describe("yang dikatakan tentang tayangannya", () => {
  const describeNote = (models: string[]) => textOf(markupOf(RecordingNote, { models, recordedAt: "2027-01-03T07:02:00.000Z" }));

  it("menyebut eksekusi nyata hanya bila yang menjawab memang AI", () => {
    expect(describeNote(["gemini-contoh"])).toContain("Ini tayangan ulang eksekusi nyata. Direkam 3 Jan 2027, 14.02 WIB dengan gemini-contoh.");
    expect(describeNote(["naskah"])).toContain("Ini tayangan ulang tanpa AI. Langkahnya dari naskah");
    expect(describeNote(["naskah"])).not.toContain("nyata");
  });

  it.each([
    ["sebab=jatah", "Kuota langsung hari ini habis."],
    ["sebab=gangguan", "AI-nya tadi gagal menjawab."],
  ])("menjelaskan sebab pengunjung diarahkan ke sini: %s", (query, sentence) => {
    expect(describeNote(["gemini-contoh"])).not.toContain(sentence);
    address.query = query;
    expect(describeNote(["gemini-contoh"])).toContain(`${sentence} Ini tayangan ulang eksekusi nyata.`);
    expect(describeNote(["gemini-contoh"])).toContain("Pesan baru di toko demo mungkin belum dijawab.");
  });

  it("sebab yang tidak dikenal diabaikan", () => {
    address.query = "sebab=constructor";
    expect(describeNote(["gemini-contoh"])).not.toContain("Pesan baru");
  });
});

describe("pita rekamannya", () => {
  const titles = ["1. Pesanan biasa", "2. Diskon di atas batas", "3. Bayar sampai kurir"];
  const controlsAt = (chosen: number, done: number, isPlaying = true) =>
    markupOf(TourControls, { titles, chosen, done, isPlaying, onPlay: () => {}, onChoose: () => {}, playRef: { current: null } });

  it("mengisi ruas yang sudah dilewati, dan menandai yang sedang diputar", () => {
    const html = controlsAt(1, 0.25);
    expect([...html.matchAll(/width:([\d.]+)%/g)].map(([, width]) => Number(width))).toEqual([100, 25, 0]);
    expect([...html.matchAll(/<button[^>]*aria-current="step"[^>]*>(.*?)<\/button>/g)].map(([, inside]) => textOf(inside ?? "").trim())).toEqual([titles[1]]);
  });

  it("tombolnya mengikuti keadaan, dan bagian berikutnya baru ditawarkan sesudah selesai", () => {
    expect(textOf(controlsAt(1, 0.25))).toContain("Hentikan sebentar");
    expect(textOf(controlsAt(1, 0.25, false))).toContain("Lanjutkan");
    expect(textOf(controlsAt(1, 0.25))).not.toMatch(/Lanjut ?:/);
    expect(textOf(controlsAt(1, 1))).toContain("Putar lagi");
    expect(textOf(controlsAt(1, 1))).toMatch(/Lanjut ?: 3\. Bayar sampai kurir/);
    expect(textOf(controlsAt(2, 1))).not.toMatch(/Lanjut ?:/);
  });
});

describe("halaman /tur", () => {
  it("dimulai dari keadaan awal, dengan panel yang hanya untuk dilihat", () => {
    vi.stubEnv("HAS_TOUR", "1");
    const html = markupOf(TourPage, {});
    const shown = textOf(html);
    expect(shown).toContain("Sari memesan lewat chat.");
    expect(shown).toContain("Hentikan sebentar");
    for (const title of ["1. Pesanan biasa", "2. Diskon di atas batas", "3. Bayar sampai kurir", "4. Tagih sekaligus"]) expect(shown).toContain(title);
    // Tombol Kirim di ponsel dan Kirim perintah di meja pemilik ada di dalam bingkai yang dimatikan. Jejaknya tetap bisa dibuka.
    const locked = [...html.matchAll(/<fieldset disabled=""[^>]*>(.*?)<\/fieldset>/g)].map(([, inside]) => textOf(inside ?? ""));
    expect(locked).toHaveLength(2);
    expect(locked[0]).toContain("Kirim");
    expect(locked[1]).toContain("Kirim perintah");
    expect(locked.join()).not.toContain("Tampilan teknis");
  });

  it("tidak ada bila fiturnya dimatikan", () => {
    vi.stubEnv("HAS_TOUR", "");
    expect(() => markupOf(TourPage, {})).toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});
