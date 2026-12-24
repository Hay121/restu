import { z } from "zod";
import { listLatestMessages, readRecipient, sendAgentMessage } from "../../domain/conversations/messages.ts";
import { reopenMessages } from "../../domain/conversations/queue.ts";
import { transferConversation } from "../../domain/conversations/transfer.ts";
import { reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

const HANDED_OVER = "Baik Kak, percakapan ini kuteruskan ke pemilik toko. Balasannya langsung di sini, ya.";

export type HandoverResult = { reason: string };

export const handoverToHuman = defineTool({
  name: "handover_to_human",
  label: "Serahkan ke pemilik",
  description:
    "Menyerahkan percakapan ini ke pemilik toko. Pakai bila pelanggan ingin berbicara dengan orang, keluhannya berat, permintaannya di luar urusan toko, " +
    "atau kamu ragu dua kali berturut-turut. Sistem yang mengabari pelanggan, dan sesudah ini kamu berhenti membalas di percakapan ini.",
  input: z.object({ reason }),
  risk: "external_comm",
  scopes: ["customer"],
  source: "pesan",
  card: () => ({
    title: "Serahkan percakapan ini ke kamu",
    button: "Ambil alih percakapan ini",
    risk: "sedang",
    undo: "Bisa kamu kembalikan ke Restu kapan saja.",
    impact: [
      { label: "Yang melayani", before: "Restu", after: "Kamu" },
      { label: "Kabar ke pelanggan", after: HANDED_OVER },
    ],
    evidence: [],
    form: null,
  }),
  async run(tx, { input, ctx: { tenantId, runId, conversationId } }): Promise<HandoverResult> {
    const [latest] = await listLatestMessages(tx, conversationId, 1);
    const { isBlocked } = await readRecipient(tx, conversationId);
    // Agen yang baru saja membalas sudah mengabarkannya dengan kata-katanya sendiri.
    if (latest?.sender !== "agent" && !isBlocked) {
      await sendAgentMessage(tx, { tenantId, conversationId, runId, text: HANDED_OVER, actor: "system" });
    }
    await transferConversation(tx, { tenantId, conversationId }, "handed_over", runId);
    await reopenMessages(tx, runId);
    return { reason: input.reason };
  },
  describe: () => "Menyerahkan percakapan ini ke pemilik",
});
