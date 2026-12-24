import type { Decision } from "./decision.ts";
import type { Mandate } from "./mandate.ts";

export type RunScope = "customer" | "event" | "mission";
export type ToolRisk = "read" | "meta" | "write_internal" | "external_comm" | "money_in" | "money_out" | "sensitive_data";

export type Situation = {
  scope: RunScope;
  agentPaused: boolean;
  conversationStatus: "agent" | "human" | "closed";
  autonomyLevel: Mandate["autonomy_level"];
};

const AUTOMATIC: Record<Mandate["autonomy_level"], ToolRisk[] | "semua"> = {
  pantau: ["read", "meta"],
  dampingi: ["read", "meta", "external_comm"],
  mandat: "semua",
};

// Mesin kebijakan: kode biasa tanpa LLM. toolRule berisi invarian dan aturan mandat milik satu tool. Yang paling
// ketat selalu menang; kalau sama ketatnya, yang dibaca pemilik alasan dari toolRule, karena lebih jelas.
export function decide(tool: { risk: ToolRisk; scopes: RunScope[] }, situation: Situation, toolRule: () => Decision): Decision {
  if (!tool.scopes.includes(situation.scope)) {
    return { kind: "DENY", ruleId: "CAKUPAN", reason: "Tool ini tidak tersedia untuk jenis run ini." };
  }
  const decision = toolRule();
  if (decision.kind === "DENY") return decision;

  if (situation.agentPaused) {
    return { kind: "DENY", ruleId: "STATUS-JEDA", reason: "Agen sedang dijeda pemilik." };
  }
  if (situation.conversationStatus !== "agent") {
    return { kind: "DENY", ruleId: "STATUS-AMBIL-ALIH", reason: "Percakapan ini sedang ditangani pemilik." };
  }
  if (decision.kind === "REQUIRE_APPROVAL") return decision;

  const automatic = AUTOMATIC[situation.autonomyLevel];
  if (automatic === "semua" || automatic.includes(tool.risk)) return decision;
  return {
    kind: "REQUIRE_APPROVAL",
    ruleId: `OTONOMI-${situation.autonomyLevel.toUpperCase()}`,
    reason: `Pada tingkat ${situation.autonomyLevel}, aksi ini selalu perlu restu.`,
  };
}
