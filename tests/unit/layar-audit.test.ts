import { describe, expect, it, vi } from "vitest";
import type { AuditEntry } from "@/domain/audit/entry";
import { readAuditQuery } from "@/domain/audit/filter";
import type { AuditCheck } from "@/domain/audit/verify";
import { CheckResult } from "@/ui/console/audit-check";
import { AuditFilter } from "@/ui/console/audit-filter";
import { AuditTable } from "@/ui/console/audit-table";
import { markupOf, textOf } from "./stage-view";

vi.mock("next/navigation", () => ({ usePathname: () => "/audit", useRouter: () => ({ refresh: () => {} }) }));

describe("tabel audit", () => {
  const entry: AuditEntry = {
    id: 40, seq: 12, hash: "ab".repeat(32), actor: "agent", isApproved: false, action: "order.billed", label: "Tagihan dibuat", entityType: "order", entityId: "o1",
    orderCode: "KTH-1016", customerName: null, summary: "Tagihan KTH-1016 sebesar Rp204.000 dibuat", createdAt: new Date("2026-12-25T07:01:00Z"), // 14.01 WIB
  };
  const chat = { orderCode: null, entityType: "conversation", entityId: "c1", customerName: "Dimas Aryo" };
  const plain = { orderCode: null, customerName: null };
  const markup = (change: Partial<AuditEntry> = {}) => markupOf(AuditTable, { entries: [{ ...entry, ...change }] });
  const bodyOf = (html: string) => textOf(html.slice(html.indexOf("<tbody"))).trim();

  it("kepala tabelnya menyebut isi tiap kolom", () => {
    expect(textOf(markup()).trim()).toMatch(/^No\. Waktu Pelaku Aksi Tentang Ringkasan Jumat, 25 Des 2026 No\. 12 /);
  });

  it.each<[string, Partial<AuditEntry>, string, string]>([
    ["agen sendiri", {}, "No. 12 25 Des 14.01 Restu, otomatis Tagihan KTH-1016 sebesar Rp204.000 dibuat KTH-1016", "/pesanan/KTH-1016"],
    ["agen atas restu", { isApproved: true, label: "Diskon diberikan", summary: "Diskon 10% (Rp42.500) diberikan untuk KTH-1016" }, "Restu, direstui Diskon 10% (Rp42.500) diberikan untuk KTH-1016 KTH-1016", "/pesanan/KTH-1016"],
    ["agen meminta izin", { ...plain, action: "approval.requested", label: "Minta izin", entityType: "approval", summary: "Minta izin: Beri diskon" }, "Restu, perlu restu Minta izin: Beri diskon Kotak Restu", "/restu"],
    ["pelanggan menulis", { ...chat, actor: "customer", action: "message.received", label: "Pesan masuk", summary: "Pesan pelanggan masuk" }, "Pelanggan Pesan pelanggan masuk Dimas Aryo", "/percakapan/c1"],
    ["keputusan pemilik", { ...plain, actor: "owner", action: "approval.rejected", label: "Ditolak", entityType: "approval", summary: "Ditolak: Beri diskon" }, "Kamu Ditolak: Beri diskon Kotak Restu", "/restu?tab=diputuskan"],
    ["pekerjaan selesai", { ...plain, actor: "system", action: "run.completed", label: "Pekerjaan selesai", entityType: "run", entityId: "r1", summary: "Menjawab pesan Dimas Aryo" }, "Sistem Pekerjaan selesai Jejak Menjawab pesan Dimas Aryo", "/jejak/r1"],
    ["pekerjaan gagal", { ...plain, actor: "system", action: "run.failed", label: "Pekerjaan gagal", entityType: "run", entityId: "r1", summary: "Restu berhenti: jatah AI habis" }, "Sistem Pekerjaan gagal Jejak Restu berhenti: jatah AI habis", "/jejak/r1"],
    ["Batas Kuasa", { ...plain, actor: "owner", action: "mandate.updated", label: "Batas Kuasa diubah", entityType: "mandate", summary: "Batas Kuasa versi 2" }, "Kamu Batas Kuasa diubah Batas Kuasa Batas Kuasa versi 2", "/batas-kuasa"],
    ["Catatan Pemilik", { ...plain, actor: "owner", action: "note.added", label: "Catatan Pemilik ditambah", entityType: "owner_note", summary: "Catatan Pemilik ditambah: Stok menipis" }, "Kamu Catatan Pemilik ditambah: Stok menipis Batas Kuasa", "/batas-kuasa"],
    ["berkas dari pemilik", { ...plain, actor: "owner", action: "stock.file_uploaded", label: "Berkas stok diunggah", entityType: "file", summary: "Berkas stok toko.csv diunggah" }, "Kamu Berkas stok toko.csv diunggah Katalog", "/katalog"],
  ])("%s", (_case, change, text, href) => {
    const html = markup(change);
    expect(bodyOf(html)).toContain(text);
    expect(html).toContain(`href="${href}"`);
  });

  it("yang tidak punya halaman sendiri tidak menjadi tautan, dan waktunya bisa dibaca mesin", () => {
    const html = markup({ ...plain, actor: "system", action: "sandbox.created", label: "Toko demo dibuat", entityType: "tenant", summary: "Toko demo kopi dibuat" });
    expect(html).not.toContain("<a");
    expect(bodyOf(html)).toContain("Sistem Toko demo kopi dibuat Toko");
    expect(html).toContain('dateTime="2026-12-25T07:01:00.000Z"');
  });

  // "Tagihan dibuat" di atas "Tagihan KTH-1016 … dibuat" hanya membuat daftarnya dua kali lebih panjang.
  it("nama aksinya ditulis hanya bila ringkasannya belum menyebutnya", () => {
    expect(textOf(markup()).match(/dibuat/g)).toHaveLength(1);
    expect(textOf(markup({ summary: "Kuitansi KTH-1016 dikirim" }))).toMatch(/Tagihan dibuat .*Kuitansi KTH-1016 dikirim/);
  });

  it("catatan tanpa rantai mengaku tidak punya nomor", () => {
    expect(bodyOf(markup({ seq: null }))).toMatch(/^Jumat, 25 Des 2026 Tanpa nomor 25 Des 14\.01/);
  });

  it("harinya disebut sekali di atas catatan-catatannya, dan jumlah catatannya di paling atas", () => {
    const at = (id: number, time: string): AuditEntry => ({ ...entry, id, seq: id, createdAt: new Date(time) });
    const entries = [at(9, "2026-12-25T07:01:00Z"), at(8, "2026-12-25T02:00:00Z"), at(7, "2026-12-24T17:30:00Z"), at(6, "2026-12-24T16:30:00Z")]; // Yang ketiga pukul 00.30 WIB.
    const text = bodyOf(markupOf(AuditTable, { entries, caption: "1.532 catatan" }));
    expect(text.match(/(Jumat|Kamis), \d+ Des 2026|1\.532 catatan|No\. \d/g)).toEqual(["Jumat, 25 Des 2026", "1.532 catatan", "No. 9", "No. 8", "No. 7", "Kamis, 24 Des 2026", "No. 6"]);
  });

  it.each([
    ["changed", 12, "Isinya tidak cocok dengan kodenya"],
    ["unlinked", 12, "Tidak menyambung ke catatan sebelumnya"],
    ["unchained", null, "Ditulis tanpa rantai"],
  ] as const)("sesudah diperiksa, barisnya menyebut kenapa ia rusak: %s", (kind, seq, text) => {
    const problem = { kind, seq: 12, summary: entry.summary, createdAt: entry.createdAt };
    const show = (change: Partial<AuditCheck>) => textOf(markupOf(AuditTable, { entries: [{ ...entry, seq }], check: { total: 12, since: entry.createdAt, lastHash: entry.hash, problem, ...change } }));
    expect(show({})).toContain(text);
    expect(show({ problem: null })).not.toContain(text);
  });
});

