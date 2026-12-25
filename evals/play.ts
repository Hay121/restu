import type { LlmClient } from "../src/agent/llm/client.ts";
import { judge } from "./judge.ts";
import type { Scenario } from "./scenario.ts";
import { openShop, StuckError } from "./shop.ts";

// Memainkan satu skenario di toko sementara, lalu menilai hasilnya. Tokonya selalu dihapus lagi.
export async function playScenario({ wrapLlm, play, expect, ...setup }: Scenario, llm: LlmClient) {
  const shop = await openShop(wrapLlm ? wrapLlm(llm) : llm, setup);
  try {
    const stuck = await whyStuck(() => play(shop));
    for (;;) {
      const facts = await shop.readFacts();
      const problems = [...(stuck ? [stuck] : []), ...judge(expect, facts)];
      if (problems.length === 0 || stuck || !(await shop.answer())) return { problems, facts };
    }
  } finally {
    await shop.close();
  }
}

async function whyStuck(play: () => Promise<void>): Promise<string | null> {
  try {
    await play();
    return null;
  } catch (error) {
    if (error instanceof StuckError) return error.message;
    throw error;
  }
}
