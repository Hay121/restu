import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Approval } from "@/agent/approvals/seal";
import { cardMessage, readAction, type PressedCard } from "@/agent/approvals/telegram-card";
import type { Buttons } from "@/integrations/telegram/client";
import * as config from "@/lib/env";

const settings = { APP_URL: "https://restu.example.com", APPROVAL_HMAC_SECRET: "rahasia-kartu-khusus-tes-telegram" };
const use = (change: object = {}) => vi.spyOn(config, "env").mockReturnValue({ ...settings, ...change } as config.Env);
beforeEach(() => void use());

const approval: Approval = {
  tenantId: "7c1f5f0e-0d5e-4c39-9f53-0d1f6f3a1c11",
  id: "0a9f1f6e-52c6-4a57-8a34-5f6c1a6d2b22",
  kind: "action",
  runId: "33333333-3333-4333-8333-333333333333",
  callId: "panggilan-1",
  toolName: "apply_discount",
  args: { order_code: "KTH-1016", percent: 20, reason: "Pelanggan sudah langganan." },
  ruleId: "MND-DISC",
  policyReason: "Di atas batas diskon otomatis 10%.",
  patternKey: "discount:15-20",
  card: {
    title: "Beri diskon 20% untuk pesanan KTH-1016",
    button: "Setujui diskon",
    risk: "sedang",
    undo: "Bisa dibatalkan sebelum dibayar.",
    impact: [{ label: "Total", before: "Rp447.000", after: "Rp362.000" }, { label: "Margin", after: "23%" }],
    evidence: ["Dimas Aryo: 4 pesanan, total belanja Rp812.000", "Belum pernah diberi diskon"],
    quote: "Diskon 20% dong",
    form: { field: "percent", value: 20, max: 30, currentPct: 0, subtotalIdr: 425_000, shippingCostIdr: 22_000, costIdr: 263_500 },
  },
  status: "pending",
  finalArgs: null,
  seal: "segel",
  decisionNote: null,
  expiresAt: new Date("2026-12-25T07:32:00Z"),
  decidedAt: null,
  decidedVia: null,
  createdAt: new Date("2026-12-25T07:02:00Z"),
};
const show = (change: Partial<Approval> = {}, rest: object = {}) =>
  cardMessage({ approval: { ...approval, ...change }, storeName: "Kopi Tetangga", customerName: "Dimas Aryo", newMessages: [], ...rest });
const labels = ({ buttons }: { buttons: Buttons }) => buttons.map((row) => row.map(({ text }) => text));
const question = { ...approval.card, title: "Boleh dibungkus kado?", form: { field: "answer" as const, options: ["Boleh"] } };
const bulk = { ...approval.card, title: "Kirim 2 pesan", form: { field: "messages" as const, value: [], recipients: [] } };