describe("saringan audit", () => {
  const actions = [{ action: "message.received", label: "Pesan masuk" }, { action: "order.billed", label: "Tagihan dibuat" }];
  const markup = (params: Record<string, string> = {}) => markupOf(AuditFilter, { query: readAuditQuery(params), actions, today: "2026-12-25" });
  const current = (html: string) => [...html.matchAll(/<a[^>]*aria-current="true".*?<\/a>/g)].map(([link]) => textOf(link).trim().replaceAll(/\s+/g, " "));
  const chosen = (html: string) => [...html.matchAll(/<option value="([^"]*)" selected=""/g)].map(([, value]) => value);

  it("mengirim isiannya lewat alamat halaman ini", () => {
    const html = markup();
    expect(html).toMatch(/<form[^>]*action="\/audit"/);
    for (const name of ["aksi", "dari", "sampai"]) expect(html).toContain(`name="${name}"`);
    expect(textOf(html)).toMatch(/Semua\s+pelaku\s+Restu\s+Kamu\s+Pelanggan\s+Sistem/);
    expect(textOf(html)).toContain("Semua aksi Pesan masuk Tagihan dibuat");
    expect(chosen(html)).toEqual([""]);
    expect(current(html)).toEqual(["Semua pelaku"]);
    expect(textOf(html)).not.toContain("Hapus saringan");
  });

  it("pelakunya dipilih dengan sekali sentuh, tanpa menghapus saringan lain, dan mulai lagi dari catatan terbaru", () => {
    const links = (params: Record<string, string>) => [...markup(params).matchAll(/<a[^>]*href="(\/audit[^"]*)"/g)].map(([, href]) => href?.replaceAll("&amp;", "&"));
    expect(links({}).slice(0, 5)).toEqual(["/audit", ...["agent", "owner", "customer", "system"].map((actor) => `/audit?pelaku=${actor}`)]);
    expect(links({ aksi: "order.billed", sebelum: "31" }).slice(0, 2)).toEqual(["/audit?aksi=order.billed", "/audit?pelaku=agent&aksi=order.billed"]);
  });

  it("menunjukkan yang sedang dipakai, dan cara menghapusnya", () => {
    const html = markup({ pelaku: "agent", aksi: "order.billed", dari: "2026-12-24", sampai: "2026-12-25" });
    expect(chosen(html)).toEqual(["order.billed"]);
    expect(current(html)).toEqual(["Restu"]);
    expect(html).toMatch(/<input type="hidden" name="pelaku" value="agent"\/>/); // Ikut terkirim bersama aksi dan tanggalnya.
    expect(html).toMatch(/name="dari"[^>]*value="2026-12-24"|value="2026-12-24"[^>]*name="dari"/);
    expect(html).toMatch(/name="sampai"[^>]*value="2026-12-25"|value="2026-12-25"[^>]*name="sampai"/);
    expect(html).toMatch(/href="\/audit"[^>]*>Hapus saringan/);
  });

  it.each<[Record<string, string>, string]>([
    [{}, "Aksi dan tanggal"],
    [{ aksi: "order.billed" }, "Tagihan dibuat"],
    [{ aksi: "order.billed", dari: "2026-12-24", sampai: "2026-12-25" }, "Tagihan dibuat, 24 Des 2026 sampai 25 Des 2026"],
    [{ dari: "2026-12-24" }, "sejak 24 Des 2026"],
    [{ sampai: "2026-12-25" }, "sampai 25 Des 2026"],
    [{ dari: "2026-12-25", sampai: "2026-12-25" }, "25 Des 2026"],
  ])("formulirnya terlipat, dan tombolnya menyebut yang sedang dipakai: %o", (params, text) => {
    const html = markup(params);
    const shown = html.match(/<summary.*?<\/summary>/)![0].replace(/<span class="sr-only">.*?<\/span>/, "");
    expect(textOf(shown).trim()).toBe(text);
    expect(html).not.toContain("<details open");
  });

  it("tanggal yang paling sering dicari cukup disentuh, dan saringan lainnya tetap", () => {
    const html = markup({ pelaku: "owner", dari: "2026-12-24", sampai: "2026-12-24", sebelum: "31" });
    const ranges = [...html.matchAll(/<a[^>]*href="([^"]*)"[^>]*>(Hari ini|Kemarin|7 hari terakhir)</g)].map(([, href, name]) => [name, href!.replaceAll("&amp;", "&")]);
    expect(ranges).toEqual([
      ["Hari ini", "/audit?pelaku=owner&dari=2026-12-25&sampai=2026-12-25"],
      ["Kemarin", "/audit?pelaku=owner&dari=2026-12-24&sampai=2026-12-24"],
      ["7 hari terakhir", "/audit?pelaku=owner&dari=2026-12-19&sampai=2026-12-25"],
    ]);
    expect(current(html)).toEqual(["Kamu", "Kemarin"]);
  });

  it("halaman berikutnya bukan saringan, dan pelakunya cukup dikembalikan lewat Semua", () => {
    for (const params of [{ sebelum: "31" }, { pelaku: "owner" }] as Record<string, string>[]) expect(textOf(markup(params))).not.toContain("Hapus saringan");
  });
});

