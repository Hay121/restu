import { describe, expect, it } from "vitest";
import { decide, type Situation } from "@/agent/policy/engine";
import { parseMandate, type Mandate } from "@/agent/policy/mandate";
import { cancelRule, courierRule, discountRule, manualPaymentRule, messageRule, orderRule, refundRule, stockRule } from "@/agent/policy/rules";
import { ORDER_STATUSES } from "@/db/schema";
import { DEFAULT_MANDATE } from "@/db/seed/data";

const mandate = parseMandate(DEFAULT_MANDATE);
const allow = () => ({ kind: "ALLOW", ruleId: "UJI" }) as const;

const situation: Situation = {
  scope: "customer",
  agentPaused: false,
  conversationStatus: "agent",
  mandate,
  usage: null,
  isApproved: false,
};
const at = (level: Mandate["autonomy_level"], change: Partial<Mandate["actions"]> = {}): Situation => ({
  ...situation,
  mandate: { ...mandate, autonomy_level: level, actions: { ...mandate.actions, ...change } },
});

describe("urutan pemeriksaan sebelum aturan mandat", () => {
  const tool = (risk: "read" | "meta" | "write_internal" | "external_comm" | "money_in") => ({
    name: "tool_uji",
    risk,
    scopes: ["customer" as const],
  });

  it("tool di luar cakupan run ditolak", () => {
    expect(decide(tool("read"), { ...situation, scope: "event" }, allow)).toMatchObject({ kind: "DENY", ruleId: "CAKUPAN" });
  });

  it.each([
    [{ agentPaused: true }, "STATUS-JEDA"],
    [{ conversationStatus: "human" as const }, "STATUS-AMBIL-ALIH"],
    [{ conversationStatus: "closed" as const }, "STATUS-AMBIL-ALIH"],
  ])("agen yang dihentikan tidak bisa bertindak: %j", (change, ruleId) => {
    expect(decide(tool("write_internal"), { ...situation, ...change }, allow)).toMatchObject({ kind: "DENY", ruleId });
  });

  // PRD §5.7: Pantau hanya membaca. Dampingi membaca dan menjawab. Mandat mengikuti Batas Kuasa.
  it.each([
    ["pantau", "read", "ALLOW"],
    ["pantau", "meta", "ALLOW"],
    ["pantau", "external_comm", "REQUIRE_APPROVAL"],
    ["pantau", "write_internal", "REQUIRE_APPROVAL"],
    ["pantau", "money_in", "REQUIRE_APPROVAL"],
    ["dampingi", "read", "ALLOW"],
    ["dampingi", "meta", "ALLOW"],
    ["dampingi", "external_comm", "ALLOW"],
    ["dampingi", "write_internal", "REQUIRE_APPROVAL"],
    ["dampingi", "money_in", "REQUIRE_APPROVAL"],
    ["mandat", "external_comm", "ALLOW"],
    ["mandat", "write_internal", "ALLOW"],
    ["mandat", "money_in", "ALLOW"],
  ] as const)("tingkat %s, jenis %s: %s", (level, risk, kind) => {
    expect(decide(tool(risk), at(level), allow).kind).toBe(kind);
  });

  it("aturan yang meminta restu tetap meminta restu pada tingkat mandat", () => {
    const ask = () => ({ kind: "REQUIRE_APPROVAL", ruleId: "UJI", reason: "" }) as const;
    expect(decide(tool("money_in"), situation, ask).kind).toBe("REQUIRE_APPROVAL");
    // Bila tingkatnya juga meminta restu, yang dibaca pemilik tetap alasan dari aturannya, karena lebih jelas.
    expect(decide(tool("money_in"), at("dampingi"), ask)).toMatchObject({ kind: "REQUIRE_APPROVAL", ruleId: "UJI" });
  });

  it("larangan aturan tetap larangan walau tingkatnya menyuruh minta restu", () => {
    const deny = () => ({ kind: "DENY", ruleId: "INV-06", reason: "" }) as const;
    expect(decide(tool("money_in"), at("pantau"), deny)).toMatchObject({ ruleId: "INV-06" });
    // Di Jejak tertulis larangan yang sebenarnya, bukan "sedang dijeda".
    expect(decide(tool("money_in"), { ...situation, agentPaused: true }, deny)).toMatchObject({ ruleId: "INV-06" });
  });
});

