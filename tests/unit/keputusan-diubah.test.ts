import { describe, expect, it } from "vitest";
import { askedOf, changeOf, titleOf } from "@/agent/approvals/change";
import type { ApprovalCard, ApprovalForm } from "@/db/schema";

const card = (title: string, form: ApprovalForm | null): ApprovalCard => ({ title, button: "Setujui", risk: "sedang", undo: "Bisa dibatalkan.", impact: [], evidence: [], quote: null, form });
const discount = card("Beri diskon 20% untuk pesanan KTH-1020", { field: "percent", value: 20, max: 30, currentPct: 0, subtotalIdr: 425_000, shippingCostIdr: 0, costIdr: 0 });
const refund = card("Kembalikan Rp148.000 untuk pesanan KTH-1015", { field: "amount_idr", value: 148_000, max: 148_000 });
const messages = ["KTH-1012", "KTH-1014"].map((order_code) => ({ order_code, text: "Halo", payment_link: true }));
const bulk = card("Kirim 2 pesan ke pelanggan", { field: "messages", value: messages, recipients: [] });
const question = card("Boleh dikirim sebagai kado?", { field: "answer", options: ["Boleh"] });

describe("kartu yang isinya diubah pemilik", () => {
  it.each([
    ["diskon", discount, { percent: 15 }, "Beri diskon 15% untuk pesanan KTH-1020", "20%", "15%"],
    ["refund", refund, { amount_idr: 65_000 }, "Kembalikan Rp65.000 untuk pesanan KTH-1015", "Rp148.000", "Rp65.000"],
    ["pesan massal", bulk, { messages: messages.slice(1) }, "Kirim 1 pesan ke pelanggan", null, "hanya 1 dari 2 pesan"],
    ["pertanyaan", question, { answer: "Boleh, pakai pita" }, "Boleh dikirim sebagai kado?", null, "Boleh, pakai pita"],
  ])("%s: judulnya menyebut yang akhirnya diputuskan", (_case, asked, finalArgs, title, from, to) => {
    const approval = { card: asked, finalArgs };
    expect({ title: titleOf(approval), from: askedOf(approval), to: changeOf(approval) }).toEqual({ title, from, to });
  });

  it("disetujui apa adanya: judulnya tetap, dan tidak ada yang disebut berubah", () => {
    for (const asked of [discount, refund, bulk, question, card("Tandai KTH-1014 lunas", null)]) {
      const approval = { card: asked, finalArgs: null };
      expect({ title: titleOf(approval), from: askedOf(approval), to: changeOf(approval) }).toEqual({ title: asked.title, from: null, to: null });
    }
  });
});
