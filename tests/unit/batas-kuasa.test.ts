import { describe, expect, it, vi } from "vitest";
import type { MandateView } from "@/agent/mandate/view";
import { decide, standingRule } from "@/agent/policy/engine";
import { ACTIONS, DEFAULT_ACTIONS, LEVELS, ownerSettingsOf, parseMandate, type Action, type OwnerSettings } from "@/agent/policy/mandate";
import { discountRule, orderRule, refundRule } from "@/agent/policy/rules";
import { findTool, TOOLS } from "@/agent/tools/registry";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { MandateForm } from "@/ui/mandate/mandate-form";
import { controlOf, sentenceOf, zonesOf, type RangedAction } from "@/ui/mandate/zones";
import { markupOf, textOf } from "./stage-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) })); // Hanya ada di dalam Next.js.

const toolNamed = (name: Action) => {
  const tool = findTool(name);
  if (!tool) throw new Error(name);
  return tool;
};
const actions = ACTIONS.map((name) => {
  const tool = toolNamed(name);
  return { name, label: tool.label, waitsAt: LEVELS.filter((level) => standingRule(tool, { autonomy_level: level, actions: DEFAULT_ACTIONS }) !== null) };
});
const bundled = ownerSettingsOf(parseMandate(DEFAULT_MANDATE));
const rowOf = (name: Action) => actions.find((action) => action.name === name) ?? actions[0]!;

// Yang ditegakkan mesin kebijakan untuk satu nilai, dalam kata-kata halamannya.
const RULES = {
  apply_discount: (percent: number, mandate: ReturnType<typeof parseMandate>) => discountRule({ percent, approvedPct: null, refusedPct: null, problem: null }, mandate),
  create_payment_link: (valueIdr: number, mandate: ReturnType<typeof parseMandate>) => orderRule({ valueIdr, discountPct: 0, problem: null }, mandate),
  issue_refund: (amountIdr: number, mandate: ReturnType<typeof parseMandate>) => refundRule({ amountIdr, paidIdr: 1_000_000, refusals: 0, isMission: false, isManual: false }, mandate),
};
const CONTROL = { ALLOW: "auto", REQUIRE_APPROVAL: "ask", DENY: "deny" };

describe("yang tampil di halaman sama dengan yang ditegakkan", () => {
  const cases = LEVELS.flatMap((level) => (["auto", "ask", "deny"] as const).map((choice) => [level, choice] as const));

  it.each(cases)("tingkat %s, pilihan %s", (level, choice) => {
    for (const [discount, order, refund] of [[{ auto_max_pct: 10, hard_max_pct: 30 }, 2_000_000, 0], [{ auto_max_pct: 0, hard_max_pct: 0 }, 0, 50_000], [{ auto_max_pct: 20, hard_max_pct: 20 }, 100_000, 10_000]] as const) {
      const settings: OwnerSettings = {
        ...bundled,
        autonomy_level: level,
        actions: { ...bundled.actions, apply_discount: choice, create_payment_link: choice, issue_refund: choice },
        discount,
        order: { auto_max_idr: order },
        refund: { auto_max_idr: refund },
      };
      const mandate = parseMandate({ ...DEFAULT_MANDATE, ...settings });
      for (const [name, values] of [
        ["apply_discount", [1, 10, 11, 20, 21, 30, 31, 100]],
        ["create_payment_link", [1, 100_000, 100_001, 2_000_000, 2_000_001]],
        ["issue_refund", [1, 10_000, 10_001, 50_000, 50_001]],
      ] as const) {
        const zones = zonesOf(rowOf(name), settings);
        for (const value of values) {
          const situation = { scope: "customer", agentPaused: false, conversationStatus: "agent", mandate, usage: null, isApproved: false } as const;
          const enforced = decide(toolNamed(name), situation, () => RULES[name](value, mandate));
          const shown = zones.find(({ upTo }) => upTo === null || value <= upTo);
          expect(shown?.control, `${name} ${value}`).toBe(CONTROL[enforced.kind]);
        }
      }
    }
  });
});

it("tiap aksi yang mengubah data atau uang bisa diatur, kecuali yang memang selalu bertanya atau menyerahkan ke pemilik", () => {
  const adjustable = new Set<string>(ACTIONS);
  const others = TOOLS.filter(({ name, risk }) => !["read", "meta"].includes(risk) && !adjustable.has(name));
  expect(others.map(({ name }) => name)).toEqual(["confirm_payment_manually", "adjust_stock", "ask_owner", "handover_to_human"]);
});

