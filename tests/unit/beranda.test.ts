import { describe, expect, it, vi } from "vitest";
import type { Activity } from "@/domain/audit/latest";
import type { Today } from "@/domain/store/today";
import { ActivityList } from "@/ui/console/activity-list";
import { Greeting } from "@/ui/console/greeting";
import { greetingOf } from "@/ui/console/greeting-text";
import { TodayNote } from "@/ui/console/today-note";
import { HeldList, needsOwner, WorkingList } from "@/ui/console/working-list";
import { openScreen } from "./live-view";
import { markupOf, textOf } from "./stage-view";

vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./live-view")).useState }));

const now = new Date("2026-12-25T07:02:00Z"); // 14.02 WIB

describe("sapaan Restu", () => {
  const greet = (change: Partial<Parameters<typeof greetingOf>[0]>) => greetingOf({ ownerName: "Rina", pending: 0, awaiting: 0, hasDecided: false, isPaused: false, ...change });

  it.each([
    ["ada yang menunggu", { pending: 3 }, "asking", "Permisi, Rina. Ada 3 yang menunggu restumu."],
    ["kartu disebut lebih dulu daripada pelanggan yang menunggu dibalas", { pending: 3, awaiting: 2 }, "asking", "Permisi, Rina. Ada 3 yang menunggu restumu."],
    ["pelanggan menunggu pemilik sendiri", { awaiting: 1 }, "asking", "Permisi, Rina. Ada 1 pelanggan yang menunggumu."],
    ["tidak ada yang menunggu", {}, "calm", "Belum ada yang perlu kamu putuskan. Aku sedang berjaga."],
    ["dijeda", { isPaused: true }, "asleep", "Belum ada yang perlu kamu putuskan. Aku sedang dijeda."],
    ["dijeda, kartunya masih menunggu", { isPaused: true, pending: 1 }, "asleep", "Aku sedang dijeda, Rina. Ada 1 yang menunggu restumu."],
    ["dijeda, pelanggannya masih menunggu", { isPaused: true, awaiting: 1 }, "asleep", "Aku sedang dijeda, Rina. Ada 1 pelanggan yang menunggumu."],
    ["baru memutuskan, masih ada sisanya", { hasDecided: true, pending: 2 }, "happy", "Terima kasih, Rina. Tinggal 2 lagi."],
    // Sisanya bisa saja kedaluwarsa atau ditarik, jadi sapaannya tidak mengaku semuanya sudah diputuskan.
    ["baru memutuskan, tidak ada sisanya", { hasDecided: true }, "happy", "Terima kasih, Rina. Tidak ada lagi yang menunggu restumu."],
    ["baru memutuskan, masih ada pelanggan yang menunggu", { hasDecided: true, awaiting: 2 }, "happy", "Terima kasih, Rina. Tinggal 2 pelanggan yang menunggumu."],
    ["baru memutuskan, lalu dijeda", { hasDecided: true, isPaused: true }, "asleep", "Belum ada yang perlu kamu putuskan. Aku sedang dijeda."],
  ])("%s", (_case, change, mood, text) => {
    expect(greet(change)).toEqual({ mood, text });
  });

  it("berterima kasih untuk yang diputuskan selagi halamannya terbuka, lalu kembali meminta begitu ada permintaan baru", () => {
    const props = { ownerName: "Rina", pendingIds: ["a1", "a2"], decidedIds: ["a0"], awaiting: 0, isPaused: false };
    const { html } = openScreen(Greeting, props);
    const shown = () => {
      html(); // State yang diubah selagi digambar baru terbaca di gambar berikutnya.
      return textOf(html());
    };
    expect(shown()).toContain("Permisi, Rina. Ada 2 yang menunggu restumu.");
    Object.assign(props, { pendingIds: ["a2"], decidedIds: ["a1", "a0"] });
    expect(shown()).toContain("Terima kasih, Rina. Tinggal 1 lagi.");
    Object.assign(props, { pendingIds: ["a2", "a3"] });
    expect(shown()).toContain("Permisi, Rina. Ada 2 yang menunggu restumu.");
    Object.assign(props, { pendingIds: ["a2"], decidedIds: ["a3", "a1", "a0"] });
    expect(shown()).toContain("Terima kasih, Rina. Tinggal 1 lagi.");
  });
});

