import { describe, expect, it, vi } from "vitest";
import { GUIDE, type GuideStep } from "@/domain/demo/scenarios";
import { ChatWindow } from "@/ui/console/chat-window";
import { NextButton } from "@/ui/stage/next-button";
import { Phone } from "@/ui/stage/phone";
import type { Move } from "@/ui/stage/story";
import { TabBar } from "@/ui/stage/tab-bar";
import { openScreen } from "./live-view";
import { markupOf, quietPhone, textOf } from "./stage-view";

vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./live-view")).useState }));

type Props = Parameters<typeof Phone>[0];
const sent = { id: "m1", sender: "customer" as const, text: "udah aku transfer ya kak", picture: "/api/files/f1", time: "14.02" };
const props: Props = { ...quietPhone, customerName: "Fajar Nugroho" };
const show = (change: Partial<Props> = {}) => markupOf(Phone, { ...props, ...change });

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

it("kode dan takaran di dalam pesan tidak terpatah ke dua baris, dan kodenya tetap bisa disalin", () => {
  const text = "Paketnya sudah dikirim. Resi SIM-69850160, untuk pesanan KTH-1015.\nHalimun 200 g Rp85.000\nTotal Rp85.000";
  const html = show({ chat: [{ ...sent, sender: "agent", picture: null, text }] });
  expect(html).toContain('Resi <span class="whitespace-nowrap">SIM-69850160</span>, untuk pesanan <span class="whitespace-nowrap">KTH-1015</span>.');
  expect(html).toContain("Halimun 200\u00a0g");
});

describe("bukti transfer contoh di ponsel pembeli", () => {
  it("hanya ditawarkan bila ada tagihan yang belum dibayar", () => {
    expect(textOf(show())).not.toContain("ukti transfer");
    expect(textOf(show({ proof: "available" }))).toContain("Lampirkan bukti transfer contoh");
  });

  it("yang sudah terlampir bisa dilepas lagi", () => {
    const html = show({ proof: "attached" });
    expect(textOf(html)).toMatch(/Bukti transfer contoh terlampir Lepas/);
    expect(html, "tombolnya tidak hilang bersama fokusnya").toMatch(/<button[^>]*aria-pressed="true"[^>]*>.*Lampirkan bukti transfer contoh/);
  });
});

describe("rincian harga di obrolan", () => {
  const message = (text: string, sender: "agent" | "customer" = "agent") => [{ id: text, sender, text, picture: null, time: "14.03" }];
  const billIn = (text: string) => textOf(show({ chat: message(text) }).match(/<dl.*<\/dl>/s)?.[0] ?? "").trim();
  const items = "2 Kopi Arabika Halimun 200 g (giling halus) Rp170.000\n1 Keripik Talas 150 g Rp22.000";

  it("menjadi nota, dan kalimat lain di pesannya tetap ada", () => {
    const text = `Pesanannya sudah kucatat ya:\n${items}\nOngkir Rp12.000, jadi totalnya Rp204.000.\nDikirim ke Tebet.`;
    expect(billIn(text)).toBe("2 Kopi Arabika Halimun 200 g (giling halus) Rp170.000 1 Keripik Talas 150 g Rp22.000 Ongkir Rp12.000 Total Rp204.000");
    expect(textOf(show({ chat: message(text) }))).toMatch(/Pesanannya sudah kucatat ya: .*Total Rp204\.000 Dikirim ke Tebet\./);
  });

  it("menerima potongan harga, dan total yang ditambahkan server di baris sendiri", () => {
    expect(billIn(`${items}\nDiskon 10%: -Rp19.200\nOngkir: Rp12.000\nTotal: Rp184.800`)).toMatch(/Diskon 10% -Rp19\.200 Ongkir Rp12\.000 Total Rp184\.800$/);
    expect(billIn(`- 1 Keripik Talas 150 g Rp22.000\n- Potongan Rp2.000\n\nTotal Rp20.000`)).toBe("1 Keripik Talas 150 g Rp22.000 Potongan -Rp2.000 Total Rp20.000");
  });

  // Nota yang salah hitung lebih berbahaya daripada teks biasa.
  it.each<[string, string, ("agent" | "customer")?]>([
    ["jumlahnya tidak cocok", `${items}\nTotal Rp204.000`],
    ["hanya menyebut totalnya", "Pesanan KTH-1012 sebesar Rp204.000 belum dibayar ya, Kak."],
    ["tidak ada totalnya", items],
    ["ditulis pelanggan", `${items}\nTotal Rp192.000`, "customer"],
  ])("tetap teks biasa bila %s", (_case, text, sender = "agent") => {
    const html = show({ chat: message(text, sender) });
    expect(html).not.toContain("<dl");
    expect(textOf(html)).toContain(text.replaceAll("\n", " "));
  });

  it("tautan bayar dan kuitansinya menjadi tombol yang tetap menyebut alamatnya", () => {
    const html = show({ chat: message("Totalnya Rp22.000.\n\nBayar di sini: https://toko.test/bayar/abc") });
    expect(textOf(html.match(/<a [^>]*href="\/bayar\/abc".*?<\/a>/s)?.[0] ?? "")).toBe(" Bayar di sini https://toko.test/bayar/abc ");
    expect(textOf(show({ chat: message("Lunas ya, Kak. Kuitansi: https://toko.test/kuitansi/abc") }))).toContain("Lunas ya, Kak. Buka kuitansi https://toko.test/kuitansi/abc");
  });

  it("halaman bayar tiruan dibuka di tab yang sama, sedangkan milik penyedia dan kuitansinya di tab baru", () => {
    const linkIn = (text: string) => show({ chat: message(text) }).match(/<a [^>]*>/)?.[0] ?? "";
    expect(linkIn("Bayar di sini: https://toko.test/bayar/abc")).not.toContain("target=");
    expect(linkIn("Bayar di sini: https://checkout.penyedia.test/web/abc")).toContain('target="_blank"');
    expect(linkIn("Kuitansi: https://toko.test/kuitansi/abc")).toContain('target="_blank"');
  });

  it("sesudah kuitansinya datang, tombol bayarnya tidak lagi menonjol", () => {
    const bill = message("Bayar di sini: https://toko.test/bayar/abc");
    const receipt = message("Lunas ya, Kak. Kuitansi: https://toko.test/kuitansi/abc");
    const buttonsIn = (chat: Props["chat"]) => (show({ chat }).match(/<a [^>]*>/g) ?? []).map((link) => link.includes("tombol-polos"));
    expect(buttonsIn(bill)).toEqual([false]);
    expect(buttonsIn([...bill, ...receipt])).toEqual([true, false]);
    expect(buttonsIn([...bill, ...receipt, ...message("Bayar di sini: https://toko.test/bayar/def")])).toEqual([true, false, false]);
  });

  it("nama pengirimnya ditulis sekali untuk pesan yang berturut-turut", () => {
    const names = (html: string) => Array.from(html.matchAll(/<p class="([^"]*)"><svg[^>]*>(?:(?!<\/svg>).)*<\/svg> Restu, asisten AI</g), ([, look]) => look);
    const [first, second] = names(show({ chat: [...message("Satu"), ...message("Dua")] }));
    expect(first).toContain("text-agen");
    expect(second).toBe("sr-only"); // Untuk pembaca layar tetap disebut di tiap pesan.
  });
});