describe("hasil verifikasi rantai", () => {
  const whole: AuditCheck = { total: 1532, since: new Date("2026-12-24T02:12:00Z"), lastHash: "0f".repeat(32), problem: null };
  const broken = { seq: 1214, summary: "Diskon 15% untuk KTH-1016", createdAt: new Date("2026-12-25T07:01:00Z") };
  const show = (change: Partial<AuditCheck>) => textOf(markupOf(CheckResult, { check: { ...whole, ...change } })).trim();

  it("yang utuh menyebut jumlah, sejak kapan, dan kode terakhirnya", () => {
    expect(show({})).toBe(`1.532 catatan cocok, dari 24 Des 09.12 sampai sekarang. Kode catatan terakhir ${"0f".repeat(32)}`);
    expect(show({ total: 0, since: null, lastHash: null })).toBe("Belum ada catatan yang bisa diperiksa.");
  });

  // Bila sambungannya yang putus, yang ditulis ulang bisa catatan sebelumnya. Jadi tidak ada yang boleh disebut masih cocok.
  it.each([
    ["changed", "Catatan nomor 1.214 diubah sesudah ditulis: “Diskon 15% untuk KTH-1016” (25 Des 14.01). 1.213 catatan sebelumnya masih cocok."],
    ["missing", "Catatan nomor 1.214 hilang. Sesudahnya langsung “Diskon 15% untuk KTH-1016” (25 Des 14.01). 1.213 catatan sebelumnya masih cocok."],
    ["unlinked", "Catatan nomor 1.214 tidak menyambung ke catatan sebelumnya, jadi ada yang ditulis ulang: “Diskon 15% untuk KTH-1016” (25 Des 14.01)."],
    ["unchained", "Ada catatan yang diselipkan tanpa rantai: “Diskon 15% untuk KTH-1016” (25 Des 14.01). 1.213 catatan sebelumnya masih cocok."],
  ] as const)("yang rusak menyebut catatannya, dan sampai mana rantainya masih bisa dipercaya: %s", (kind, text) => {
    expect(show({ problem: { ...broken, kind } })).toBe(text);
  });

  it("catatan pertama yang rusak tidak punya catatan sebelumnya", () => {
    expect(show({ problem: { ...broken, kind: "changed", seq: 1 } })).toBe("Catatan nomor 1 diubah sesudah ditulis: “Diskon 15% untuk KTH-1016” (25 Des 14.01).");
  });
});