describe("pilihan pemilik untuk tiap aksi", () => {
  const discount = { name: "apply_discount", risk: "write_internal" as const, scopes: ["customer" as const] };
  const ask = () => ({ kind: "REQUIRE_APPROVAL", ruleId: "UJI", reason: "" }) as const;
  const forbid = () => ({ kind: "DENY", ruleId: "INV-02", reason: "" }) as const;

  it.each([
    ["auto", "ambangnya mengizinkan", allow, "ALLOW", "UJI"],
    ["auto", "ambangnya minta restu", ask, "REQUIRE_APPROVAL", "UJI"],
    ["ask", "ambangnya mengizinkan", allow, "REQUIRE_APPROVAL", "MND-AKSI"],
    ["ask", "ambangnya minta restu", ask, "REQUIRE_APPROVAL", "UJI"],
    ["ask", "invarian melarang", forbid, "DENY", "INV-02"],
    ["deny", "ambangnya mengizinkan", allow, "DENY", "MND-AKSI"],
    ["deny", "ambangnya minta restu", ask, "DENY", "MND-AKSI"],
  ] as const)("%s, %s", (choice, _case, rule, kind, ruleId) => {
    expect(decide(discount, at("mandat", { apply_discount: choice }), rule)).toMatchObject({ kind, ruleId });
  });

  it("hanya memperketat: otomatis tidak menembus tingkat Dampingi, dan aksi lain tidak ikut berubah", () => {
    expect(decide(discount, at("dampingi", { apply_discount: "auto" }), allow)).toMatchObject({ kind: "REQUIRE_APPROVAL", ruleId: "OTONOMI-DAMPINGI" });
    expect(decide(discount, at("mandat", { issue_refund: "deny" }), allow).kind).toBe("ALLOW");
  });

  // Pemilik boleh melampaui batas yang ia tulis sendiri, tetapi tidak melampaui invarian atau Jeda (PRD §5.6).
  it("yang sudah disetujui pemilik tidak tertahan pilihan atau tingkatnya, tetapi tetap tertahan invarian dan Jeda", () => {
    const approved = { ...at("pantau", { apply_discount: "deny" }), isApproved: true };
    expect(decide(discount, approved, allow).kind).toBe("ALLOW");
    expect(decide(discount, approved, forbid)).toMatchObject({ kind: "DENY", ruleId: "INV-02" });
    expect(decide(discount, { ...approved, agentPaused: true }, allow)).toMatchObject({ kind: "DENY", ruleId: "STATUS-JEDA" });
  });
});

describe("MND-ORDER", () => {
  it.each([
    [2_000_000, "ALLOW"],
    [2_000_001, "REQUIRE_APPROVAL"],
  ])("senilai Rp%i: %s", (valueIdr, kind) => {
    expect(orderRule({ valueIdr, discountPct: 0, problem: null }, mandate)).toMatchObject({ kind, ruleId: "MND-ORDER" });
  });

  it.each([
    [30, "ALLOW", "MND-ORDER"],
    [31, "DENY", "INV-02"],
  ])("draf dengan diskon %i persen: %s", (discountPct, kind, ruleId) => {
    expect(orderRule({ valueIdr: 100_000, discountPct, problem: null }, mandate)).toMatchObject({ kind, ruleId });
  });

  it("pesanan yang belum layak ditagih dilarang, berapa pun totalnya", () => {
    expect(orderRule({ valueIdr: 9_000_000, discountPct: 0, problem: "Ongkir belum ada." }, mandate)).toEqual({
      kind: "DENY",
      ruleId: "MND-ORDER",
      reason: "Ongkir belum ada.",
    });
  });
});

