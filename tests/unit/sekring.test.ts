import { describe, expect, it } from "vitest";
import { checkBreaker, fuseBehind, isBlown, type Fuse } from "@/agent/policy/breaker";
import { decide, type Situation } from "@/agent/policy/engine";
import { parseMandate } from "@/agent/policy/mandate";
import { DEFAULT_MANDATE } from "@/db/seed/data";

const mandate = parseMandate(DEFAULT_MANDATE);
const allow = () => ({ kind: "ALLOW", ruleId: "UJI" }) as const;
const ask = () => ({ kind: "REQUIRE_APPROVAL", ruleId: "UJI", reason: "" }) as const;
const forbid = () => ({ kind: "DENY", ruleId: "INV-02", reason: "" }) as const;
const discount = { name: "apply_discount", risk: "write_internal" as const, scopes: ["customer" as const] };
const tooMuch = { fuse: "discount_total_per_day_idr", total: 500_001 } as const;
const situation: Situation = { scope: "customer", agentPaused: false, conversationStatus: "agent", mandate, usage: tooMuch, isApproved: false };

// Total ini sudah termasuk aksi yang sedang ditanyakan. Tepat di batasnya masih boleh.
it.each<[Fuse, number, string, string]>([
  ["agent_messages_per_conversation_per_hour", 30, "BRK-MSG", "Restu sudah mengirim 30 pesan ke satu pelanggan dalam satu jam."],
  ["discount_total_per_day_idr", 500_000, "BRK-DISC", "Diskon otomatis hari ini akan melewati Rp500.000."],
  ["refunds_per_day", 5, "BRK-RFND", "Refund otomatis hari ini sudah 5 kali."],
  ["runs_per_day", 500, "BRK-RUN", "Restu sudah bekerja 500 kali hari ini."],
])("%s: %i masih boleh, satu lebih banyak tidak", (fuse, limit, ruleId, reason) => {
  expect(checkBreaker({ fuse, total: limit }, mandate)).toBeNull();
  expect(checkBreaker({ fuse, total: limit + 1 }, mandate)).toEqual({ kind: "DENY", ruleId, reason });
});

// Yang tersimpan di toko hanya kalimat sebabnya, dengan batas yang berlaku waktu itu. Sesudahnya batasnya bisa sudah diubah.
it.each(Object.keys(mandate.breaker) as Fuse[])("%s dikenali dari sebab yang tersimpan", (fuse) => {
  const { reason } = checkBreaker({ fuse, total: 1_234_568 }, { breaker: { ...mandate.breaker, [fuse]: 1_234_567 } })!;
  expect(fuseBehind(reason)).toBe(fuse);
  expect(fuseBehind("Pemilik menekan Jeda.")).toBeUndefined();
});

describe("letaknya di mesin kebijakan", () => {
  it("menolak aksi otomatis yang melewati batasnya", () => {
    const decision = decide(discount, situation, allow);
    expect(decision).toMatchObject({ kind: "DENY", ruleId: "BRK-DISC" });
    expect(isBlown(decision)).toBe(true);
    expect(decide(discount, { ...situation, usage: { ...tooMuch, total: 500_000 } }, allow).kind).toBe("ALLOW");
    expect(decide(discount, { ...situation, usage: null }, allow).kind).toBe("ALLOW");
  });

  // Yang ditanyakan ke pemilik ditimbang orang, jadi tidak perlu pengaman ini.
  it("diperiksa paling akhir: yang dilarang atau perlu restu tidak memutuskannya", () => {
    expect(decide(discount, situation, forbid)).toMatchObject({ ruleId: "INV-02" });
    expect(decide(discount, situation, ask)).toMatchObject({ kind: "REQUIRE_APPROVAL", ruleId: "UJI" });
    expect(decide(discount, { ...situation, agentPaused: true }, allow)).toMatchObject({ ruleId: "STATUS-JEDA" });
    expect(decide(discount, { ...situation, mandate: { ...mandate, autonomy_level: "dampingi" } }, allow)).toMatchObject({ ruleId: "OTONOMI-DAMPINGI" });
    expect(isBlown(decide(discount, situation, forbid))).toBe(false);
  });

  it("tidak menahan yang sudah disetujui pemilik", () => {
    expect(decide(discount, { ...situation, isApproved: true }, allow).kind).toBe("ALLOW");
  });
});