describe("kartu yang menunggu", () => {
  it("memuat judul, alasan, dampak, bahan pertimbangan, dan batas waktunya", () => {
    const message = show();
    expect(message.text).toBe(`Kopi Tetangga butuh restumu sebelum pukul 14.32 WIB

Beri diskon 20% untuk pesanan KTH-1016

Dimas Aryo: “Diskon 20% dong”

Alasan Restu: Pelanggan sudah langganan.
Kenapa ditanyakan: Di atas batas diskon otomatis 10%.

Total: Rp447.000 menjadi Rp362.000
Margin: 23%

Dimas Aryo: 4 pesanan, total belanja Rp812.000
Belum pernah diberi diskon

Risiko sedang. Bisa dibatalkan sebelum dibayar.`);
    expect(labels(message)).toEqual([["Setujui", "Tolak"], ["Buka di Restu"]]);
    expect(message.buttons[1]).toEqual([{ text: "Buka di Restu", url: "https://restu.example.com/restu" }]);
  });

  it("pesan susulan pelanggan ditulis paling akhir, tepat di atas tombolnya", () => {
    expect(show({}, { newMessages: ["Eh, tidak jadi", "Maaf ya"] }).text).toMatch(/dibayar\.\n\nDimas Aryo menulis lagi:\n“Eh, tidak jadi”\n“Maaf ya”$/);
  });

  it("kartu dari misi tidak punya pelanggan dan boleh tanpa kutipan", () => {
    expect(show({}, { customerName: null }).text).toContain("Perintahmu: “Diskon 20% dong”");
    expect(show({ card: { ...approval.card, quote: null, impact: [], evidence: [] }, args: {} }, { customerName: null }).text).toBe(
      "Kopi Tetangga butuh restumu sebelum pukul 14.32 WIB\n\nBeri diskon 20% untuk pesanan KTH-1016\n\nKenapa ditanyakan: Di atas batas diskon otomatis 10%.\n\nRisiko sedang. Bisa dibatalkan sebelum dibayar.",
    );
  });

  it("aksi tanpa isian dan refund juga bisa diputuskan di sini", () => {
    for (const form of [null, { field: "amount_idr" as const, value: 1, max: 1 }]) expect(labels(show({ card: { ...approval.card, form } }))).toEqual([["Setujui", "Tolak"], ["Buka di Restu"]]);
  });

  it.each([["pertanyaan", question, "butuh jawabanmu"], ["kiriman massal", bulk, "butuh restumu"]])("%s hanya diputuskan di web", (_case, card, asks) => {
    const message = show({ card });
    expect(labels(message)).toEqual([["Buka di Restu"]]);
    expect(message.text).toContain(asks);
    expect(message.text).toMatch(/\n\nYang ini diputuskan di Restu, lewat tombol di bawah\.$/);
  });

  it("kartu dengan gambar hanya diputuskan di web, dan sebabnya disebut", () => {
    const message = show({ card: { ...approval.card, picture: { url: "/api/files/1", caption: "Bukti transfer" } } });
    expect(labels(message)).toEqual([["Buka di Restu"]]);
    expect(message.text).toMatch(/\n\nAda gambar yang perlu kamu lihat dulu\. Yang ini diputuskan di Restu, lewat tombol di bawah\.$/);
  });

  it("begitu juga kartu dengan bagian lain yang belum dikenal di sini", () => {
    const card = { ...approval.card, attachment: "surat jalan" };
    expect(labels(show({ card }))).toEqual([["Buka di Restu"]]);
  });

  // Yang tidak terbaca seluruhnya tidak boleh bisa disetujui.
  it("isi yang tidak muat hanya bisa diputuskan di web", () => {
    const message = show({}, { newMessages: Array.from({ length: 9 }, () => "🎁".repeat(250)) });
    expect(message.text.length).toBeLessThanOrEqual(4_000);
    expect(message.text).toMatch(/…\n\nYang ini diputuskan di Restu, lewat tombol di bawah\.$/);
    expect(message.text.isWellFormed()).toBe(true);
    expect(labels(message)).toEqual([["Buka di Restu"]]);
  });

  it("kutipan panjang dipotong, seperti di web", () => {
    expect(show({ card: { ...approval.card, quote: "a".repeat(500) } }).text).toContain(`Dimas Aryo: “${"a".repeat(299)}…”`);
  });
});

describe("usulan Naik Kepercayaan", () => {
  const card = { ...approval.card, title: "Naikkan batas diskon otomatis dari 10% jadi 20%", impact: [{ label: "Diskon otomatis", before: "10%", after: "20%" }], evidence: [], quote: null, form: null };
  const proposal: Partial<Approval> = { kind: "mandate_change", runId: null, args: { reason: "5 permintaan diskon 15–20% terakhir kamu setujui tanpa ubahan." }, card };

  it("dikabarkan lengkap, tetapi hanya bisa diputuskan di web", () => {
    const message = show(proposal, { customerName: null });
    expect(message.text).toContain("Alasan Restu: 5 permintaan diskon 15–20% terakhir kamu setujui tanpa ubahan.");
    expect(message.text).toContain("Diskon otomatis: 10% menjadi 20%");
    expect(message.text).toMatch(/\n\nYang ini diputuskan di Restu, lewat tombol di bawah\.$/);
    expect(labels(message)).toEqual([["Buka di Restu"]]);
  });

  it.each<[string, Partial<Approval>, string]>([
    ["disetujui", { status: "approved", decidedVia: "web" }, "Direstui lewat web pukul 14.15 WIB.\nBatas baru berlaku mulai permintaan berikutnya."],
    ["ditolak", { status: "rejected", decidedVia: "web" }, "Ditolak lewat web pukul 14.15 WIB.\nBatasnya tetap."],
    ["kedaluwarsa", { status: "expired" }, "Waktunya habis sebelum diputuskan, jadi batasnya tetap."],
  ])("yang %s menyebut akibatnya ke batas, bukan ke pekerjaan agen", (_case, change, verdict) => {
    expect(show({ ...proposal, ...change, decidedAt: new Date("2026-12-25T07:15:00Z") }).text).toBe(`Kopi Tetangga\n${card.title}\n\n${verdict}`);
  });
});

