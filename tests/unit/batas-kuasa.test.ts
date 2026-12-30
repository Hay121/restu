import { describe, expect, it, vi } from "vitest";
import { changesBetween } from "@/agent/mandate/changes";
import type { MandateView } from "@/agent/mandate/view";
import { decide, standingRule } from "@/agent/policy/engine";
import { ACTIONS, DEFAULT_ACTIONS, LEVELS, ownerSettingsOf, parseMandate, type Action, type OwnerSettings } from "@/agent/policy/mandate";
import { discountRule, orderRule, refundRule } from "@/agent/policy/rules";
import { findTool, TOOLS } from "@/agent/tools/registry";
import { DEFAULT_MANDATE } from "@/db/seed/data";
import { changesOf } from "@/ui/mandate/changes";
import { MandateForm } from "@/ui/mandate/mandate-form";
import { readBack } from "@/ui/mandate/read-back";
import { SaveBar } from "@/ui/mandate/save-bar";
import { TryDiscount } from "@/ui/mandate/try-discount";
import { controlOf, holderOf, sentenceOf, zonesOf, type RangedAction } from "@/ui/mandate/zones";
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

describe("Restu mengulangi aturannya", () => {
  const said = (change: Partial<OwnerSettings> = {}) => readBack(actions, { ...bundled, ...change });

  it("menyebut yang ia kerjakan, tanyakan, dan tidak pernah lakukan", () => {
    expect(said()).toEqual({
      auto: ["membalas pelanggan", "mencatat pesanan", "memberi diskon sampai 10%", "menagih sampai Rp2.000.000", "memesan kurir", "membatalkan pesanan yang belum dibayar", "membuat kuitansi"],
      ask: ["diskon 10–30%", "tagihan di atas Rp2.000.000", "ongkir yang naik lebih dari Rp5.000", "refund", "pesan massal"],
      deny: ["memberi diskon di atas 30%", "percaya foto bukti transfer"],
    });
  });

  it("di tingkat Pantau tidak ada yang ia kerjakan sendiri", () => {
    expect(said({ autonomy_level: "pantau" }).auto).toEqual([]);
    expect(said({ autonomy_level: "pantau" }).ask).toHaveLength(ACTIONS.length);
  });

  it("mengikuti mistar dan sakelarnya", () => {
    expect(said({ discount: { auto_max_pct: 0, hard_max_pct: 25 } })).toMatchObject({ ask: expect.arrayContaining(["diskon sampai 25%"]), deny: expect.arrayContaining(["memberi diskon di atas 25%"]) });
    expect(said({ discount: { auto_max_pct: 20, hard_max_pct: 20 } }).ask).not.toEqual(expect.arrayContaining([expect.stringContaining("diskon")]));
    expect(said({ shipping: { ...bundled.shipping, cost_tolerance_idr: 0 } }).ask).toContain("ongkir yang naik");
    expect(said({ refund: { auto_max_idr: 50_000 } })).toMatchObject({ auto: expect.arrayContaining(["mengembalikan uang sampai Rp50.000"]), ask: expect.arrayContaining(["refund di atas Rp50.000"]) });
  });

  // Setiap aksi disebut di bawah kendali yang benar, juga di tingkat yang menahannya.
  it.each(LEVELS.flatMap((level) => (["auto", "ask", "deny"] as const).map((choice) => [level, choice] as const)))("tingkat %s, semua %s: tiap aksi disebut sekali di kendalinya", (level, choice) => {
    for (const row of actions) {
      if (row.name === "send_customer_message" || row.name === "send_bulk_messages" || row.name === "apply_discount" || row.name === "issue_refund") continue; // Pilihannya lebih sedikit, atau terbagi menurut nilainya.
      const settings = { ...bundled, autonomy_level: level, actions: { ...bundled.actions, [row.name]: choice } };
      const alone = readBack([row], settings);
      const control = controlOf(row, settings);
      expect(alone[control].filter((phrase) => phrase !== "percaya foto bukti transfer"), row.name).toHaveLength(1);
    }
  });
});