describe("kalimat ambangnya", () => {
  const shown = (name: RangedAction, change: Partial<OwnerSettings>) => sentenceOf(name, zonesOf(rowOf(name), { ...bundled, ...change }));

  it.each<[Partial<OwnerSettings["discount"]>, string]>([
    [{}, "Diskon sampai 10% otomatis. 10–30% minta restu. Di atas 30% ditolak."],
    [{ auto_max_pct: 0 }, "Diskon sampai 30% minta restu. Di atas 30% ditolak."],
    [{ auto_max_pct: 30 }, "Diskon sampai 30% otomatis. Di atas 30% ditolak."],
    [{ auto_max_pct: 0, hard_max_pct: 0 }, "Semua diskon ditolak."],
  ])("diskon %j", (discount, text) => {
    expect(shown("apply_discount", { discount: { ...bundled.discount, ...discount } })).toBe(text);
  });

  it("tagihan dan refund", () => {
    expect(shown("create_payment_link", {})).toBe("Tagihan sampai Rp2.000.000 otomatis. Di atas Rp2.000.000 minta restu.");
    expect(shown("issue_refund", {})).toBe("Semua refund minta restu.");
    expect(shown("issue_refund", { refund: { auto_max_idr: 50_000 }, autonomy_level: "dampingi" })).toBe("Semua refund minta restu.");
    expect(shown("issue_refund", { actions: { ...bundled.actions, issue_refund: "deny" } })).toBe("Semua refund ditolak.");
  });
});

it("tingkat yang lebih ketat menang atas pilihan Otomatis, tetapi tidak melonggarkan yang dilarang", () => {
  const at = (autonomy_level: OwnerSettings["autonomy_level"], choice: "auto" | "deny") =>
    controlOf(rowOf("apply_discount"), { ...bundled, autonomy_level, actions: { ...bundled.actions, apply_discount: choice } });
  expect([at("mandat", "auto"), at("dampingi", "auto"), at("pantau", "deny")]).toEqual(["auto", "ask", "deny"]);
});

