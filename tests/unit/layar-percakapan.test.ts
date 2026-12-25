import { isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ChatRow, ChatView } from "@/agent/console/chats";
import { ChatFooter, ChatNews, HolderButton } from "@/ui/console/chat-actions";
import { ChatList } from "@/ui/console/chat-list";
import { ChatWindow } from "@/ui/console/chat-window";
import { CustomerOrders } from "@/ui/console/customer-orders";
import { markupOf, textOf } from "./stage-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const now = new Date("2026-12-25T07:02:00Z"); // 14.02 WIB
const row: ChatRow = {
  id: "c1", customerId: "dimas", customerName: "Dimas Aryo", isBlocked: false, isTakenOver: false, unanswered: [], activity: "idle", openTask: null, stuckRunId: null, isAbandoned: false, needsYou: false,
  latest: { conversationId: "c1", sender: "agent", text: "Siap, Kak.", at: new Date("2026-12-25T07:01:00Z") },
};

describe("daftar percakapan", () => {
  const list = (change: Partial<ChatRow> = {}, isPaused = false) => markupOf(ChatList, { chats: [{ ...row, ...change }], isPaused, now });

  it.each<[string, Partial<ChatRow>, boolean, string]>([
    ["tenang", {}, false, "Ditangani Restu"],
    ["sedang dikerjakan", { activity: "working" }, false, "Restu sedang bekerja"],
    ["sedang dihentikan", { activity: "stopping" }, true, "Restu sedang berhenti"],
    ["menunggu restu", { activity: "waiting", needsYou: true }, false, "Menunggu restu"],
    ["diambil alih", { isTakenOver: true }, false, "Kamu yang melayani"],
    ["berhenti sebelum selesai", { activity: "stuck", needsYou: true }, false, "Belum selesai"],
    ["agen dijeda", {}, true, "Restu dijeda"],
    ["diblokir", { isBlocked: true }, true, "Diblokir"],
    ["diblokir tetapi diambil alih", { isBlocked: true, isTakenOver: true }, false, "Kamu yang melayani"],
  ])("%s", (_case, change, isPaused, label) => {
    expect(textOf(list(change, isPaused))).toContain(label);
  });

  it("menyebut siapa yang menulis terakhir, dan kapan", () => {
    expect(textOf(list())).toMatch(/Dimas Aryo 14\.01 Restu: Siap, Kak\./);
    expect(textOf(list({ latest: { ...row.latest, sender: "owner" } }))).toContain("Kamu: Siap, Kak.");
    expect(textOf(list({ latest: { ...row.latest, sender: "customer", text: "Halo?" } }))).toMatch(/14\.01 Halo\?/);
    expect(list()).toContain('href="/percakapan/c1"');
  });
});

describe("isi percakapan", () => {
  const step = { id: "s1", label: "Cek ongkir", decision: { kind: "ALLOW" as const }, approval: null };
  const timeline: ChatView["timeline"] = [
    { kind: "message", id: "m1", sender: "customer", text: "Buka https://jahat.example ya", picture: null, time: "14.00" },
    { kind: "steps", runId: "r1", steps: [step, { ...step, id: "s2", label: "Beri diskon", decision: { kind: "REQUIRE_APPROVAL" }, approval: { status: "pending", isQuestion: false } }] },
    { kind: "message", id: "m2", sender: "agent", text: "Bayar di https://toko.example/bayar/1", picture: null, time: "14.01" },
    { kind: "message", id: "m3", sender: "owner", text: "Makasih ya", picture: null, time: "14.02" },
    { kind: "message", id: "m4", sender: "system", text: "Pembayaran diterima", picture: null, time: "14.03" },
  ];
  const html = markupOf(ChatWindow, { customerName: "Dimas Aryo", timeline, children: "KAKI" });

  it("menyebut penulis tiap pesan, dan langkah agen dengan siapa yang mengizinkannya", () => {
    expect(textOf(html)).toMatch(/Dimas Aryo Buka .*Cek ongkir otomatis Beri diskon: perlu restu .*Restu Bayar .*Kamu Makasih ya .*Pesan otomatis Pembayaran diterima .*KAKI/);
    expect(html).toContain('href="/jejak/r1"');
  });

  // Id langkah hanya unik di dalam satu run. Kunci React tidak tertulis di HTML, jadi dibaca dari pohon elemennya.
  it("langkah dari run yang berbeda punya kunci sendiri walau id-nya sama", () => {
    const keysIn = (node: ReactNode): string[] => {
      if (Array.isArray(node)) return node.flatMap(keysIn);
      return isValidElement<{ children?: ReactNode }>(node) ? [node.key ?? [], keysIn(node.props.children)].flat() : [];
    };
    const groups = ["r1", "r2"].map((runId) => ({ kind: "steps" as const, runId, steps: [step] }));
    const keys = keysIn(ChatWindow({ customerName: "Dimas Aryo", timeline: groups, children: null }));
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
  });

  it("hanya tautan dari toko yang bisa ditekan", () => {
    expect(html).toContain('href="https://toko.example/bayar/1"');
    expect(html).not.toContain('href="https://jahat.example"');
  });
});