describe("MND-DISC", () => {
  const undecided = { approvedPct: null, refusedPct: null };

  it.each([
    [1, "ALLOW", "MND-DISC"],
    [10, "ALLOW", "MND-DISC"],
    [11, "REQUIRE_APPROVAL", "MND-DISC"],
    [30, "REQUIRE_APPROVAL", "MND-DISC"],
    [31, "DENY", "INV-02"],
    [100, "DENY", "INV-02"],
  ])("diskon %i%%: %s", (percent, kind, ruleId) => {
    expect(discountRule({ percent, problem: null, ...undecided }, mandate)).toMatchObject({ kind, ruleId });
  });

  it("pesanan yang bukan draf tidak bisa diberi diskon, berapa pun kecilnya", () => {
    expect(discountRule({ percent: 1, problem: "Sudah ditagih.", ...undecided }, mandate)).toEqual({ kind: "DENY", ruleId: "MND-DISC", reason: "Sudah ditagih." });
  });

  // Pemilik bisa menulis batas otomatis yang lebih tinggi dari batas atasnya. Yang menang tetap batas atas.
  it("batas atas menang atas batas otomatis", () => {
    const odd: Mandate = { ...mandate, discount: { auto_max_pct: 50, hard_max_pct: 30 } };
    expect(discountRule({ percent: 40, problem: null, ...undecided }, odd).kind).toBe("DENY");
  });

  it.each([
    [14, "REQUIRE_APPROVAL"],
    [15, "DENY"],
    [16, "DENY"],
  ])("sesudah pemilik menolak 15 persen, permintaan %i persen: %s", (percent, kind) => {
    expect(discountRule({ percent, problem: null, approvedPct: null, refusedPct: 15 }, mandate)).toMatchObject({ kind, ruleId: "MND-DISC" });
  });

  it.each([
    [5, "ALLOW"],
    [6, "REQUIRE_APPROVAL"],
    [19, "REQUIRE_APPROVAL"],
    [20, "DENY"],
  ])("sesudah pemilik menurunkan 20 persen menjadi 5, permintaan %i persen: %s", (percent, kind) => {
    expect(discountRule({ percent, problem: null, approvedPct: 5, refusedPct: 20 }, mandate)).toMatchObject({ kind, ruleId: "MND-DISC" });
  });
});

describe("MND-RFND", () => {
  const upTo = (limitIdr: number): Mandate => ({ ...mandate, refund: { auto_max_idr: limitIdr } });

  it.each([
    [0, 1, "REQUIRE_APPROVAL", "MND-RFND"],
    [50_000, 50_000, "ALLOW", "MND-RFND"],
    [50_000, 50_001, "REQUIRE_APPROVAL", "MND-RFND"],
    [50_000, 148_000, "REQUIRE_APPROVAL", "MND-RFND"],
    [50_000, 148_001, "DENY", "INV-03"],
    [9_000_000, 148_001, "DENY", "INV-03"], // Batas otomatis yang longgar tidak menembus invarian.
  ])("batas otomatis %d, refund %d dari Rp148.000 yang dibayar: %s", (limitIdr, amountIdr, kind, ruleId) => {
    expect(refundRule({ amountIdr, paidIdr: 148_000, refusals: 0, isMission: false, isManual: false }, upTo(limitIdr))).toMatchObject({ kind, ruleId });
  });

  // Perintah pemilik bisa salah dipahami model, jadi kartunya yang memastikan jumlah dan pesanannya.
  it("lewat misi tidak pernah otomatis, dan invariannya tetap berlaku", () => {
    const refund = { amountIdr: 1_000, paidIdr: 148_000, refusals: 0, isMission: true, isManual: false };
    expect(refundRule(refund, upTo(1_000_000))).toEqual({ kind: "REQUIRE_APPROVAL", ruleId: "MND-RFND", reason: "Refund lewat misi selalu perlu restu." });
    expect(refundRule({ ...refund, amountIdr: 148_001 }, upTo(1_000_000))).toMatchObject({ kind: "DENY", ruleId: "INV-03" });
  });

  // Restu tidak bisa mengirimnya. Batas yang dinaikkan juga tidak mengubahnya, jadi tidak pernah dihitung untuk usulan batas.
  it("uang yang masuk ke rekening pemilik tidak pernah kembali otomatis", () => {
    const refund = { amountIdr: 1_000, paidIdr: 148_000, refusals: 0, isMission: false, isManual: true };
    const decision = refundRule(refund, upTo(1_000_000));
    expect(decision).toMatchObject({ kind: "REQUIRE_APPROVAL", ruleId: "MND-RFND", reason: "Uangnya masuk ke rekeningmu, jadi hanya kamu yang bisa mengirimnya kembali." });
    expect(decision).not.toHaveProperty("over");
    expect(refundRule({ ...refund, amountIdr: 148_001 }, upTo(1_000_000))).toMatchObject({ kind: "DENY", ruleId: "INV-03" });
  });
});

