import type { Action, MandateView, OwnerSettings } from "@/agent/mandate/view";
import { formatRupiah } from "@/lib/money";
import type { Zone } from "@/ui/ruler";

export type Control = "auto" | "ask" | "deny";
export type ActionRow = MandateView["actions"][number];
export type RangedAction = "apply_discount" | "create_payment_link" | "book_courier" | "issue_refund";

export const formatPercent = (value: number) => `${value}%`;
const millions = new Intl.NumberFormat("id-ID");
// Untuk di atas mistar, misalnya "1,5 jt", dengan spasi yang tidak bisa patah. Angka lengkapnya ada di kalimatnya.
const formatShort = (idr: number) => (idr >= 1_000_000 ? `${millions.format(idr / 1_000_000)}\u00a0jt` : idr > 0 ? `${idr / 1_000}\u00a0rb` : "Rp0");
export const RANGES = {
  apply_discount: { noun: "diskon", max: 50, step: 1, format: formatPercent, short: formatPercent },
  create_payment_link: { noun: "tagihan", max: 5_000_000, step: 100_000, format: formatRupiah, short: formatShort },
  book_courier: { noun: "kenaikan ongkir", max: 50_000, step: 1_000, format: formatRupiah, short: formatShort },
  issue_refund: { noun: "refund", max: 500_000, step: 10_000, format: formatRupiah, short: formatShort },
} satisfies Record<RangedAction, object>;
export const isRanged = (name: Action): name is RangedAction => name in RANGES;

// Yang lebih ketat antara pilihan pemilik dan tingkat otonominya. Sama dengan standingRule di mesin kebijakan.
export function controlOf({ name, waitsAt }: ActionRow, { actions, autonomy_level }: OwnerSettings): Control {
  const choice = actions[name];
  return choice === "auto" && waitsAt.includes(autonomy_level) ? "ask" : choice;
}

export function zonesOf(row: ActionRow, settings: OwnerSettings): Zone[] {
  const { discount, order, refund, shipping } = settings;
  const control = controlOf(row, settings);
  const autoMax = {
    apply_discount: discount.auto_max_pct,
    create_payment_link: order.auto_max_idr,
    book_courier: shipping.cost_tolerance_idr,
    issue_refund: refund.auto_max_idr,
  }[row.name as RangedAction];
  const hardMax = row.name === "apply_discount" ? discount.hard_max_pct : null;

  const limits: { control: Control; upTo: number | null }[] = [
    { control: "auto", upTo: control === "auto" ? autoMax : 0 },
    { control: "ask", upTo: control === "deny" ? 0 : hardMax },
    { control: "deny", upTo: null },
  ];
  const zones: Zone[] = [];
  for (const { control: holder, upTo } of limits) {
    const from = zones.at(-1)?.upTo ?? 0;
    if (zones.at(-1)?.upTo === null) break; // Yang sebelumnya sudah tanpa batas atas.
    if (upTo === null || upTo > from) zones.push({ control: holder, from, upTo });
  }
  return zones;
}

// Yang sungguh memegang kendalinya. Refund yang batas otomatisnya Rp0 tetap minta restu, walau sakelarnya Otomatis. Kurir
// tidak begitu: mistarnya hanya mengukur kenaikan ongkirnya.
export function holderOf(row: ActionRow, settings: OwnerSettings): Control {
  const control = controlOf(row, settings);
  return control === "auto" && isRanged(row.name) && row.name !== "book_courier" ? (zonesOf(row, settings)[0]?.control ?? control) : control;
}

const PHRASE = { auto: "otomatis", ask: "minta restu", deny: "ditolak" };

// Misalnya "Diskon sampai 10% otomatis. 10–30% minta restu. Di atas 30% ditolak."
export function sentenceOf(name: RangedAction, zones: Zone[]): string {
  const { noun, format } = RANGES[name];
  return zones
    .map(({ control, from, upTo }, index) => {
      if (zones.length === 1) return `Semua ${noun} ${PHRASE[control]}.`;
      if (upTo === null) return `Di atas ${format(from)} ${PHRASE[control]}.`;
      const range = index === 0 ? `${noun[0]?.toUpperCase()}${noun.slice(1)} sampai ${format(upTo)}` : `${from}–${format(upTo)}`;
      return `${range} ${PHRASE[control]}.`;
    })
    .join(" ");
}
