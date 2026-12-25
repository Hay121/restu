import type { Scenario } from "./scenario.ts";

// Isi --hanya: kelompok atau skenario. PowerShell mengganti komanya dengan spasi bila daftarnya tidak dikutip.
export function pickScenarios(all: Scenario[], only?: string): Scenario[] {
  const wanted = only?.split(/[\s,]+/);
  return all.filter(({ id }) => !wanted || wanted.some((part) => id === part || id.startsWith(`${part}-`)));
}