describe("kartu yang sudah selesai", () => {
  const decidedAt = new Date("2026-12-25T07:15:00Z");
  it.each<[string, Partial<Approval>, string]>([
    ["disetujui di sini", { status: "approved", decidedVia: "telegram" }, "Direstui lewat Telegram pukul 14.15 WIB.\nRestu melanjutkan."],
    ["diubah di web", { status: "edited_approved", decidedVia: "web", finalArgs: { percent: 15 } }, "Direstui lewat web pukul 14.15 WIB.\nKamu mengubahnya jadi 15%.\nRestu melanjutkan."],
    ["ditolak", { status: "rejected", decidedVia: "telegram" }, "Ditolak lewat Telegram pukul 14.15 WIB.\nRestu melanjutkan tanpa aksi ini."],
    ["kedaluwarsa", { status: "expired" }, "Waktunya habis sebelum diputuskan, jadi tidak ada yang dikerjakan."],
    ["dibatalkan", { status: "cancelled" }, "Dibatalkan sebelum diputuskan, jadi tidak ada yang dikerjakan."],
  ])("%s: hasilnya saja, tanpa tombol dan tanpa tulisan pelanggan", (_case, change, verdict) => {
    expect(show({ ...change, decidedAt })).toEqual({ text: `Kopi Tetangga\nBeri diskon 20% untuk pesanan KTH-1016\n\n${verdict}`, buttons: [] });
  });

  it.each<[string, Partial<Approval>, string]>([
    ["dijawab", { status: "approved", decidedVia: "web", finalArgs: { answer: "Boleh" } }, "Dijawab lewat web pukul 14.15 WIB.\nJawabanmu: Boleh\nRestu melanjutkan."],
    ["dilewati", { status: "rejected", decidedVia: "web" }, "Dilewati lewat web pukul 14.15 WIB.\nRestu melanjutkan tanpa jawabanmu."],
  ])("pertanyaan yang %s", (_case, change, verdict) => {
    expect(show({ card: question, ...change, decidedAt }).text).toBe(`Kopi Tetangga\nBoleh dibungkus kado?\n\n${verdict}`);
  });
});

describe("tanda tangan di tombol", () => {
  const card: PressedCard = { tenantId: approval.tenantId, approvalId: approval.id, messagesSeen: 0 };
  let approve = "", reject = "";
  beforeEach(() => {
    [approve = "", reject = ""] = (show().buttons[0] ?? []).map((button) => ("data" in button ? button.data : ""));
  });

  it("muat di 64 byte, dan terbaca sebagai aksinya", () => {
    for (const data of [approve, reject]) expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);
    expect(readAction(card, approve)).toBe("approve");
    expect(readAction(card, reject)).toBe("reject");
  });

  it.each<[string, Partial<PressedCard>]>([
    ["toko lain", { tenantId: "7c1f5f0e-0d5e-4c39-9f53-0d1f6f3a1c12" }],
    ["kartu lain", { approvalId: "0a9f1f6e-52c6-4a57-8a34-5f6c1a6d2b23" }],
    ["tampilan sebelum pelanggan menulis lagi", { messagesSeen: 1 }],
  ])("tidak berlaku untuk %s", (_case, change) => {
    for (const data of [approve, reject]) expect(readAction({ ...card, ...change }, data)).toBeNull();
  });

  it("tombol tolak tidak bisa diubah menjadi setuju, dan karangan ditolak", () => {
    const [, mark = ""] = reject.split(":");
    for (const data of [`approve:${mark}`, approve.slice(0, -1), `${approve}x`, "approve", ""]) expect(readAction(card, data)).toBeNull();
  });

  it("tidak berlaku dengan rahasia lain", () => {
    use({ APPROVAL_HMAC_SECRET: "rahasia-lain-yang-juga-khusus-tes" });
    expect(readAction(card, approve)).toBeNull();
  });
});
