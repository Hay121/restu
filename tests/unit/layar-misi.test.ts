import { describe, expect, it, vi } from "vitest";
import type { ConsoleCard, Decision } from "@/agent/console/decisions";
import type { Mission } from "@/agent/console/missions";
import { MissionSheet } from "@/ui/console/mission-sheet";
import { PastMissions } from "@/ui/console/past-missions";
import { markupOf, textOf } from "./stage-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const now = new Date("2026-12-25T07:02:00Z"); // 14.02 WIB
const mission: Mission = {
  id: "m1", goal: "Tagih semua pesanan yang belum dibayar lebih dari 24 jam.", status: "running", report: null, error: null, files: [], lastStep: { sentence: "Mengecek pembayaran KTH-1011", isRunning: true },
  plan: [{ title: "Cari yang belum dibayar", status: "done" }, { title: "Cek pembayarannya", status: "in_progress" }, { title: "Kirim pengingat", status: "pending" }],
  createdAt: new Date("2026-12-25T07:00:00Z"), startedAt: new Date("2026-12-25T07:00:00Z"), finishedAt: null,
};
const finished = { status: "completed", lastStep: null, finishedAt: new Date("2026-12-25T07:00:42Z"), report: "Dua pelanggan sudah diingatkan.\nKTH-1011 ternyata sudah lunas." } as const;
const REPORT = { id: "f1", runId: "m1", kind: "report", name: "rekap-penjualan-2026-12-25.csv" } as const;
const pending: ConsoleCard = {
  id: "a1", status: "pending", customerId: null, customerName: null, conversationId: null, runId: "m1", isQuestion: false, isProposal: false, canSaveNote: true, reason: "Dua pesanan belum dibayar.", ruleId: "MND-BULK",
  policyReason: "Pesan ke banyak pelanggan selalu menunggu restu.", minutesLeft: 28, minutesGiven: 30, newMessages: [], decidedAt: null, asked: null, change: null, note: null, outcome: null,
  card: { title: "Kirim pengingat ke 2 pelanggan", button: "Kirim 2 pengingat", risk: "sedang", undo: "Pesan yang terkirim tidak bisa ditarik.", impact: [], evidence: [], quote: null, form: null },
};
const decision: Decision = {
  id: "a1", status: "approved", customerId: null, customerName: null, conversationId: null, runId: "m1", title: pending.card.title, isQuestion: false, isProposal: false,
  decidedAt: "25 Des 2026, 14.01 WIB", time: "14.01", via: "web", asked: null, change: null, note: null, outcome: { isDone: true, text: "2 pesan terkirim" },
};

describe("misi yang dibuka", () => {
  const sheet = (change: Partial<Mission> = {}, cards: ConsoleCard[] = [], decisions: Decision[] = []) =>
    markupOf(MissionSheet, { mission: { ...mission, ...change }, cards, decisions, now, ownerName: "Rina", customerId: "dimas" });

  it("yang berjalan menyebut perintahnya, langkah terakhir, dan kemajuan rencananya", () => {
    const text = textOf(sheet());
    expect(text).toMatch(/Tagih semua pesanan .* Perintahmu, 14\.00\. Berjalan\. .*Sedang dikerjakan Mengecek pembayaran KTH-1011/);
    expect(text).toMatch(/Rencana 1 dari 3 langkah selesai Cari yang belum dibayar Cek pembayarannya Kirim pengingat/);
    expect(sheet()).toContain('href="/jejak/m1"');
  });

  it("langkah yang sudah jadi tidak disebut masih dikerjakan", () => {
    const text = textOf(sheet({ lastStep: { sentence: "Pesan terkirim ke Bu Ratna dan Fajar Nugroho", isRunning: false } }));
    expect(text).toContain("Sedang dikerjakan Pesan terkirim ke Bu Ratna dan Fajar Nugroho. Restu memilih langkah berikutnya.");
    expect(textOf(sheet())).not.toContain("langkah berikutnya");
  });

  it("rencana yang belum dicentang tidak dihitung selagi menunggu restu", () => {
    const plan = [{ title: "Cari", status: "in_progress" as const }, { title: "Kirim", status: "pending" as const }];
    const html = sheet({ status: "waiting_approval", lastStep: null, plan }, [pending]);
    expect(textOf(html)).toMatch(/Rencana Cari Kirim/);
    expect(html).not.toMatch(/0 dari|belum dikerjakan/);
    expect(textOf(sheet({ plan }))).toContain("0 dari 2 langkah selesai");
  });

  it("sebelum rencananya jadi, tidak ada rencana kosong", () => {
    const text = textOf(sheet({ plan: [], lastStep: null }));
    expect(text).toContain("Restu sedang membaca perintahmu dan menyusun rencananya.");
    expect(text).not.toContain("0 dari 0");
  });

  it("yang masih menunggu giliran tidak disebut sedang dikerjakan", () => {
    const text = textOf(sheet({ status: "queued", plan: [], lastStep: null }));
    expect(text).toMatch(/Menunggu giliran\. Segera dikerjakan Restu akan membaca perintahmu, lalu menyusun rencananya\./);
    expect(text).not.toMatch(/[Ss]edang/);
  });

  it("yang menunggu restu menampilkan kartunya, tanpa jalan ke halaman ini sendiri", () => {
    const html = sheet({ status: "waiting_approval", lastStep: null }, [pending]);
    expect(textOf(html)).toMatch(/Menunggu restumu\. .*Kirim pengingat ke 2 pelanggan .*Kirim 2 pengingat/);
    expect(html).not.toMatch(/Buka misinya|Sedang dikerjakan/);
  });

  it("perintahnya sudah menjadi judul misinya, jadi tidak dikutip lagi di kartunya", () => {
    const text = textOf(sheet({ status: "waiting_approval" }, [{ ...pending, card: { ...pending.card, quote: mission.goal } }]));
    expect(text.split(mission.goal)).toHaveLength(2);
  });

  it("yang selesai menampilkan keputusan yang pernah diambil, lalu laporannya", () => {
    const html = sheet(finished, [], [decision]);
    expect(textOf(html)).toMatch(/Selesai dalam 42,0 detik\. .*DIRESTUI .*Laporan Dua pelanggan sudah diingatkan\. KTH-1011 ternyata sudah lunas\./);
    expect(html).toMatch(/<p class="[^"]*whitespace-pre-line[^"]*">Dua pelanggan sudah diingatkan\.\n<span[^>]*>KTH-1011/);
  });

  it("yang rencananya ada yang gagal tidak disebut selesai begitu saja", () => {
    const plan: Mission["plan"] = [{ title: "Baca berkas stok", status: "failed" }, { title: "Perbarui stok", status: "failed" }];
    expect(textOf(sheet({ ...finished, plan }))).toContain("Selesai dalam 42,0 detik. 2 langkah gagal.");
    expect(textOf(sheet(finished))).not.toContain("gagal.");
  });

  it("berkas yang dibuatnya bisa diunduh, juga bila misinya berhenti sebelum selesai", () => {
    for (const status of ["completed", "failed"] as const) {
      const html = sheet({ ...finished, status, files: [REPORT] });
      expect(textOf(html)).toMatch(/Unduh rekap \(CSV\) .*Lihat langkahnya di Jejak/);
      expect(html).toContain('href="/api/files/f1"');
    }
    expect(textOf(sheet(finished))).not.toContain("Unduh");
  });

  it.each([
    ["failed", "Gagal setelah 42,0 detik karena jatah AI habis."],
    ["cancelled", "Dihentikan setelah 42,0 detik karena jatah AI habis."],
  ] as const)("yang %s menyebut sebabnya dan apa yang bisa dilakukan", (status, ending) => {
    const text = textOf(sheet({ ...finished, status, report: null, error: "jatah AI habis" }));
    expect(text).toContain(ending);
    expect(text).toContain("Yang sudah dikerjakan tetap berlaku dan tercatat di Jejak. Kirim lagi perintahnya kalau masih perlu.");
  });
});

