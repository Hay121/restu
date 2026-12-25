import { z } from "zod";
import { questionRule } from "../policy/rules.ts";
import { reason } from "./inputs.ts";
import { defineTool } from "./tool.ts";

const asked = z.object({
  reason,
  question: z.string().trim().min(5).max(160).describe("Satu pertanyaan yang bisa dijawab singkat."),
  options: z.array(z.string().trim().min(1).max(40)).min(2).max(4).optional().describe("Pilihan jawabannya, bila sudah jelas."),
});
type Input = z.infer<typeof asked> & { answer?: string };

export const askOwner = defineTool({
  name: "ask_owner",
  label: "Tanya pemilik",
  description:
    "Menanyakan satu hal yang hanya diketahui pemilik toko, misalnya permintaan khusus. Jawabannya kamu terima sebagai hasil tool ini. " +
    "Bukan untuk diskon, refund, atau tagihan: panggil tool-nya langsung, karena sistem sudah meminta restunya. " +
    "Harga yang disebut di jawabannya tidak bisa kamu janjikan ke pelanggan. Kalau kamu punya handover_to_human, pakai itu untuk harga khusus.",
  input: asked as z.ZodType<Input>,
  ownerInput: asked.extend({ answer: z.string().trim().min(1).max(500) }),
  risk: "write_internal",
  scopes: ["customer", "event", "mission"],
  source: "pesan",
  rule: questionRule,
  card: ({ input }) => ({
    title: input.question,
    button: "Kirim jawaban",
    risk: "sedang",
    undo: "Jawabanmu tidak mengubah harga atau pesanan apa pun.",
    impact: [],
    evidence: [],
    form: { field: "answer", options: input.options ?? [] },
  }),
  run: async (_tx, { input }) => ({ answer: input.answer }),
  describe: ({ question }) => question,
});