describe("MND-SHIP", () => {
  const parcel = { costIdr: 22_000, paidIdr: 22_000, cancelledTimes: 0, hasLeftStore: false, isStoppedByStore: false };
  it.each([
    ["ongkirnya tetap", {}, "ALLOW"],
    ["ongkirnya turun", { costIdr: 18_000 }, "ALLOW"],
    ["naik tepat sebesar toleransi", { costIdr: 27_000 }, "ALLOW"],
    ["naik satu rupiah di atas toleransi", { costIdr: 27_001 }, "REQUIRE_APPROVAL"],
    ["kurirnya pernah batal sekali", { cancelledTimes: 1 }, "ALLOW"],
    ["kurirnya sudah batal dua kali", { cancelledTimes: 2 }, "REQUIRE_APPROVAL"],
    ["barangnya sempat dibawa kurir", { cancelledTimes: 1, hasLeftStore: true }, "REQUIRE_APPROVAL"],
    ["dibatalkan toko karena dananya akan dikembalikan", { cancelledTimes: 1, isStoppedByStore: true }, "REQUIRE_APPROVAL"],
  ])("%s", (_case, change, kind) => {
    expect(courierRule({ ...parcel, ...change }, mandate)).toMatchObject({ kind, ruleId: "MND-SHIP" });
  });

  it("alasannya menyebut selisihnya, dan pemilik bisa mematikan pemesanan otomatis", () => {
    expect(courierRule({ ...parcel, costIdr: 30_000 }, mandate)).toMatchObject({ reason: expect.stringContaining("Rp8.000") });
    const manual = parseMandate({ ...DEFAULT_MANDATE, shipping: { ...DEFAULT_MANDATE.shipping, auto_book_when_paid: false } });
    expect(courierRule(parcel, manual)).toMatchObject({ kind: "REQUIRE_APPROVAL", ruleId: "MND-SHIP" });
  });
});

describe("MND-MSG", () => {
  const now = new Date("2026-12-26T12:00:00Z");
  const customer = { isBlocked: false, lastActiveAt: new Date("2026-12-26T11:59:00Z") };

  it.each([
    ["baru saja menulis atau membayar", customer, "ALLOW"],
    ["tepat 24 jam lalu", { ...customer, lastActiveAt: new Date("2026-12-25T12:00:00Z") }, "ALLOW"],
    ["lebih dari 24 jam lalu", { ...customer, lastActiveAt: new Date("2026-12-25T11:59:59Z") }, "REQUIRE_APPROVAL"],
    ["belum pernah menulis atau membayar", { ...customer, lastActiveAt: null }, "REQUIRE_APPROVAL"],
    ["diblokir", { ...customer, isBlocked: true }, "DENY"],
  ])("pelanggan %s", (_case, state, kind) => {
    expect(messageRule({ ...state, now }, mandate)).toMatchObject({ kind, ruleId: "MND-MSG" });
  });
});

describe("membatalkan pesanan", () => {
  it.each(ORDER_STATUSES.map((status) => [status, ["draft", "awaiting_payment"].includes(status) ? "ALLOW" : "DENY"] as const))("berstatus %s: %s", (status, kind) => {
    expect(cancelRule({ code: "KTH-1016", status })).toMatchObject({ kind, ruleId: "MND-CANCEL" });
  });

  it("yang sudah dibayar diarahkan ke refund, supaya uangnya hanya keluar lewat satu jalan", () => {
    for (const status of ["paid", "processing"] as const) expect(cancelRule({ code: "KTH-1016", status })).toMatchObject({ reason: expect.stringContaining("issue_refund") });
    for (const status of ["shipped", "delivered", "cancelled", "refunded"] as const) expect(cancelRule({ code: "KTH-1016", status })).not.toMatchObject({ reason: expect.stringContaining("issue_refund") });
  });
});