// Daftar di bilah simpannya ditulis di peramban, riwayatnya di server.
it("yang belum disimpan disebut dengan kata yang sama seperti nanti di riwayatnya", () => {
  const after: OwnerSettings = {
    autonomy_level: "dampingi",
    actions: { ...bundled.actions, apply_discount: "deny", create_document: "ask" },
    discount: { auto_max_pct: 5, hard_max_pct: 25 },
    order: { auto_max_idr: 100_000 },
    refund: { auto_max_idr: 10_000 },
    shipping: { ...bundled.shipping, cost_tolerance_idr: 1_000 },
    approval: { ttl_minutes: 10 },
    breaker: { agent_messages_per_conversation_per_hour: 1, discount_total_per_day_idr: 50_000, refunds_per_day: 1, bulk_recipients_per_day: 1, runs_per_day: 10 },
  };
  expect(changesOf(actions, bundled, after)).toEqual(changesBetween(bundled, after));
  expect(changesOf(actions, bundled, after)).toHaveLength(14); // Semua yang bisa diubah, kecuali tujuh aksi lainnya.
  expect(changesOf(actions, bundled, bundled)).toEqual([]);
});

describe("halamannya", () => {
  const view: MandateView = {
    version: 2,
    settings: bundled,
    usage: { agent_messages_per_conversation_per_hour: 3, discount_total_per_day_idr: 23_700, refunds_per_day: 0, bulk_recipients_per_day: 2, runs_per_day: 12 },
    blown: null,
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

  const drawersIn = (html: string) => [...html.matchAll(/<details( open="")?.*?<summary.*?<h2[^>]*>(.*?)<\/h2>/g)].map(([, isOpen, title]) => (isOpen ? `${title} (terbuka)` : title));

  it("yang langsung terlihat hanya tingkatnya dan soal uang, sisanya di laci yang tertutup", () => {
    const html = htmlOf();
    expect(drawersIn(html)).toEqual(["Pekerjaan lainnya", "Waktu untuk memutuskan", "Sekring", "Selalu dilarang", "Riwayat perubahan"]);
    const open = textOf(html.slice(0, html.indexOf("<details")));
    for (const text of ["Seberapa bebas Restu bekerja", "Beri diskon", "Buat tagihan", "Pesan kurir", "Refund"]) expect(open).toContain(text);
  });

  it("sekring yang putus membuka lacinya sendiri", () => {
    const html = markupOf(MandateForm, { initial: { ...view, blown: { fuse: "refunds_per_day", reason: "Refund otomatis hari ini sudah 5 kali." } } });
    expect(drawersIn(html)).toContain("Sekring (terbuka)");
    expect(textOf(html)).toContain("Sekring Sedang putus");
  });

  it("riwayatnya menandai versi yang sedang berlaku", () => {
    expect(textOf(htmlOf())).toMatch(/Versi 2, sedang berlaku 25 Des 2026, 01\.20 WIB .*Versi 1 25 Des/);
  });

  it("selama dijeda, Restu tidak mengaku sedang bekerja", () => {
    const shown = textOf(markupOf(MandateForm, { initial: view, isPaused: true }));
    expect(shown).toContain("Restu sedang berhenti. Aturan ini berlaku lagi begitu kamu menyalakannya.");
    expect(shown).not.toMatch(/Restu bekerja sendiri di dalam batasmu|aksi bisa otomatis/);
  });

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
    expect(shown).toContain("Lunas hanya ditentukan penyedia pembayaran, atau kamu lewat Kartu Restu.");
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
    expect(textOf(html)).toContain("Di Mode Dampingi, aksi ini selalu minta restu.");
  });

  it("yang kuncinya tidak terlihat sebabnya dijelaskan, walau kendalinya sudah Dilarang", () => {
    const shown = textOf(htmlOf({ autonomy_level: "pantau", actions: { ...bundled.actions, cancel_order: "deny" } }));
    expect(shown).toMatch(/Restu tidak membatalkan pesanan\. .*Di Mode Pantau, Otomatis tidak bisa dipilih\./);
    expect(textOf(htmlOf({ actions: { ...bundled.actions, cancel_order: "deny" } }))).not.toContain("tidak bisa dipilih");
  });

  // Mistarnya hanya mengukur kenaikan ongkir, sedangkan sakelarnya mengatur pemesanan kurirnya sendiri.
  it("kurir yang tidak otomatis menyebut pemesanannya, bukan kenaikan ongkirnya", () => {
    const courier = (choice: "ask" | "deny") => textOf(htmlOf({ actions: { ...bundled.actions, book_courier: choice } }));
    expect(courier("ask")).toContain("Setiap pemesanan kurir menunggu restumu.");
    expect(courier("deny")).toContain("Restu tidak memesan kurir. Paketnya kamu kirim sendiri.");
    for (const choice of ["ask", "deny"] as const) expect(courier(choice)).not.toMatch(/kenaikan ongkir (minta restu|ditolak)/);
    expect(textOf(htmlOf())).toContain("Kenaikan ongkir sampai Rp5.000 otomatis.");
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
    expect(textOf(html)).not.toContain("Di Mode Mandat, aksi ini selalu minta restu.");
  });

  // Sakelar refundnya Otomatis sejak awal, tetapi batas otomatisnya Rp0.
  it("aksi yang batas otomatisnya nol tidak dihitung bisa otomatis", () => {
    expect(textOf(htmlOf())).toContain("7 dari 9 aksi bisa otomatis");
    expect(textOf(htmlOf({ refund: { auto_max_idr: 10_000 } }))).toContain("8 dari 9 aksi bisa otomatis");
    const controlAt = (change: Partial<OwnerSettings>, name: Action) => holderOf(rowOf(name), { ...bundled, ...change });
    expect(controlAt({}, "issue_refund")).toBe("ask");
    expect(controlAt({ discount: { auto_max_pct: 0, hard_max_pct: 0 } }, "apply_discount")).toBe("deny");
    expect(controlAt({ shipping: { ...bundled.shipping, cost_tolerance_idr: 0 } }, "book_courier"), "ongkir yang tetap selalu otomatis").toBe("auto");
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

  it("Restu mengulangi aturannya dengan menyebut nama pemiliknya, dan kalimat tingkatnya ikut berganti", () => {
    const shown = textOf(markupOf(MandateForm, { initial: view, ownerName: "Rina" }));
    expect(shown).toContain("Kuulangi ya, Rina.");
    expect(shown).toMatch(/Kukerjakan sendiri: membalas pelanggan , mencatat pesanan .* dan membuat kuitansi \./);
    expect(shown).toMatch(/Tidak pernah: memberi diskon di atas 30% atau percaya foto bukti transfer \./);
    expect(textOf(htmlOf({ autonomy_level: "dampingi" }))).toContain("Restu hanya boleh membalas pelanggan. 1 dari 9 aksi bisa otomatis.");
    expect(textOf(htmlOf({ autonomy_level: "pantau" }))).toMatch(/Tidak ada aksi yang otomatis\. .*Kukerjakan sendiri: tidak ada\./);
    // Balasannya pun menunggu restu, jadi kalimat tingkatnya tidak boleh mengaku Restu membalas.
    const mute = { autonomy_level: "dampingi", actions: { ...bundled.actions, send_customer_message: "ask" } } as const;
    expect(textOf(htmlOf(mute))).toContain("Restu hanya membaca dan menyiapkan. Tidak ada aksi yang otomatis.");
  });

  it("batas otomatis yang masih nol menjelaskan cara menaikkannya", () => {
    const hint = "Geser penandanya ke kanan kalau Restu boleh memutuskan sendiri.";
    expect(textOf(htmlOf())).toContain(`Semua refund minta restu. ${hint}`);
    expect(textOf(htmlOf({ refund: { auto_max_idr: 10_000 } }))).not.toContain(hint);
    expect(textOf(htmlOf({ autonomy_level: "dampingi" }))).not.toContain(hint); // Penandanya tidak ada.
  });

  it("contoh sobekan waktunya tidak dibacakan seperti kartu yang sungguh menunggu", () => {
    expect(htmlOf()).toMatch(/<div aria-hidden="true"[^>]*>(?:(?!<\/div>).)*Menunggu restumu/);
  });

  it("sekring yang batasnya di bawah pemakaiannya disebut sudah terlewati", () => {
    const at = (runs_per_day: number) => textOf(htmlOf({ breaker: { ...bundled.breaker, runs_per_day } }));
    expect(at(10)).toContain("Hari ini: 12 kali. Sudah melewati batas ini.");
    expect(at(20)).not.toContain("Sudah melewati batas ini.");
  });

  // Aksi yang melewatinya tidak jadi dikerjakan, jadi pemakaiannya berhenti tepat di batasnya.
  it("sekring yang putus ditandai beserta sebabnya, walau pemakaiannya tidak melewati batas", () => {
    const reason = "Refund otomatis hari ini sudah 5 kali.";
    const blown = { ...view, usage: { ...view.usage, refunds_per_day: 5 }, blown: { fuse: "refunds_per_day" as const, reason } };
    const shown = textOf(markupOf(MandateForm, { initial: blown }));
    expect(shown).toMatch(/Refund otomatis dalam sehari 5 kali Sekring ini putus\. Hari ini: 5 kali/);
    expect(shown).toContain(`${reason} Restu berhenti sampai kamu menekan Nyalakan lagi.`);
    expect(textOf(htmlOf())).not.toMatch(/putus|Nyalakan lagi/);
  });

  it("tiap sekring punya batas yang bisa digeser dan pemakaiannya", () => {
    expect(slidersIn(htmlOf()).slice(-5)).toEqual(["30 pesan", "Rp500.000", "5 kali", "100 pesan", "500 kali"]);
    const shown = textOf(htmlOf());
    for (const text of ["Terbanyak satu jam ini: 3 pesan", "Hari ini: Rp23.700", "Hari ini: 0 kali", "Hari ini: 2 pesan", "Hari ini: 12 kali"]) expect(shown).toContain(text);
  });

  it("penggeser batas otomatis hanya ada selama batas itu berpengaruh", () => {
    const limitsIn = (html: string) => slidersIn(html).slice(0, -5);
    // Sesudah mistar diskon selalu ada contoh Dimas, yang tidak mengubah batas apa pun.
    expect(limitsIn(htmlOf())).toEqual(["10%", "30%", "20 persen, minta restumu", "Rp2.000.000", "Rp5.000", "Rp0", "30 menit"]);
    expect(limitsIn(htmlOf({ autonomy_level: "pantau" }))).toEqual(["30%", "20 persen, minta restumu", "30 menit"]);
    expect(limitsIn(htmlOf({ actions: { ...bundled.actions, apply_discount: "deny" } }))).toEqual(["20 persen, ditolak", "Rp2.000.000", "Rp5.000", "Rp0", "30 menit"]);
  });
});

it.each([
  [{}, "Diskon 20% dari Dimas: minta restumu"],
  [{ auto_max_pct: 20 }, "Diskon 20% dari Dimas: otomatis"],
  [{ hard_max_pct: 19 }, "Diskon 20% dari Dimas: ditolak"],
])("contoh Dimas mengikuti mistarnya: %j", (discount, answer) => {
  const zones = zonesOf(rowOf("apply_discount"), { ...bundled, discount: { ...bundled.discount, ...discount } });
  expect(textOf(markupOf(TryDiscount, { zones, max: 50 }))).toContain(answer);
});

describe("bilah simpan", () => {
  const nothing = { current: null };
  const barOf = (changes: string[], isJustSaved = false) =>
    textOf(markupOf(SaveBar, { changes, isJustSaved, nextVersion: 3, isSending: false, problem: null, statusLine: nothing, saveButton: nothing, onDiscard: () => {}, onSave: () => {} }));

  it("menyebut apa yang berubah, paling banyak dua, dan sisanya dihitung", () => {
    expect(barOf(["Mode: Mandat jadi Dampingi"])).toMatch(/Belum berlaku sebelum disimpan\. Mode: Mandat jadi Dampingi\. Batalkan Simpan sebagai versi 3/);
    expect(barOf(["Mode: Mandat jadi Dampingi", "Diskon otomatis: 10% jadi 5%", "Refund: Otomatis jadi Dilarang", "Buat dokumen: Otomatis jadi Dilarang"])).toMatch(/Diskon otomatis: 10% jadi 5%\. Dan 2 lagi\./);
  });

  it("sesudah disimpan menawarkan mencobanya, dan kosong selama tidak ada apa-apa", () => {
    expect(barOf([], true)).toContain("Tersimpan dan berlaku. Coba di Panggung Demo");
    expect(barOf([], true)).not.toContain("Batalkan");
    expect(barOf([]).trim()).toBe("");
  });
});
