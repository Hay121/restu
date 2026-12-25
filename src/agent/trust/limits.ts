import type { ApprovalCard } from "../../db/schema.ts";
import { formatRupiah } from "../../lib/money.ts";
import type { LimitName, Overrun } from "../policy/decision.ts";
import type { Action, Mandate } from "../policy/mandate.ts";

export type { LimitName };
type Limits = Pick<Mandate, "discount" | "order" | "refund" | "shipping">;

// Batas angka yang bisa diusulkan naik (PRD §5.7). label: namanya di riwayat Batas Kuasa. noun: yang diukur batasnya.
// risk: sama dengan kartu tool-nya. step: lebar satu pola, kelipatan langkah penggesernya, supaya bisa digeser lagi oleh pemilik.
export const LIMITS = {
  discount: { tool: "apply_discount", label: "Diskon otomatis", noun: "diskon", risk: "sedang", step: 5, format: (value: number) => `${value}%` },
  order: { tool: "create_payment_link", label: "Tagihan otomatis", noun: "tagihan", risk: "sedang", step: 500_000, format: formatRupiah },
  refund: { tool: "issue_refund", label: "Refund otomatis", noun: "refund", risk: "tinggi", step: 50_000, format: formatRupiah },
  shipping: { tool: "book_courier", label: "Selisih ongkir otomatis", noun: "kenaikan ongkir", risk: "sedang", step: 5_000, format: formatRupiah },
} satisfies Record<LimitName, { tool: Action; label: string; noun: string; risk: ApprovalCard["risk"]; step: number; format: (value: number) => string }>;

export const currentLimit = (limit: LimitName, { discount, order, refund, shipping }: Limits): number =>
  ({ discount: discount.auto_max_pct, order: order.auto_max_idr, refund: refund.auto_max_idr, shipping: shipping.cost_tolerance_idr })[limit];

// Paling tinggi yang boleh diusulkan. Diskon dijaga invariannya (INV-02), sisanya ujung penggeser di halaman Batas Kuasa.
export const highestLimit = (limit: LimitName, { discount }: Pick<Limits, "discount">): number =>
  ({ discount: discount.hard_max_pct, order: 5_000_000, refund: 500_000, shipping: 50_000 })[limit];

export function raiseLimit<Settings extends Limits>(limit: LimitName, settings: Settings, value: number): Settings {
  switch (limit) {
    case "discount":
      return { ...settings, discount: { ...settings.discount, auto_max_pct: value } };
    case "order":
      return { ...settings, order: { auto_max_idr: value } };
    case "refund":
      return { ...settings, refund: { auto_max_idr: value } };
    case "shipping":
      return { ...settings, shipping: { ...settings.shipping, cost_tolerance_idr: value } };
  }
}

// Satu pola: nilai di atas from sampai to. Permintaan 12% dan 15% masuk pola yang sama, 10–15%.
export type Band = { limit: LimitName; from: number; to: number };

export function bandOf({ limit, value }: Overrun): Band {
  const { step } = LIMITS[limit];
  const to = Math.ceil(value / step) * step;
  return { limit, from: to - step, to };
}

export const patternKeyOf = ({ limit, from, to }: Band) => `${limit}:${from}-${to}`;

export function readPatternKey(key: string): Band {
  const [, limit = "", from, to] = /^(\w+):(\d+)-(\d+)$/.exec(key) ?? [];
  if (!Object.hasOwn(LIMITS, limit)) throw new Error(`Pola ${key} tidak dikenal.`);
  return { limit: limit as LimitName, from: Number(from), to: Number(to) };
}

export function describeBand({ limit, from, to }: Band): string {
  const { noun, format } = LIMITS[limit];
  return `${noun} ${limit === "discount" ? from : format(from)}–${format(to)}`;
}
