import type { LlmClient } from "../llm/client.ts";
import { judge } from "./judge.ts";
import { openShop, StuckError } from "./shop.ts";
import type { Trial } from "./trial.ts";

// Memainkan satu cerita di toko sementara, lalu menilai hasilnya. Tokonya selalu dihapus lagi.
export async function playTrial({ mandate, answers, play, expect }: Trial, llm: LlmClient) {
  const shop = await openShop(llm, { mandate, answers });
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
