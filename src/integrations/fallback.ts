import { env } from "../lib/env.ts";
import { logError } from "../lib/logger.ts";
import { ProviderError, type FailureKind } from "./errors.ts";

type Choice<Provider> = { chosen: Provider; simulation: Provider; when?: FailureKind[] };

// Mengerjakan permintaan di penyedia yang dipilih. Bila gagal dan ALLOW_SIM_FALLBACK menyala, simulasi yang mengerjakannya
// (PRD §5.11). Jawabannya menyebut siapa yang benar-benar mengerjakan, dan itulah yang disimpan dan diberi label di layar.
export async function withFallback<Provider extends { name: string }, Answer extends object>(
  { chosen, simulation, when = ["unavailable"] }: Choice<Provider>,
  run: (provider: Provider) => Promise<Answer>,
): Promise<Answer & { provider: Provider["name"] }> {
  try {
    return { ...(await run(chosen)), provider: chosen.name };
  } catch (error) {
    const mayFallBack = error instanceof ProviderError && when.includes(error.kind) && chosen.name !== simulation.name;
    if (!mayFallBack || !env().ALLOW_SIM_FALLBACK) throw error;
    logError("penyedia diganti simulasi", { provider: chosen.name }, error);
    return { ...(await run(simulation)), provider: simulation.name };
  }
}