describe("misi sebelumnya", () => {
  const past = (change: Partial<Mission> = {}) => markupOf(PastMissions, { missions: [{ ...mission, ...finished, ...change }], now });

  it("berkasnya tetap bisa diunduh, dan kuitansi dibuka di tab baru", () => {
    const html = past({ files: [REPORT, { id: "f2", runId: "m1", kind: "receipt", name: "kuitansi-KTH-1015.pdf" }] });
    expect(textOf(html)).toContain("Unduh rekap (CSV)");
    const receipt = /<a href="\/api\/files\/f2" target="_blank".*?<\/a>/.exec(html)?.[0] ?? "";
    expect(textOf(receipt)).toContain("Buka kuitansi KTH-1015");
    expect(receipt).toContain('<span class="whitespace-nowrap">KTH-1015</span>'); // Kodenya tidak terpotong ke dua baris.
  });

  it("tertutup, dengan akhir dan kemajuan rencananya; dibuka untuk membaca rencana dan laporannya", () => {
    const plan: Mission["plan"] = [{ title: "Cari", status: "done" }, { title: "Kirim", status: "failed" }, { title: "Cek ulang", status: "skipped" }];
    const html = past({ plan });
    expect(html).toMatch(/<details(?![^>]*open)/);
    expect(textOf(html.split("</summary>")[0] ?? "")).toMatch(/Misi sebelumnya Tagih semua pesanan .* 14\.00\. Selesai dalam 42,0 detik\. 1 dari 3 langkah selesai, 1 dilewati, 1 gagal/);
    expect(textOf(html.split("</summary>")[1] ?? "")).toMatch(/Cari Kirim \(gagal\) Cek ulang \(dilewati\) Dua pelanggan sudah diingatkan\. .*Lihat langkahnya di Jejak/);
  });

  it("rencana yang tidak pernah dicentang tidak disebut belum selesai", () => {
    const html = past({ plan: [{ title: "Cari", status: "in_progress" }, { title: "Kirim", status: "pending" }] });
    expect(textOf(html)).toMatch(/Selesai dalam 42,0 detik\. Rencananya 2 langkah .*Cari Kirim/);
    expect(html).not.toMatch(/0 dari|belum dikerjakan/);
  });

  it("yang gagal sebelum rencananya jadi tidak menampilkan rencana kosong", () => {
    const html = past({ status: "failed", plan: [], report: null, error: "jatah AI habis" });
    expect(textOf(html)).toContain("Gagal setelah 42,0 detik karena jatah AI habis.");
    expect(html).not.toMatch(/<ol|0 dari 0/);
    expect(html).toContain('href="/jejak/m1"');
  });
});