describe("nota hari ini", () => {
  const today: Today = {
    newOrders: 3,
    incomeIdr: 204_000,
    awaiting: { count: 3, totalIdr: 468_000, oldestAt: new Date("2026-12-23T06:02:00Z") },
    toShip: [{ code: "KTH-1015", customerName: "Mbak Intan" }],
  };
  const billing = { storeSlug: "toko", billingCommand: "Tagih semua pesanan yang belum dibayar." };
  const markup = (change: Partial<Today> = {}) => markupOf(TodayNote, { today: { ...today, ...change }, now, ...billing });

  it("menyebut keempat angkanya, dan yang bisa langsung dikerjakan", () => {
    const html = markup();
    for (const text of ["25 Des 2026", "Pesanan masuk 3", "Omzet Rp204.000 termasuk ongkir", "Belum dibayar Rp468.000", "3 pesanan, yang paling lama dibuat 49 jam lalu", "Perlu dikemas 1 pesanan", "KTH-1015 untuk Mbak Intan"]) {
      expect(textOf(html)).toContain(text);
    }
    for (const href of ["/pesanan?status=awaiting_payment", "/pesanan/KTH-1015", "/misi"]) expect(html).toContain(`href="${href}"`);
  });

  it("hari yang sepi tetap terbaca, tanpa jalan ke daftar yang kosong", () => {
    const html = markup({ newOrders: 0, incomeIdr: 0, awaiting: { count: 0, totalIdr: 0, oldestAt: null }, toShip: [] });
    expect(textOf(html)).toMatch(/Pesanan masuk 0 .*Rp0 .*Belum dibayar tidak ada .*Perlu dikemas tidak ada/);
    expect(html).not.toContain("<a");
  });

  it("yang perlu dikemas disebut paling banyak tiga, sisanya di halaman Pesanan", () => {
    const toShip = ["KTH-1015", "KTH-1016", "KTH-1017", "KTH-1018"].map((code) => ({ code, customerName: "Mbak Intan" }));
    const html = markup({ toShip });
    expect(textOf(html)).toContain("Perlu dikemas 4 pesanan");
    expect(textOf(html)).not.toContain("KTH-1018");
    // Yang perlu dikemas bisa berstatus lunas atau disiapkan, jadi daftarnya tidak boleh disaring menurut satu status.
    expect(html).toMatch(/href="\/pesanan"[^>]*>Lihat 1 lainnya di Pesanan/);
  });

  it("barang yang siap dikirim tampil sebagai gambar, sebanyak yang dipesan", () => {
    const withGoods = (goods: string) => markupOf(TodayNote, { today, parcels: [{ code: "KTH-1015", goods }], now, ...billing });
    const pictures = (html: string) => html.match(/<svg/g)?.length ?? 0;
    expect(pictures(withGoods("2 Cold Brew 1 liter"))).toBe(2);
    expect(pictures(withGoods("1 Cold Brew 1 liter, 1 Keripik Talas"))).toBe(2);
    expect(pictures(markup())).toBe(0);
  });
});

