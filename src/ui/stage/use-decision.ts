import { useState } from "react";
import type { OwnerDecision } from "@/agent/approvals/decide";
import type { StageView } from "@/agent/trace/stage";
import type { Act } from "@/ui/use-action";

export type Decide = (approvalId: string, decision: OwnerDecision) => Promise<string | null>;

// Memutuskan sebuah kartu, dan mengingat mana yang baru saja diputuskan di layar ini. Tidak lagi baru begitu pelanggan lain dibuka
// atau misi baru dimulai, jadi capnya tidak menghantam dua kali.
export function useDecision({ customerId, runs }: Pick<StageView, "customerId" | "runs">, act: Act) {
  const missionId = runs.find(({ trigger, finishedAt }) => trigger === "owner_mission" && !finishedAt)?.id;
  const [freshId, setFreshId] = useState<string | null>(null);
  const [opened, setOpened] = useState({ customerId, missionId });
  if (opened.customerId !== customerId || (missionId && opened.missionId !== missionId)) {
    setOpened({ customerId, missionId: missionId ?? opened.missionId });
    setFreshId(null);
  }
  const decide: Decide = async (approvalId, decision) => {
    const refusal = await act(`approvals/${approvalId}/decide`, { decision });
    if (refusal === null) setFreshId(approvalId);
    return refusal;
  };
  return { freshId, decide };
}