describe("halamannya", () => {
  const view: MandateView = {
    version: 2,
    settings: bundled,
    usage: { agent_messages_per_conversation_per_hour: 3, discount_total_per_day_idr: 23_700, refunds_per_day: 0, bulk_recipients_per_day: 2, runs_per_day: 12 },
    actions,
    history: [
      { version: 2, time: "25 Des 2026, 01.20 WIB", isByOwner: true, changes: ["Diskon otomatis: 5% jadi 10%"] },
      { version: 1, time: "25 Des 2026, 01.00 WIB", isByOwner: false, changes: [] },
    ],
  };
  const htmlOf = (settings: Partial<OwnerSettings> = {}) => markupOf(MandateForm, { initial: { ...view, settings: { ...bundled, ...settings } } });
  // Kotak pilihan untuk satu aksi, dari nama grupnya sampai grup berikutnya.
  const choicesOf = (html: string, name: Action) => [...html.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map(([tag]) => tag).filter((tag) => tag.includes(`name="${name}"`));
  const checkedIn = (tags: string[]) => tags.filter((tag) => tag.includes("checked")).map((tag) => tag.match(/value="(\w+)"/)?.[1]);

  it("menampilkan tingkat, ambang, aturan terkunci, dan riwayatnya", () => {
    const shown = textOf(htmlOf());
    for (const text of ["Pantau", "Dampingi", "Mandat", "Diskon sampai 10% otomatis.", "Refund tidak pernah melebihi", "Versi 2", "Diskon otomatis: 5% jadi 10%", "Versi 1"]) {
      expect(shown).toContain(text);
    }
    expect(shown).not.toContain("Simpan"); // Belum ada yang diubah.
  });

  // Yang terkunci hanya fotonya. Pemilik sendiri tetap bisa memastikan uangnya masuk (INV-05).
  it("aturan terkunci tidak menyangkal konfirmasi bayar dari pemilik", () => {
    const shown = textOf(htmlOf());
    expect(shown).toContain("Yang menentukan lunas penyedia pembayaran, atau kamu lewat Kartu Restu.");
    expect(shown).not.toMatch(/hanya penyedia pembayaran|dipastikan penyedianya/);
  });

  it("bagian yang tidak ikut disimpan bersama batasnya tampil di antara aturan terkunci dan riwayat", () => {
    const shown = textOf(markupOf(MandateForm, { initial: view, children: "Bagian lain" }));
    expect(shown).toMatch(/Selalu dilarang.*Bagian lain.*Riwayat perubahan/);
  });

  it("di tingkat Dampingi, Otomatis tidak bisa dipilih untuk aksi yang menunggu, dan yang terpilih Perlu restu", () => {
    const html = htmlOf({ autonomy_level: "dampingi" });
    const discount = choicesOf(html, "apply_discount");
    expect(checkedIn(discount)).toEqual(["ask"]);
    expect(discount[0]).toMatch(/disabled/);
    const message = choicesOf(html, "send_customer_message");
    expect(checkedIn(message)).toEqual(["auto"]);
    expect(message[0]).not.toMatch(/disabled/);
    expect(textOf(html)).toContain("Di tingkat Dampingi, aksi ini selalu minta restu.");
  });

  it("menyebut dari apa nilai tagihannya dihitung, dan kapan pelanggan dikabari", () => {
    expect(textOf(htmlOf())).toContain("Dihitung dari harga barang ditambah ongkir, sebelum dipotong diskon.");
    expect(textOf(htmlOf())).toContain("aksinya batal dengan aman dan pelanggan dikabari.");
    for (const change of [{ autonomy_level: "pantau" }, { actions: { ...bundled.actions, send_customer_message: "ask" } }] as const) {
      expect(textOf(htmlOf(change))).toContain("aksinya batal dengan aman.");
    }
  });

  it("pesan massal tidak punya pilihan Otomatis, dan itu bukan karena tingkatnya", () => {
    const html = htmlOf({ autonomy_level: "mandat" });
    const bulk = choicesOf(html, "send_bulk_messages");
    expect(bulk.map((tag) => tag.match(/value="(\w+)"/)?.[1])).toEqual(["ask", "deny"]);
    expect(checkedIn(bulk)).toEqual(["ask"]);
    expect(textOf(html)).not.toContain("Di tingkat Mandat, aksi ini selalu minta restu.");
    expect(textOf(html)).toContain("8 dari 9 aksi bisa otomatis");
  });

  it("kuitansi dan rekap bisa diminta menunggu restu atau dilarang, beserta akibatnya", () => {
    expect(checkedIn(choicesOf(htmlOf(), "create_document"))).toEqual(["auto"]);
    for (const [choice, effect] of [
      ["auto", "Restu membuat kuitansi sesudah pesanannya lunas, dan rekap penjualan bila kamu minta."],
      ["ask", "Setiap kuitansi dan rekap menunggu restumu."],
      ["deny", "Restu tidak membuat kuitansi atau rekap. Pelanggan tetap dikabari saat pembayarannya masuk."],
    ] as const) {
      expect(textOf(htmlOf({ actions: { ...bundled.actions, create_document: choice } }))).toContain(effect);
    }
  });

  it("mengirim pesan tidak punya pilihan Dilarang", () => {
    expect(choicesOf(htmlOf(), "send_customer_message")).toHaveLength(2);
    expect(choicesOf(htmlOf(), "issue_refund")).toHaveLength(3);
  });

  const slidersIn = (html: string) => [...html.matchAll(/aria-valuetext="([^"]+)"/g)].map(([, value]) => value);

  it("tiap sekring punya batas yang bisa digeser dan pemakaiannya", () => {
    expect(slidersIn(htmlOf()).slice(-5)).toEqual(["30 pesan", "Rp500.000", "5 kali", "100 pesan", "500 kali"]);
    const shown = textOf(htmlOf());
    for (const text of ["Terbanyak satu jam ini: 3 pesan", "Hari ini: Rp23.700", "Hari ini: 0 kali", "Hari ini: 2 pesan", "Hari ini: 12 kali"]) expect(shown).toContain(text);
  });

  it("penggeser batas otomatis hanya ada selama batas itu berpengaruh", () => {
    const limitsIn = (html: string) => slidersIn(html).slice(0, -5);
    expect(limitsIn(htmlOf())).toEqual(["10%", "30%", "Rp2.000.000", "Rp5.000", "Rp0", "30 menit"]);
    expect(limitsIn(htmlOf({ autonomy_level: "pantau" }))).toEqual(["30%", "30 menit"]);
    expect(limitsIn(htmlOf({ actions: { ...bundled.actions, apply_discount: "deny" } }))).toEqual(["Rp2.000.000", "Rp5.000", "Rp0", "30 menit"]);
  });
});