describe("aktivitas terbaru", () => {
  const row: Activity = {
    id: 1, actor: "agent", isApproved: false, action: "order.billed", entityType: "order", entityId: "o1", orderCode: "KTH-1016", customerName: null,
    summary: "Tagihan KTH-1016 sebesar Rp204.000 dibuat", createdAt: new Date("2026-12-25T07:01:00Z"),
  };
  const chat = { entityType: "conversation", entityId: "c1", orderCode: null, customerName: "Dimas Aryo" };
  const markup = (change: Partial<Activity>) => markupOf(ActivityList, { rows: [{ ...row, ...change }], now });

  it.each<[string, Partial<Activity>, string, string]>([
    ["agen sendiri", {}, "Tagihan KTH-1016 sebesar Rp204.000 dibuat Otomatis, 14.01", "/pesanan/KTH-1016"],
    ["agen atas restu", { isApproved: true, action: "order.discounted", summary: "Diskon 15% untuk KTH-1016" }, "Diskon 15% untuk KTH-1016 Direstui, 14.01", "/pesanan/KTH-1016"],
    ["agen meminta izin", { action: "approval.requested", entityType: "approval", entityId: "a1", orderCode: null, summary: "Minta izin: Beri diskon" }, "Minta izin: Beri diskon Perlu restu, 14.01", "/restu"],
    ["pelanggan menulis", { ...chat, actor: "customer", action: "message.received" }, "Dimas Aryo menulis Pelanggan, 14.01", "/percakapan/c1"],
    ["agen membalas", { ...chat, action: "message.sent" }, "Restu membalas Dimas Aryo Otomatis, 14.01", "/percakapan/c1"],
    ["pemilik membalas", { ...chat, actor: "owner", action: "message.sent" }, "Kamu membalas Dimas Aryo Kamu, 14.01", "/percakapan/c1"],
    ["templat terkirim", { ...chat, actor: "system", action: "message.sent" }, "Pesan otomatis terkirim ke Dimas Aryo Sistem, 14.01", "/percakapan/c1"],
    ["diambil alih", { ...chat, actor: "owner", action: "conversation.taken_over" }, "Kamu mengambil alih percakapan Dimas Aryo Kamu", "/percakapan/c1"],
    ["run yang gagal", { actor: "system", action: "run.failed", entityType: "run", entityId: "r1", orderCode: null, summary: "Restu berhenti: jatah AI habis" }, "Restu berhenti: jatah AI habis Sistem", "/jejak/r1"],
    ["keputusan pemilik", { actor: "owner", action: "approval.approved", entityType: "approval", entityId: "a1", orderCode: null, summary: "Disetujui: Beri diskon" }, "Disetujui: Beri diskon Kamu", "/restu?tab=diputuskan"],
    ["Batas Kuasa", { actor: "owner", action: "mandate.updated", entityType: "mandate", entityId: "t1", orderCode: null, summary: "Batas Kuasa versi 2 disimpan" }, "Batas Kuasa versi 2 disimpan Kamu", "/batas-kuasa"],
  ])("%s", (_case, change, text, href) => {
    const html = markup(change);
    expect(textOf(html).trim()).toContain(text);
    expect(html).toContain(`href="${href}"`);
  });

  it("yang tidak punya halaman sendiri tidak menjadi tautan, dan yang bukan hari ini menyebut tanggalnya", () => {
    const html = markup({ actor: "system", action: "sandbox.created", entityType: "tenant", entityId: "t1", orderCode: null, summary: "Toko demo dibuat", createdAt: new Date("2026-12-24T07:01:00Z") });
    expect(html).not.toContain("<a");
    expect(textOf(html)).toContain("Sistem, 24 Des");
  });
});

