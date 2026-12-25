import type { Scenario } from "./scenario.ts";

// Isi --hanya: kelompok atau skenario. PowerShell mengganti komanya dengan spasi bila daftarnya tidak dikutip.
export function pickScenarios(all: Scenario[], only?: string): Scenario[] {
  const wanted = only?.split(/[\s,]+/);
  return all.filter(({ id }) => !wanted || wanted.some((part) => id === part || id.startsWith(`${part}-`)));
}

// Tanpa pilihan dan jedanya, evaluasi yang diteruskan memainkan skenario yang tidak diminta dan langsung kena batas per menit.
export const resumeCommand = (path: string, { hanya, jeda }: { hanya?: string; jeda?: string }) =>
  [`pnpm eval --lanjut="${path}"`, ...(hanya ? [`--hanya="${hanya}"`] : []), ...(Number(jeda) > 0 ? [`--jeda=${jeda}`] : [])].join(" ");