describe("pesanan pelanggannya", () => {
  const history = (orderCount: number, orders: ChatView["orders"]) => textOf(markupOf(CustomerOrders, { customer: { name: "Yoga Pratama", orderCount, totalSpentIdr: orderCount * 65_000 }, orders }));
  const order = { code: "KTH-1016", totalIdr: 65_000 };

  it("menyebut berapa kali ia memesan", () => {
    expect(history(0, [])).toContain("Belum pernah memesan.");
    expect(history(2, [{ ...order, status: "paid" }])).toContain("Sudah 2 kali memesan, belanjanya Rp130.000.");
  });

  it.each(["draft", "cancelled"] as const)("yang baru punya pesanan %s tidak disebut belum pernah memesan", (status) => {
    expect(history(0, [{ ...order, status }])).toMatch(/Belum ada pesanan yang jadi\. .*KTH-1016/);
    expect(history(0, [{ ...order, status }])).not.toContain("Belum pernah memesan.");
  });
});

describe("kaki percakapan", () => {
  const chat = { id: "c1", customerId: "dimas", customerName: "Dimas Aryo", isBlocked: false, isTakenOver: false, unanswered: [], activity: "idle" as const, openTask: null, newsRun: null, timeline: [] };
  const footer = (change: Partial<typeof chat> | object = {}, isPaused = false) => textOf(markupOf(ChatFooter, { chat: { ...chat, ...change }, isPaused }));

  it("selama dipegang pemilik ada kotak balasan, tanpa itu ada keterangan siapa yang membalas", () => {
    expect(footer({ isTakenOver: true })).toMatch(/Balasanmu untuk Dimas Aryo .*Kirim balasan/);
    expect(footer({ isTakenOver: true, openTask: "Mengurus pembayaran KTH-1012" })).toMatch(/Tertunda: mengurus pembayaran KTH-1012\. Kembalikan ke Restu supaya dilanjutkan\. .*Kirim balasan/);
    expect(footer({ openTask: "Mengurus pembayaran KTH-1012" })).not.toContain("Tertunda"); // Sedang atau segera dikerjakan.
    expect(footer()).toContain("Restu yang membalas di sini. Ambil alih kalau kamu mau membalas sendiri.");
    expect(footer({ activity: "waiting" })).toContain("Restu melanjutkan sesudah kamu memutuskan kartunya.");
    expect(footer({}, true)).toContain("Restu sedang dijeda, jadi belum ada yang membalas. Ambil alih kalau kamu mau membalas sendiri.");
    expect(footer({ isBlocked: true })).toContain("Kamu memblokir pelanggan ini, jadi Restu tidak membalas. Ambil alih kalau kamu mau membalas sendiri.");
  });

  it("yang berhenti sebelum selesai menyebut sebabnya dan bisa dicoba lagi", () => {
    const newsRun = { status: "failed", error: "jatah AI habis", files: [], events: [], finishedAt: now.toISOString(), summary: null };
    const news = markupOf(ChatNews, { chat: { ...chat, activity: "stuck", newsRun: newsRun as unknown as ChatView["newsRun"] } });
    expect(textOf(news)).toMatch(/Belum berhasil .*Restu berhenti karena jatah AI habis\. .*Coba lagi/);
    expect(footer({ activity: "stuck" })).toContain("Restu berhenti sebelum selesai. Ambil alih kalau kamu mau membalas sendiri.");
  });

  it("tombolnya menyebut hasilnya", () => {
    const button = (isTakenOver: boolean) => textOf(markupOf(HolderButton, { chat: { ...chat, isTakenOver } })).trim();
    expect(button(false)).toBe("Ambil alih");
    expect(button(true)).toBe("Kembalikan ke Restu");
  });
});