describe("yang sedang berjalan", () => {
  const run = { id: "r1", goal: "Menjawab pesan Sari Wulandari", startedAt: new Date("2026-12-25T07:01:00Z"), lastStep: { sentence: "Mengecek ongkir ke Tebet", isRunning: true } };

  it("menyebut tujuan, sejak kapan, dan langkah terakhirnya, menuju Jejak", () => {
    const html = markupOf(WorkingList, { runs: [run, { ...run, id: "r2", lastStep: null }], now });
    expect(textOf(html)).toMatch(/Menjawab pesan Sari Wulandari sejak 14\.01 Mengecek ongkir ke Tebet .*sejak 14\.01 Belum ada langkah/);
    expect(html).toContain('href="/jejak/r1"');
    expect(textOf(markupOf(WorkingList, { runs: [], now }))).toContain("Tidak ada yang sedang dikerjakan.");
  });

  const held = { id: "c1", customerName: "Sari Wulandari", isTakenOver: true, isOnHold: false, unanswered: [], openTask: null };

  it("selama Restu dijeda, yang belum dijawab ikut tampil, dan jalan keluarnya menyalakan Restu", () => {
    const chats = [
      { ...held, isTakenOver: false, isOnHold: true, unanswered: ["Halo?"] },
      { ...held, id: "c2", customerName: "Bu Ratna", isTakenOver: false, isOnHold: true, openTask: "Mengurus pembayaran KTH-1012" },
    ];
    const shown = textOf(markupOf(HeldList, { chats }));
    expect(shown).toMatch(/Sari Wulandari belum dijawab Halo\? .*Bu Ratna ditahan Tertunda: mengurus pembayaran KTH-1012\. Nyalakan Restu supaya dilanjutkan\./);
    expect(shown).not.toContain("belum selesai");
    expect(chats.every(needsOwner)).toBe(true);
  });

  it("percakapan di tanganmu menyebut siapa yang masih menunggu, dan pesan terakhirnya", () => {
    const html = markupOf(HeldList, {
      chats: [
        { ...held, unanswered: ["Halo?", "Kak?"] },
        { ...held, id: "c2", customerName: "Lia Kusuma" },
        { ...held, id: "c3", customerName: "Bu Ratna", isTakenOver: false, unanswered: ["Ada diskon?"] },
      ],
    });
    expect(textOf(html)).toMatch(/Sari Wulandari menunggu balasanmu Kak\? .*Lia Kusuma sudah kamu balas .*Bu Ratna belum selesai Ada diskon\?/);
    expect(html).toContain('href="/percakapan/c1"');
  });

  it("yang perlu dibalas hanya yang masih menunggu pemilik", () => {
    expect(needsOwner(held)).toBe(false);
    expect([{ unanswered: ["Halo?"] }, { isTakenOver: false }, { openTask: "Mengurus pembayaran KTH-1012" }].map((change) => needsOwner({ ...held, ...change }))).toEqual([true, true, true]);
  });

  it("paling banyak empat percakapan, sisanya di halaman Percakapan", () => {
    const chats = ["Sari", "Lia", "Bayu", "Intan", "Yoga", "Fajar"].map((customerName, index) => ({ ...held, id: `c${index}`, customerName, unanswered: ["Halo?"] }));
    const html = markupOf(HeldList, { chats });
    expect(textOf(html)).not.toMatch(/Yoga|Fajar/);
    expect(html).toMatch(/href="\/percakapan"[^>]*>Lihat 2 lainnya di Percakapan/);
    expect(markupOf(HeldList, { chats: chats.slice(0, 4) })).not.toContain("lainnya");
  });

  it("pembayaran atau kiriman yang belum diurus disebut di luar balonnya, karena bukan ucapan pelanggan", () => {
    const openTask = "Mengurus pembayaran KTH-1012";
    const html = markupOf(HeldList, {
      chats: [
        { ...held, id: "c1", customerName: "Fajar Nugroho", isTakenOver: false, openTask },
        { ...held, id: "c2", customerName: "Bu Ratna", openTask },
        { ...held, id: "c3", unanswered: ["Halo?"], openTask },
      ],
    });
    expect(textOf(html).split("KTH-1012").map((part) => part.trim())).toEqual([
      "Fajar Nugroho belum selesai Belum selesai: mengurus pembayaran",
      ". Bu Ratna menunggu kamu kembalikan Tertunda: mengurus pembayaran",
      ". Kembalikan ke Restu supaya dilanjutkan. Sari Wulandari menunggu balasanmu Halo? Tertunda: mengurus pembayaran",
      ". Kembalikan ke Restu supaya dilanjutkan.",
    ]);
  });
});
