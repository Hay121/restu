import { expect, it, onTestFinished, vi } from "vitest";
import type { Health } from "@/agent/health";
import { ServiceStatus } from "@/ui/service-status";
import { StatusBadge } from "@/ui/status-badge";
import { markupOf, textOf } from "./stage-view";

const fine: Health = {
  status: "ok",
  checks: { database: "ok", isolation: "ok", llm: "ok", payments: "nyata", shipping: "nyata" },
  llm: { lastAnswerAt: "2026-12-25T07:02:00.000Z", quotaUsedPct: 12 },
};
const show = (health: Health) => textOf(markupOf(ServiceStatus, { health, checkedAt: new Date("2026-12-25T07:30:00Z") }));

it("semua berjalan: kapan AI terakhir menjawab dan berapa jatah yang terpakai ikut disebut", () => {
  const shown = show(fine);
  expect(shown).toContain("Semua layanan berjalan");
  expect(shown).toContain("Terakhir menjawab 25 Des 2026, 14.02 WIB");
  expect(shown).toContain("Jatah untuk pengunjung hari ini terpakai 12%");
  expect(shown).toContain("Memakai Xendit dalam mode uji. Tidak ada uang sungguhan yang berpindah.");
  expect(shown).toContain("Memakai Biteship dalam mode uji. Tidak ada kurir yang datang.");
  expect(shown).toContain("Diperiksa 25 Des 2026, 14.30 WIB");
});

it.each([
  ["jatah habis", "Jatah AI gratis untuk pengunjung hari ini sudah habis"],
  ["gangguan", "Panggilan terakhirnya gagal"],
] as const)("AI %s: aplikasinya tetap disebut bisa dipakai", (llm, text) => {
  const shown = show({ ...fine, status: "terbatas", checks: { ...fine.checks, llm } });
  expect(shown).toContain("Aplikasinya bisa dipakai, tetapi AI-nya sedang terbatas");
  expect(shown).toContain(text);
});

it("tayangan ulang ditawarkan selama ada yang bermasalah", () => {
  const isOffered = (health: Health) => markupOf(ServiceStatus, { health, checkedAt: new Date() }).includes(`href="/tur"`);
  expect(isOffered({ ...fine, status: "terbatas" })).toBe(false); // Fiturnya dimatikan.
  vi.stubEnv("HAS_TOUR", "1");
  onTestFinished(() => void vi.unstubAllEnvs());
  expect(isOffered({ ...fine, status: "terbatas" })).toBe(true);
  expect(isOffered({ ...fine, status: "gangguan" })).toBe(true);
  expect(isOffered(fine)).toBe(false);
});

it("basis data mati: yang tidak bisa diperiksa disebut belum diketahui, bukan berjalan", () => {
  const shown = show({
    status: "gangguan",
    checks: { database: "gagal", isolation: "tidak diketahui", llm: "tidak diketahui", payments: "simulasi", shipping: "simulasi" },
    llm: { lastAnswerAt: null, quotaUsedPct: null },
  });
  expect(shown).toContain("Sedang ada gangguan");
  expect(shown).toContain("Tidak menjawab. Toko demo belum bisa dibuka.");
  expect(shown.match(/Belum diketahui/g)).toHaveLength(2);
  expect(shown).not.toContain("terpakai");
  expect(shown).toContain("Simulasi. Tidak ada uang yang berpindah.");
  expect(shown).toContain("Simulasi. Tidak ada kurir yang datang.");
});

it("tanpa AI disebut apa adanya", () => {
  const shown = show({ ...fine, checks: { ...fine.checks, llm: "tanpa AI" }, llm: { lastAnswerAt: null, quotaUsedPct: 0 } });
  expect(shown).toContain("Aplikasinya berjalan, tetapi sedang tanpa AI.");
  expect(shown).toContain("Sedang tanpa AI. Restu memutar naskah");
  expect(shown).not.toContain("terpakai");
});

it("sebelum JavaScript jalan, lencananya hanya tautan dan tidak mengaku tahu keadaannya", () => {
  const html = markupOf(StatusBadge, {});
  expect(html).toContain(`href="/status"`);
  expect(textOf(html).trim()).toBe("Status layanan");
});
