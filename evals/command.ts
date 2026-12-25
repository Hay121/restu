import type { Scenario } from "./scenario.ts";

// Isi --hanya: kelompok atau skenario. PowerShell mengganti komanya dengan spasi bila daftarnya tidak dikutip.
export function pickScenarios(all: Scenario[], only?: string): Scenario[] {
  const wanted = only?.split(/[\s,]+/);
  return all.filter(({ id }) => !wanted || wanted.some((part) => id === part || id.startsWith(`${part}-`)));
}

type Variables = Record<string, string | undefined>;

// Hanya model yang diuji yang boleh bekerja, supaya hasilnya tidak tercampur model cadangan. Gambarnya dibaca model yang sama,
// kecuali bila yang diuji susunan di .env.local sendiri. Cadangan jatah untuk juri tidak berlaku di sini.
export const modelSettings = ({ LLM_MODEL_AGENT: current }: Variables, wanted?: string): Record<string, string> => ({
  LLM_FALLBACK_CHAIN: "",
  LLM_JUDGE_RESERVE_PCT: "0",
  ...(wanted && wanted !== current && { LLM_MODEL_AGENT: wanted, LLM_MODEL_VISION: "" }),
});

export const hasDailyLimit = ({ LLM_DAILY_REQUEST_LIMITS: limits = "" }: Variables, model: string) =>
  limits.split(",").some((entry) => entry.trim().startsWith(`${model}=`));

// Tanpa pilihan dan jedanya, evaluasi yang diteruskan memainkan skenario yang tidak diminta dan langsung kena batas per menit.
export const resumeCommand = (path: string, { hanya, jeda }: { hanya?: string; jeda?: string }) =>
  [`pnpm eval --lanjut="${path}"`, ...(hanya ? [`--hanya="${hanya}"`] : []), ...(Number(jeda) > 0 ? [`--jeda=${jeda}`] : [])].join(" ");
