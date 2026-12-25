import { describe, expect, it, vi } from "vitest";
import { StoreProfile } from "@/ui/console/store-profile";
import { LinkSteps, TelegramSettings } from "@/ui/console/telegram-settings";
import { markupOf, textOf } from "./stage-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) })); // Hanya ada di dalam Next.js.

const rina = { name: "Rina Safitri", linkedAt: new Date("2026-12-25T07:02:00Z"), isFailing: false };
const show = (change: Partial<Parameters<typeof TelegramSettings>[0]> = {}) => {
  const html = markupOf(TelegramSettings, { isOn: true, isShared: false, account: null, customerId: "dimas", ...change });
  return { text: textOf(html), buttons: [...html.matchAll(/<button.*?<\/button>/g)].map(([button]) => textOf(button).trim()) };
};

describe("Kartu Restu di Telegram", () => {
  it("selama botnya belum disiapkan: disebut apa adanya, tanpa tombol", () => {
    const { text, buttons } = show({ isOn: false });
    expect(text).toContain("Belum disiapkan di sini, jadi Kartu Restu hanya menunggu di halaman Restu.");
    expect(buttons).toEqual([]);
  });

  it("di toko bersama juri: sebabnya disebut, tanpa tombol", () => {
    const { text, buttons } = show({ isShared: true });
    expect(text).toContain("Toko ini dipakai bersama semua juri, jadi tidak bisa ditautkan ke Telegram satu orang.");
    expect(buttons).toEqual([]);
  });

  it("belum tertaut: menawarkan menautkannya", () => {
    const { text, buttons } = show();
    expect(text).toContain("Belum ada akun yang tertaut.");
    expect(buttons).toEqual(["Tautkan Telegram"]);
  });

  it("sudah tertaut: menyebut akunnya sejak kapan, dan bisa dilepas", () => {
    const { text, buttons } = show({ account: rina });
    expect(text).toContain("Tertaut ke akun Rina Safitri sejak 25 Des 2026, 14.02 WIB.");
    expect(text).not.toContain("ditolak Telegram");
    expect(buttons).toEqual(["Lepas tautan"]);
  });

  it("kartu terakhir tidak sampai: sebab dan jalan keluarnya disebut", () => {
    const { text, buttons } = show({ account: { ...rina, isFailing: true } });
    expect(text).toContain("Kartu terakhir ditolak Telegram, biasanya karena botnya diblokir. Buka blokirnya, lepas tautannya di sini, lalu tautkan lagi.");
    expect(buttons).toEqual(["Lepas tautan"]);
  });

  it("selama menunggu: tautan botnya, pesan yang sama untuk perangkat lain, dan berapa lama berlakunya", () => {
    const html = markupOf(LinkSteps, { invite: { bot: "restu_uji_bot", code: "Ab_3-x", minutes: 10 } });
    expect(html).toContain('href="https://t.me/restu_uji_bot?start=Ab_3-x"');
    const text = textOf(html);
    expect(text).toMatch(/kirim pesan ini ke @restu_uji_bot: \/start Ab_3-x/);
    expect(text).toContain("berlaku 10 menit sejak dibuat, untuk satu kali");
  });
});

it("profil toko menyebut semua yang dipakai Restu dan kurir, juga yang belum diisi", () => {
  const profile = { name: "Kopi Tepi Hujan", ownerName: "Rina", phone: "", originAddress: "Jl. Contoh No. 1, Bogor Tengah", originPostalCode: "16122", orderPrefix: "KTH" };
  expect(textOf(markupOf(StoreProfile, { profile }))).toMatch(
    /Nama toko Kopi Tepi Hujan .*Pemilik Rina .*Alamat pengirim Jl\. Contoh No\. 1, Bogor Tengah 16122 .*Telepon untuk kurir Belum diisi .*Kode pesanan Diawali KTH/,
  );
});
