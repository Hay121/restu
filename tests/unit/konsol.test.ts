import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Shell } from "@/agent/console/shell";
import { BranchLink } from "@/ui/console/branches";
import { ConsoleShell } from "@/ui/console/shell";
import { markupOf, textOf } from "./stage-view";

const opened = vi.hoisted(() => ({ path: "/beranda" }));
vi.mock("next/navigation", () => ({ usePathname: () => opened.path, useRouter: () => ({ refresh: () => {} }) }));
beforeEach(() => {
  opened.path = "/beranda";
});

const card = { title: "Beri diskon 20% untuk pesanan KTH-1016" } as Shell["pending"][number]["card"];
const calm: Shell = {
  mark: "1",
  store: { name: "Kopi Tepi Hujan", ownerName: "Rina", slug: "kopi-tepi-hujan-ab12cd34", expiresAt: new Date("2026-12-26T05:00:00.000Z"), isShared: false, customerId: "dimas" },
  agent: { isPaused: false, blownBecause: null, level: "mandat" },
  pending: [],
  needsYou: [],
};
const held = { customerName: "Sari Wulandari", awaitsReply: true };
const markup = (change: Partial<Shell> = {}) => markupOf(ConsoleShell, { shell: { ...calm, ...change }, children: "ISI HALAMAN" });
const partOf = (html: string, start: string, end: string) => {
  const from = html.indexOf(start);
  return from < 0 ? "" : textOf(html.slice(from, html.indexOf(end, from))).replace(/^[^>]*>/, "").trim();
};
const sideNav = (html: string) => partOf(html, '<nav aria-label="Menu"', "</nav>");
const bottomNav = (html: string) => partOf(html, '<nav aria-label="Menu utama"', "</nav>");

describe("navigasi konsol", () => {
  const current = (path: string) => {
    opened.path = path;
    const links = markup().matchAll(/<a[^>]*aria-current="(\w+)"[^>]*href="([^"]+)"|<a[^>]*href="([^"]+)"[^>]*aria-current="(\w+)"/g);
    return [...links].map((match) => [match[2] ?? match[3], match[1] ?? match[4]]);
  };

  it("di ponsel lima menu, sisanya di menu profil; di desktop semuanya di samping", () => {
    const html = markup();
    expect(bottomNav(html)).toBe("Beranda Restu Chat Pesanan Misi");
    expect(partOf(html, 'id="menu-lain"', "</ul>")).toBe("Batas Kuasa Batas diskon dan izin Restu Jejak Langkah demi langkah kerja Restu Pengaturan Telegram dan toko demomu");
    expect(sideNav(html)).toBe("Beranda Kotak Restu Percakapan Pesanan Misi Batas Kuasa Jejak Pengaturan");
  });

  it("jalan kembali ke demo ada di samping dan di menu profil", () => {
    expect(markup().match(/<a[^>]*href="\/demo"/g)).toHaveLength(2);
  });

  it("menandai halaman yang terbuka, juga dari halaman rinciannya", () => {
    expect(current("/beranda")).toEqual([["/beranda", "page"], ["/beranda", "page"]]);
    expect(current("/pesanan/KTH-1010")).toEqual([["/pesanan", "true"], ["/pesanan", "true"]]);
  });

  // Halaman yang tidak punya menunya sendiri dibuka dari kepala halaman induknya.
  it.each([
    ["/percakapan", "/pelanggan", "Pelanggan"],
    ["/pesanan", "/katalog", "Katalog"],
    ["/batas-kuasa", "/uji-batas", "Uji Batas"],
    ["/jejak", "/audit", "Audit"],
  ] as const)("dari %s ada jalan ke %s, dan di sana menu induknya yang ditandai", (parent, branch, label) => {
    const link = markupOf(BranchLink, { from: parent });
    expect(link).toContain(`href="${branch}"`);
    expect(textOf(link).trim()).toBe(label);
    for (const path of [branch, `${branch}/rincian`]) expect(new Set(current(path).map(([href, state]) => `${href} ${state}`))).toEqual(new Set([`${parent} true`]));
  });

  it("menghitung yang menunggu pemilik, dengan sebutannya untuk pembaca layar", () => {
    const pending = [{ customerId: "dimas", customerName: "Dimas Aryo", isQuestion: false, isProposal: false, card }];
    const html = markup({ pending, needsYou: [held, { customerName: "Lia Kusuma", awaitsReply: false }] });
    expect(bottomNav(html)).toBe("Beranda Restu 1 menunggu keputusanmu Chat 2 menunggu kamu Pesanan Misi");
    expect(sideNav(html)).toContain("Kotak Restu 1 menunggu keputusanmu Percakapan 2 menunggu kamu");
    expect(textOf(html)).toContain("Sari Wulandari menunggu balasanmu. Percakapan Lia Kusuma belum selesai.");
    expect(textOf(markup())).not.toMatch(/\d+ menunggu/);
  });
});

it("usulan batas dibacakan sebagai usulan", () => {
  const proposal = { customerId: null, customerName: null, isQuestion: false, isProposal: true, card: { ...card, title: "Naikkan batas diskon otomatis dari 10% jadi 20%" } };
  expect(textOf(markup({ pending: [proposal] }))).toContain("Restu mengusulkan batas baru: naikkan batas diskon otomatis dari 10% jadi 20%.");
});

it("menyebut toko siapa yang sedang dibuka, dan sampai kapan", () => {
  const own = textOf(markup());
  expect(own).toContain("Toko demo, berlaku sampai 26 Des 2026, 12.00 WIB");
  expect(own).not.toContain("juri");
  const shared = textOf(markup({ store: { ...calm.store, isShared: true, expiresAt: null } }));
  expect(shared).toContain("Toko bersama juri");
  expect(shared).not.toMatch(/Toko demo|berlaku sampai/);
});

describe("bilah atas dan kabarnya", () => {
  it("selalu menyebut toko, status agen, dan tombol Jeda", () => {
    expect(textOf(markup())).toMatch(/Kopi Tepi Hujan .*Status Restu: Mode Mandat .*Jeda/);
    const paused = textOf(markup({ agent: { isPaused: true, blownBecause: null, level: "mandat" } }));
    expect(paused).toMatch(/Dijeda .*Nyalakan lagi/);
    expect(paused).toContain("Restu dijeda. Tidak ada aksi yang berjalan sampai kamu menyalakannya lagi.");
  });

  it("membacakan restu baru sesudah isi halamannya, supaya kabar halaman itu sendiri tetap yang pertama", () => {
    const html = markup({ pending: [{ customerId: "dimas", customerName: "Dimas Aryo", isQuestion: false, isProposal: false, card }], needsYou: [held] });
    const status = html.indexOf('role="status"');
    expect(status).toBeGreaterThan(html.indexOf("ISI HALAMAN"));
    expect(textOf(html.slice(status))).toContain("Restu minta izin untuk Dimas Aryo: beri diskon 20% untuk pesanan KTH-1016. Sari Wulandari menunggu balasanmu.");
  });
});