describe("pesan yang sedang dikirim", () => {
  const outgoing = "Kak, kopi Halimun 200 gr 2 bungkus ya.";

  it("langsung tampil di obrolannya, dan tombolnya menyebut sedang mengirim", () => {
    const shown = textOf(show({ outgoing, isSending: true }));
    expect(shown).toMatch(/Kak, kopi Halimun 200\sgr 2\sbungkus ya\. Sedang dikirim .*Mengirim…/);
    expect(shown).not.toContain("Sekarang kamu jadi");
  });

  it("menyusul di bawah pesan sebelumnya", () => {
    expect(textOf(show({ chat: [{ ...sent, picture: null }], outgoing, isSending: true }))).toMatch(/udah aku transfer ya kak 14\.02 .*Kak, kopi Halimun .*Sedang dikirim/);
  });
});

describe("obrolan yang masih kosong", () => {
  it("menyebut kamu sedang jadi siapa, dan bahwa contohnya tinggal dikirim", () => {
    expect(textOf(show({ draft: "Kak mau cold brew 2 liter" }))).toContain("Sekarang kamu jadi Fajar. Contoh pesannya sudah siap di bawah. Kirim saja, atau ubah dulu.");
    expect(textOf(show())).toContain("Sekarang kamu jadi Fajar. Tulis pesanmu seperti di aplikasi chat.");
  });

  it.each([
    ["percakapannya masih dibuka", { isLoading: true }],
    ["sudah ada pesan", { chat: [sent] }],
    ["yang tampil rekaman Mode Tur", { isReplay: true }],
  ])("tidak menyebutnya selama %s", (_case, change) => {
    expect(textOf(show({ draft: "Halo", ...change }))).not.toMatch(/Sekarang kamu jadi|Contoh pesannya/);
  });
});

