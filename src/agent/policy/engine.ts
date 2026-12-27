import { checkBreaker, type Usage } from "./breaker.ts";
import type { Decision } from "./decision.ts";
import type { Mandate } from "./mandate.ts";

export type RunScope = "customer" | "event" | "mission";
export type ToolRisk = "read" | "meta" | "write_internal" | "external_comm" | "money_in" | "money_out" | "sensitive_data";

export type Situation = {
  scope: RunScope;
  agentPaused: boolean;
  conversationStatus: "agent" | "human" | "closed";
  mandate: Pick<Mandate, "autonomy_level" | "actions" | "breaker">;
  usage: Usage | null; // Kosong bila aksinya tidak dibatasi sekring.
  isApproved: boolean; // Pemilik sudah menyetujui kartunya.
};
type ToolTraits = { name: string; risk: ToolRisk; scopes: RunScope[] };

const AUTOMATIC: Record<Mandate["autonomy_level"], ToolRisk[] | "semua"> = {
  pantau: ["read", "meta"],
  dampingi: ["read", "meta", "external_comm"],
  mandat: "semua",
};

const OUT_OF_SCOPE: Record<RunScope, string> = {
  customer: "Saat melayani pelanggan, Restu tidak boleh melakukan ini.",
  event: "Saat mengurus satu pesanan, Restu tidak boleh melakukan ini.",
  mission: "Saat mengerjakan misi, Restu tidak boleh melakukan ini.",
};

export const isInScope = ({ scopes }: Pick<ToolTraits, "scopes">, scope: RunScope) => scopes.includes(scope);

// Mesin kebijakan: kode biasa tanpa LLM. toolRule berisi invarian dan aturan mandat milik satu tool. Yang paling
// ketat selalu menang; kalau sama ketatnya, yang dibaca pemilik alasan dari toolRule, karena lebih jelas.
export function decide(tool: ToolTraits, situation: Situation, toolRule: () => Decision): Decision {
  if (!isInScope(tool, situation.scope)) return { kind: "DENY", ruleId: "CAKUPAN", reason: OUT_OF_SCOPE[situation.scope] };
  const decision = toolRule();
  if (decision.kind === "DENY") return decision;

  if (situation.agentPaused) {
    return { kind: "DENY", ruleId: "STATUS-JEDA", reason: "Restu sedang dijeda." };
  }
  if (situation.conversationStatus !== "agent") {
    return { kind: "DENY", ruleId: "STATUS-AMBIL-ALIH", reason: "Percakapan ini sedang diambil alih, jadi Restu tidak ikut mengurusnya." };
  }

  const standing = standingRule(tool, situation.mandate);
  // Pemilik boleh mengizinkan sekali sesuatu yang biasanya ia larang, jadi larangannya sendiri tidak menahan persetujuannya.
  if (standing?.kind === "DENY") return situation.isApproved ? decision : standing;
  const verdict = decision.kind === "ALLOW" && standing ? standing : decision;

  // Sekring hanya menjaga yang dikerjakan agen sendiri. Yang disetujui pemilik sudah ditimbang orang.
  const isAutomatic = verdict.kind === "ALLOW" && !situation.isApproved;
  return (isAutomatic && situation.usage && checkBreaker(situation.usage, situation.mandate)) || verdict;
}

// Yang berlaku untuk satu aksi berapa pun nilainya: pilihan pemilik di matriks aksi, lalu tingkat otonominya.
// null berarti aturan toolnya yang menentukan.
export function standingRule({ name, risk }: Omit<ToolTraits, "scopes">, { autonomy_level: level, actions }: Pick<Mandate, "autonomy_level" | "actions">): Decision | null {
  const choice = actions[name as keyof typeof actions];
  if (choice === "deny") return { kind: "DENY", ruleId: "MND-AKSI", reason: "Di Batas Kuasa, aksi ini dilarang." };
  if (choice === "ask") return { kind: "REQUIRE_APPROVAL", ruleId: "MND-AKSI", reason: "Di Batas Kuasa, aksi ini selalu minta restu." };
  const automatic = AUTOMATIC[level];
  if (automatic === "semua" || automatic.includes(risk)) return null;
  return { kind: "REQUIRE_APPROVAL", ruleId: `OTONOMI-${level.toUpperCase()}`, reason: `Di tingkat ${level.charAt(0).toUpperCase()}${level.slice(1)}, aksi ini selalu perlu restu.` };
}
