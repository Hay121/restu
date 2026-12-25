import { describe, expect, it } from "vitest";
import { ChatWindow } from "@/ui/console/chat-window";
import { Phone } from "@/ui/stage/phone";
import { markupOf, textOf } from "./stage-view";

type Props = Parameters<typeof Phone>[0];
const sent = { id: "m1", sender: "customer" as const, text: "udah aku transfer ya kak", picture: "/api/files/f1", time: "14.02" };
const show = (change: Partial<Props> = {}) =>
  markupOf(Phone, {
    storeName: "Kopi Tepi Hujan", customerName: "Fajar Nugroho", chat: [], isTakenOver: false, activity: "idle", isLoading: false, isSlow: false, problem: null,
    sendRef: { current: null }, draft: "", onDraft: () => {}, onSend: () => {}, isSending: false, proof: "unavailable", onProof: () => {}, ...change,
  });

describe("gambar dari pelanggan", () => {
  it.each([
    ["ponsel", show({ chat: [sent] })],
    ["konsol", markupOf(ChatWindow, { customerName: "Fajar Nugroho", timeline: [{ kind: "message", ...sent }], children: null })],
  ])("tampil di %s, dan bisa dibuka utuh", (_place, html) => {
    expect(html).toMatch(/<a href="\/api\/files\/f1" target="_blank"[^>]*>.*<img[^>]+src="\/api\/files\/f1"/s);
    expect(html).toMatch(/alt="Gambar dari pelanggan[^"]*"/);
    expect(textOf(html)).toContain("udah aku transfer ya kak");
  });

  it("pesan tanpa gambar tetap teks saja", () => {
    expect(show({ chat: [{ ...sent, picture: null }] })).not.toContain("<img");
  });
});

describe("bukti transfer contoh di ponsel pembeli", () => {
  it("hanya ditawarkan bila ada tagihan yang belum dibayar", () => {
    expect(textOf(show())).not.toContain("ukti transfer");
    expect(textOf(show({ proof: "available" }))).toMatch(/Bukti transfer contoh Lampirkan/);
  });

  it("yang sudah terlampir bisa dilepas lagi", () => {
    expect(textOf(show({ proof: "attached" }))).toMatch(/Bukti transfer contoh terlampir Lepas/);
  });
});
