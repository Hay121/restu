import { isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ChatRow, ChatView } from "@/agent/console/chats";
import type { ConsoleCard } from "@/agent/console/decisions";
import { ChatFooter, ChatNews, HolderButton } from "@/ui/console/chat-actions";
import { ChatHead } from "@/ui/console/chat-head";
import { ChatList } from "@/ui/console/chat-list";
import { daysOf, turnsOf } from "@/ui/console/chat-turns";
import { ChatWindow } from "@/ui/console/chat-window";
import { CustomerOrders } from "@/ui/console/customer-orders";
import type { Slip } from "@/ui/console/order-slip";
import { markupOf, textOf } from "./stage-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const now = new Date("2026-12-25T07:02:00Z"); // 14.02 WIB
const row: ChatRow = {
  id: "c1", customerId: "dimas", customerName: "Dimas Aryo", isBlocked: false, isTakenOver: false, unanswered: [], activity: "idle", isOnHold: false, openTask: null, stuckRunId: null, isAbandoned: false, needsYou: false,
  latest: { conversationId: "c1", sender: "agent", text: "Siap, Kak.", at: new Date("2026-12-25T07:01:00Z") },
};

describe("daftar percakapan", () => {
  const list = (change: Partial<ChatRow> = {}, isPaused = false) => markupOf(ChatList, { chats: [{ ...row, ...change }], isPaused, now });

  it.each<[string, Partial<ChatRow>, boolean, string]>([
    ["tenang", {}, false, "Ditangani Restu"],
    ["sedang dikerjakan", { activity: "working" }, false, "Restu sedang bekerja"],
    ["sedang dihentikan", { activity: "stopping" }, true, "Restu sedang berhenti"],
    ["menunggu restu", { activity: "waiting", needsYou: true }, false, "Menunggu restumu"],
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

  const card = { conversationId: "c1", status: "pending", isQuestion: false, minutesLeft: 22 } as ConsoleCard;
  const inbox = (chats: ChatRow[], cards: ConsoleCard[] = [], isPaused = false) => textOf(markupOf(ChatList, { chats, cards, isPaused, now }));

  it("yang menunggu pemilik ada di tumpukannya sendiri, di atas yang ditangani Restu", () => {
    const yoga = { ...row, id: "c2", customerName: "Yoga Pratama" };
    const waiting: ChatRow = { ...row, needsYou: true, activity: "waiting", unanswered: ["Halo?", "Boleh diskon?"] };
    expect(inbox([waiting, yoga], [card])).toMatch(/Menunggu kamu Dimas Aryo 14\.01 2 pesan belum dijawab Boleh diskon\? Menunggu restumu sisa 22 menit Putuskan Dimas Aryo Ditangani Restu Yoga Pratama/);
    expect(inbox([waiting], [{ ...card, isQuestion: true }])).toMatch(/Menunggu jawabanmu sisa 22 menit Jawab Dimas Aryo/);
    expect(inbox([yoga])).toMatch(/Tidak ada yang menunggumu\..*Ditangani Restu Yoga Pratama/);
    expect(inbox([{ ...row, isTakenOver: true }, yoga])).toMatch(/Kamu yang melayani Dimas Aryo .*Ditangani Restu Yoga Pratama/);
  });

  it("yang diblokir punya kelompoknya sendiri dan tidak dihitung ditangani Restu", () => {
    const [waiting, yoga, blocked]: ChatRow[] = [{ ...row, needsYou: true, activity: "stuck" }, { ...row, id: "c2", customerName: "Yoga Pratama" }, { ...row, id: "c3", customerName: "Pembeli Iseng", isBlocked: true }];
    const shown = inbox([waiting!, blocked!, yoga!]);
    expect(shown).toContain("1 ditangani Restu");
    expect(shown).toMatch(/Ditangani Restu Yoga Pratama .*Diblokir Pembeli Iseng/);
    expect(inbox([blocked!])).not.toContain("Ditangani Restu");
  });

  it("yang tertahan karena Restu dijeda menunggu pemilik, dan tombolnya membuka percakapannya", () => {
    const waiting: ChatRow = { ...row, needsYou: true, isOnHold: true, unanswered: ["Halo?"] };
    expect(inbox([waiting], [], true)).toMatch(/Menunggu kamu Dimas Aryo 14\.01 Halo\? Restu dijeda Buka Dimas Aryo/);
    expect(inbox([{ ...waiting, unanswered: [], openTask: "Mengurus pembayaran KTH-1012" }], [], true)).toContain("Nyalakan Restu supaya dilanjutkan.");
  });

  it.each<[string, Partial<ChatRow>, Partial<ConsoleCard>]>([
    ["Putuskan", { activity: "waiting" }, {}],
    ["Jawab", { activity: "waiting" }, { isQuestion: true }],
    ["Balas", { isTakenOver: true, unanswered: ["Halo?"] }, { status: "cancelled" }],
    ["Buka", { isTakenOver: true, openTask: "Mengurus pembayaran KTH-1012" }, { status: "cancelled" }],
    ["Periksa", { activity: "stuck" }, { status: "expired" }],
  ])("tombolnya menyebut yang ditunggu: %s", (verb, change, cardChange) => {
    expect(inbox([{ ...row, needsYou: true, ...change }], [{ ...card, ...cardChange }])).toContain(`${verb} Dimas Aryo`);
  });

  it("yang sudah diambil alih dan belum dibalas menunggu balasan pemilik", () => {
    expect(inbox([{ ...row, needsYou: true, isTakenOver: true, unanswered: ["Halo?"] }])).toContain("Menunggu balasanmu");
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
    expect(textOf(html)).toMatch(/Dimas Aryo Buka .*Restu Bayar .*Cek ongkir otomatis Beri diskon: perlu restu .*Kamu Makasih ya .*Pesan otomatis Pembayaran diterima .*KAKI/);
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

  it("langkah yang belum menghasilkan balasan berdiri sendiri, dan pesan beruntun orang yang sama dirapatkan", () => {
    const [ask, steps] = timeline;
    const turns = turnsOf([ask!, { ...ask!, id: "m1b" } as typeof ask & object, steps!]);
    expect(turns.map(({ message, steps: work, isFirst }) => [message?.sender, work?.runId, isFirst])).toEqual([["customer", undefined, true], ["customer", undefined, false], [undefined, "r1", true]]);
  });

  it("langkah otomatis yang berurutan disebut dalam satu baris, dan yang berulang cukup sekali", () => {
    const steps = ["Cari produk", "Cari produk", "Cek ongkir"].map((label, index) => ({ ...step, id: `s${index}`, label }));
    expect(textOf(markupOf(ChatWindow, { customerName: "Dimas Aryo", timeline: [{ kind: "steps", runId: "r1", steps }], children: null }))).toContain("Cari produk, cek ongkir otomatis Buka Jejaknya");
  });

  it("tautan bayar dan kuitansi dari server tampil sebagai tombol", () => {
    const text = "Lunas ya, Kak.\n\nKuitansi: https://toko.example/kuitansi/1\nBayar di sini: https://toko.example/bayar/2";
    const html = markupOf(ChatWindow, { customerName: "Dimas Aryo", timeline: [{ kind: "message", id: "m1", sender: "agent", text, picture: null, time: "14.01" }], children: null });
    expect(textOf(html)).toMatch(/Lunas ya, Kak\. +14\.01 +Buka kuitansi https:\/\/toko\.example\/kuitansi\/1 +Bayar di sini https:\/\/toko\.example\/bayar\/2/);
    expect(html).not.toContain("Bayar di sini: ");
  });

  it("rincian harga dari Restu tampil sebagai nota, sedangkan ketikan pemilik apa adanya", () => {
    const priced = (sender: "agent" | "owner") => markupOf(ChatWindow, { customerName: "Dimas Aryo", timeline: [{ ...timeline[0]!, sender, text: "Pesanannya:\n1 Kopi Rp85.000\nOngkir Rp10.000\nTotal Rp95.000" } as (typeof timeline)[number]], children: null });
    expect(textOf(priced("agent"))).toMatch(/Pesanannya: 1 Kopi Rp85\.000 Ongkir Rp10\.000 Total Rp95\.000/);
    expect(priced("agent")).toContain("<dl");
    expect(priced("owner")).not.toContain("<dl");
  });

  it("kepalanya membawa kembali ke daftarnya dan ke profil pelanggannya", () => {
    const head = markupOf(ChatHead, { customerId: "dimas", customerName: "Dimas Aryo" });
    expect(head).toContain('href="/percakapan"');
    expect(head).toContain('href="/pelanggan/dimas"');
  });

  it("menyebut harinya sekali, di pesan pertama hari itu", () => {
    const days = daysOf([{ id: "m1", createdAt: new Date("2026-12-23T07:00:00Z") }, { id: "m2", createdAt: new Date("2026-12-24T07:00:00Z") }, { id: "m3", createdAt: now }, { id: "m4", createdAt: now }], now);
    expect(turnsOf(timeline, days).map(({ day }) => day)).toEqual(["23 Des 2026", "Kemarin", "Hari ini", undefined]);
    expect(textOf(markupOf(ChatWindow, { customerName: "Dimas Aryo", timeline, days, children: null }))).toMatch(/23 Des 2026 Dimas Aryo .*Kemarin Restu .*Hari ini Kamu/);
  });

  it("hanya tautan dari toko yang bisa ditekan", () => {
    expect(html).toContain('href="https://toko.example/bayar/1"');
    expect(html).not.toContain('href="https://jahat.example"');
  });
});

describe("pesanan pelanggannya", () => {
  const history = (orderCount: number, orders: Slip[]) => textOf(markupOf(CustomerOrders, { customer: { name: "Yoga Pratama", orderCount, totalSpentIdr: orderCount * 65_000 }, orders, now }));
  const order = { code: "KTH-1016", totalIdr: 65_000, goods: "1 Kopi Robusta Lereng 200 g", createdAt: new Date("2026-12-25T01:02:00Z") };

  it("menyebut berapa kali ia memesan", () => {
    expect(history(0, [])).toContain("Belum pernah memesan.");
    expect(history(2, [{ ...order, status: "paid" }])).toContain("Sudah 2 kali memesan, belanjanya Rp130.000.");
  });

  it.each(["draft", "cancelled"] as const)("yang baru punya pesanan %s tidak disebut belum pernah memesan", (status) => {
    expect(history(0, [{ ...order, status }])).toMatch(/Belum ada pesanan yang jadi\. .*KTH-1016/);
    expect(history(0, [{ ...order, status }])).not.toContain("Belum pernah memesan.");
  });

  it("tiap notanya menyebut barang dan jumlahnya", () => {
    expect(history(1, [{ ...order, status: "paid" }])).toMatch(/KTH-1016 Rp65\.000 1 Kopi Robusta Lereng 200 g Lunas 6 jam lalu/);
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

  it("menyebut akibat memindahkan percakapannya sebelum dilakukan", () => {
    expect(footer({ activity: "waiting" })).toContain("Kalau kamu ambil alih, kartunya ditarik.");
    expect(footer({ isTakenOver: true })).toContain("Restu diam di sini sampai kamu mengembalikannya.");
    expect(footer({ isTakenOver: true, unanswered: ["Halo?"] })).toContain("Kalau dikembalikan, Restu yang menjawab pesan terakhirnya.");
    expect(footer({ isTakenOver: true, unanswered: ["Halo?"], isBlocked: true })).toContain("Restu diam di sini sampai kamu mengembalikannya.");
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
