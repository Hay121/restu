import type { MandateView, OwnerSettings } from "@/agent/mandate/view";
import { formatRupiah } from "@/lib/money";
import { CONTROL } from "@/ui/control";
import { LEVEL_NAME } from "./look";

// Yang belum disimpan, ditulis sama persis seperti nanti di riwayatnya. Daftar milik server (src/agent/mandate/changes.ts)
// membawa seluruh tool, jadi tidak bisa ikut ke peramban. Tesnya menjaga keduanya tetap sama.
export function changesOf(actions: MandateView["actions"], before: OwnerSettings, after: OwnerSettings): string[] {
  const old = describe(actions, before);
  return Object.entries(describe(actions, after)).flatMap(([name, value]) => (old[name] === value ? [] : [`${name}: ${old[name]} jadi ${value}`]));
}

const describe = (rows: MandateView["actions"], { autonomy_level, actions, discount, order, refund, shipping, approval, breaker }: OwnerSettings): Record<string, string> => ({
  Tingkat: LEVEL_NAME[autonomy_level],
  ...Object.fromEntries(rows.map(({ name, label }) => [label, CONTROL[actions[name]].label])),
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