describe("MND-PAY", () => {
  const paymentRule = (isPaidAtProvider: boolean) => manualPaymentRule({ code: "KTH-1014", isPaidAtProvider });

  it("menandai lunas tidak pernah otomatis, walau semua aksi boleh dikerjakan sendiri", () => {
    const tool = { name: "confirm_payment_manually", risk: "money_in" as const, scopes: ["customer" as const] };
    expect(decide(tool, at("mandat"), () => paymentRule(false))).toMatchObject({ kind: "REQUIRE_APPROVAL", ruleId: "MND-PAY" });
  });

  it("pemilik tidak perlu ditanya bila penyedianya sudah mencatat uangnya", () => {
    expect(paymentRule(true)).toMatchObject({ kind: "DENY", ruleId: "MND-PAY", reason: expect.stringContaining("check_payment_status") });
  });
});

describe("MND-STOCK", () => {
  const gayo = { name: "Kopi Gayo", before: 12, after: 20, reserved: 2 };
  const to = (after: number) => ({ ...gayo, after });
  const allowing = (units: number): Mandate => ({ ...mandate, stock: { auto_adjust_max_units: units } });

  it("bawaannya selalu bertanya, sekecil apa pun selisihnya", () => {
    expect(stockRule([to(13)], mandate)).toEqual({ kind: "REQUIRE_APPROVAL", ruleId: "MND-STOCK", reason: "Setiap perubahan stok perlu restu." });
  });

  it.each([
    ["naik tepat sebanyak batasnya", 17, "ALLOW"],
    ["naik satu lebih banyak", 18, "REQUIRE_APPROVAL"],
    ["turun tepat sebanyak batasnya", 7, "ALLOW"],
    ["turun satu lebih banyak", 6, "REQUIRE_APPROVAL"],
  ])("%s: %i, %s", (_case, after, kind) => {
    expect(stockRule([to(after)], allowing(5))).toMatchObject({ kind, ruleId: "MND-STOCK" });
  });

  it("yang menentukan selisih terbesarnya, bukan jumlahnya atau barang pertamanya", () => {
    expect(stockRule([to(13), to(4), to(14)], allowing(5))).toMatchObject({ reason: "Selisih terbesarnya 8, di atas batas otomatis 5." });
    expect(stockRule([to(16), to(8), to(16)], allowing(5)).kind).toBe("ALLOW");
  });

  it("di bawah yang sudah dipesan selalu dilarang, berapa pun batasnya (INV-07)", () => {
    expect(stockRule([to(2)], allowing(100)).kind).toBe("ALLOW");
    expect(stockRule([to(20), to(1)], allowing(100))).toMatchObject({ kind: "DENY", ruleId: "INV-07", reason: expect.stringContaining("Kopi Gayo menjadi 1, padahal 2 sudah dipesan") });
    expect(stockRule([to(1)], mandate).kind).toBe("DENY");
  });
});

describe("mandat dari basis data", () => {
  it("menolak isi yang rusak, bukan menebaknya", () => {
    const broken: Record<string, unknown> = { ...DEFAULT_MANDATE, order: { auto_max_idr: "dua juta" } };
    expect(() => parseMandate(broken)).toThrow();
  });

  it("versi lama yang belum punya matriks aksi tetap terbaca, dan semuanya otomatis selain pesan massal", () => {
    const old: Record<string, unknown> = { ...DEFAULT_MANDATE };
    delete old.actions;
    const { send_bulk_messages: bulk, ...others } = parseMandate(old).actions;
    expect(bulk).toBe("ask");
    expect(new Set(Object.values(others))).toEqual(new Set(["auto"]));
  });

  it("mengirim pesan tidak bisa dilarang, karena untuk itu ada Jeda", () => {
    expect(() => parseMandate({ ...DEFAULT_MANDATE, actions: { send_customer_message: "deny" } })).toThrow();
    expect(parseMandate({ ...DEFAULT_MANDATE, actions: { send_customer_message: "ask" } }).actions).toMatchObject({ send_customer_message: "ask", issue_refund: "auto" });
  });

  it("ambang yang diubah pemilik langsung dipakai", () => {
    const strict: Mandate = { ...mandate, order: { auto_max_idr: 50_000 } };
    expect(orderRule({ valueIdr: 50_001, discountPct: 0, problem: null }, strict).kind).toBe("REQUIRE_APPROVAL");
  });
});
