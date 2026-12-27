import { formatRupiah } from "../../lib/money.ts";
import type { Decision, Denial } from "./decision.ts";
import type { Mandate } from "./mandate.ts";

export type Fuse = keyof Mandate["breaker"];
export type Usage = { fuse: Fuse; total: number }; // total: pemakaiannya bila aksi yang ditanyakan jadi dikerjakan.

const FUSES: Record<Fuse, { ruleId: string; reasonFor: (limit: number) => string }> = {
  agent_messages_per_conversation_per_hour: {
    ruleId: "BRK-MSG",
    reasonFor: (limit) => `Restu sudah mengirim ${limit} pesan ke satu pelanggan dalam satu jam.`,
  },
  discount_total_per_day_idr: { ruleId: "BRK-DISC", reasonFor: (limit) => `Diskon otomatis hari ini akan melewati ${formatRupiah(limit)}.` },
  refunds_per_day: { ruleId: "BRK-RFND", reasonFor: (limit) => `Refund otomatis hari ini sudah ${limit} kali.` },
  bulk_recipients_per_day: { ruleId: "BRK-BULK", reasonFor: (limit) => `Pesan massal hari ini akan melewati ${limit} pesan.` },
  runs_per_day: { ruleId: "BRK-RUN", reasonFor: (limit) => `Restu sudah bekerja ${limit} kali hari ini.` },
};

// Sekring (PRD §5.5): pemutus bila Restu bekerja jauh di luar kebiasaan, walau tiap aksinya sendiri diizinkan.
export function checkBreaker({ fuse, total }: Usage, { breaker }: Pick<Mandate, "breaker">): Denial | null {
  const limit = breaker[fuse];
  if (total <= limit) return null;
  const { ruleId, reasonFor } = FUSES[fuse];
  return { kind: "DENY", ruleId, reason: reasonFor(limit) };
}

export const isBlown = ({ ruleId }: Decision) => ruleId.startsWith("BRK-");

// Sekring yang putus, dikenali dari kalimat sebab yang tersimpan di toko. Batas di dalamnya bisa sudah diubah pemilik, jadi
// angkanya tidak ikut dibandingkan.
export const fuseBehind = (reason: string) => (Object.keys(FUSES) as Fuse[]).find((fuse) => wordsOf(FUSES[fuse].reasonFor(0)) === wordsOf(reason));
const wordsOf = (text: string) => text.replaceAll(/[\d.]/g, "");