describe("tombol besar di ponsel", () => {
  const [order, discount, payment] = [1, 2, 3].map((number) => GUIDE.find((step) => step.number === number)!) as [GuideStep, GuideStep, GuideStep];
  const buttonFor = (move: Move, change: Partial<Parameters<typeof NextButton>[0]> = {}) => {
    const onPress = vi.fn(), preventDefault = vi.fn();
    const { html, press } = openScreen(NextButton, { ref: { current: null }, move, customerName: "Dimas Aryo", isSending: false, onPress, ...change });
    return { html, onPress, preventDefault, press: () => press("", { preventDefault }) };
  };

  it.each<[Move, string]>([
    [{ kind: "send" }, "Kirim pesan Dimas"],
    [{ kind: "pay", orderCode: "KTH-1016", totalIdr: 204_000 }, "Bayar Rp204.000 (simulasi)"],
    [{ kind: "go", story: discount, isRepeat: false }, "Lanjut: Dimas minta diskon"],
    [{ kind: "go", story: order, isRepeat: true }, "Ulangi: Sari pesan kopi"],
    [{ kind: "go", story: payment, isRepeat: false }, "Lanjut: Sari membayar"],
    [{ kind: "more" }, "Percobaan lain"],
  ])("menyebut yang akan terjadi: %j", (move, name) => {
    expect(textOf(buttonFor(move).html()).trim()).toBe(name);
  });

  // Sesudah ditekan, tombol yang sama bisa langsung menjadi tombol kirim. Peramban yang tidak dicegah akan mengirim pesan
  // yang baru saja terisi, sebelum sempat dibaca.
  it("yang mengantar ke babak berikutnya tidak ikut mengirim pesannya", () => {
    const { press, onPress, preventDefault, html } = buttonFor({ kind: "go", story: discount, isRepeat: false });
    press();
    expect(onPress).toHaveBeenCalledOnce();
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(html()).toContain('type="button"');
  });

  it("yang mengirim dikerjakan formulirnya, jadi tidak dicegah dan tidak dikerjakan dua kali", () => {
    const { press, onPress, preventDefault, html } = buttonFor({ kind: "send" });
    press();
    expect(html()).toContain('type="submit"');
    expect(onPress).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it.each<[string, Move, boolean]>([
    ["bukan giliran ponselnya", { kind: "wait", text: "Restu sedang bekerja…", isBusy: true }, false],
    ["pesannya sedang dikirim", { kind: "send" }, true],
  ])("tidak melakukan apa pun selama %s", (_case, move, isSending) => {
    const { press, onPress, preventDefault, html } = buttonFor(move, { isSending });
    press();
    expect(onPress).not.toHaveBeenCalled();
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(html()).toContain('aria-disabled="true"');
  });
});

describe("berganti pelanggan", () => {
  const customers = ["Fajar Nugroho", "Bu Ratna", "Sari Wulandari", "Dimas Aryo", "Yoga Pratama", "Pembeli Iseng"].map((name) => ({ id: name.split(" ")[0]!.toLowerCase(), name }));
  const cast = { customers, customerId: "dimas", names: ["Sari Wulandari", "Dimas Aryo", "Yoga Pratama", "Pembeli Iseng", "Fajar Nugroho"], onPick: vi.fn() };
  const facesIn = (html: string) => Array.from(html.matchAll(/<button[^>]* value="([^"]+)" aria-label="([^"]+)" aria-pressed="(true|false)"/g), ([, id, name, isOpen]) => [id, name, isOpen === "true"]);

  it("hanya lewat wajah pemeran ceritanya, menurut urutannya, tanpa daftar tarik", () => {
    const html = show({ customerName: "Dimas Aryo", cast });
    expect(facesIn(html)).toEqual([["sari", "Sari Wulandari", false], ["dimas", "Dimas Aryo", true], ["yoga", "Yoga Pratama", false], ["pembeli", "Pembeli Iseng", false], ["fajar", "Fajar Nugroho", false]]);
    expect(html).not.toContain("<select");
    expect(textOf(html)).toContain("Kamu jadi Dimas");
  });

  it("orang di luar cerita ikut tampil selama percakapannya dibuka", () => {
    expect(facesIn(show({ cast: { ...cast, customerId: "bu" } })).filter(([, , isOpen]) => isOpen)).toEqual([["bu", "Bu Ratna", true]]);
    expect(facesIn(show({ cast })).map(([id]) => id)).not.toContain("bu");
  });

  it("sekali sentuh langsung berganti", () => {
    openScreen(Phone, { ...props, cast }).press("Yoga Pratama");
    expect(cast.onPick.mock.calls).toEqual([["yoga"]]);
  });

  it("tidak ditawarkan di rekaman Mode Tur, tetapi namanya tetap tertulis", () => {
    expect(facesIn(show())).toEqual([]);
    expect(textOf(show())).toContain("Fajar Nugroho");
  });
});

// Angka hanya untuk yang menunggu pemilik, supaya kabar baru tidak dikira harus diputuskan.
it("kabar baru di tab lain bertitik tanpa angka, dan hilang sesudah tabnya dibuka", () => {
  const props: Parameters<typeof TabBar>[0] = { tab: "phone", onTab: () => {}, waiting: 0, events: { phone: ["m1"], desk: [], restu: [] } };
  const { html } = openScreen(TabBar, props);
  expect(html()).not.toContain("kabar baru");
  props.events = { ...props.events, restu: ["e1", "e2"] };
  expect(html()).toContain("2 kabar baru");
  for (const tab of ["restu", "phone"] as const) {
    props.tab = tab;
    html();
  }
  expect(html()).not.toContain("kabar baru");
});
