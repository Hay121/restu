import { formatRupiah } from "../../lib/money.ts";
import { ACTIONS, type OwnerSettings } from "../policy/mandate.ts";
import { findTool } from "../tools/registry.ts";

const LEVEL = { pantau: "Pantau", dampingi: "Dampingi", mandat: "Mandat" };
const CHOICE = { auto: "Otomatis", ask: "Perlu restu", deny: "Dilarang" };

// Tiap bagian yang bisa diubah pemilik, ditulis seperti yang ia baca di halamannya.
const describe = ({ autonomy_level, actions, discount, order, refund, shipping, approval, breaker }: OwnerSettings): Record<string, string> => ({
  Tingkat: LEVEL[autonomy_level],
  ...Object.fromEntries(ACTIONS.map((action) => [findTool(action)?.label ?? action, CHOICE[actions[action]]])),
  "Diskon otomatis": `${discount.auto_max_pct}%`,
  "Diskon tertinggi": `${discount.hard_max_pct}%`,
  "Tagihan otomatis": formatRupiah(order.auto_max_idr),
  "Selisih ongkir otomatis": formatRupiah(shipping.cost_tolerance_idr),
  "Refund otomatis": formatRupiah(refund.auto_max_idr),
  "Masa berlaku kartu": `${approval.ttl_minutes} menit`,
  "Sekring pesan per jam": `${breaker.agent_messages_per_conversation_per_hour} pesan`,
  "Sekring diskon per hari": formatRupiah(breaker.discount_total_per_day_idr),
  "Sekring refund per hari": `${breaker.refunds_per_day} kali`,
  "Sekring pesan massal per hari": `${breaker.bulk_recipients_per_day} pesan`,
  "Sekring kerja per hari": `${breaker.runs_per_day} kali`,
});

// Untuk riwayat dan audit, misalnya "Diskon otomatis: 10% jadi 5%". Kosong bila tidak ada yang berubah.
export function changesBetween(before: OwnerSettings, after: OwnerSettings): string[] {
  const old = describe(before);
  return Object.entries(describe(after)).flatMap(([name, value]) => (old[name] === value ? [] : [`${name}: ${old[name]} jadi ${value}`]));
}
