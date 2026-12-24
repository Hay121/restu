import { z } from "zod";

const percent = z.number().int().min(0).max(100);
const rupiah = z.number().int().min(0);
const count = z.number().int().min(0);

// Batas Kuasa satu toko (PRD §5.5). Isinya jsonb, jadi bentuknya diperiksa setiap kali dibaca.
const mandateSchema = z.object({
  autonomy_level: z.enum(["pantau", "dampingi", "mandat"]),
  discount: z.object({ auto_max_pct: percent, hard_max_pct: percent }),
  order: z.object({ auto_max_idr: rupiah }),
  refund: z.object({ auto_max_idr: rupiah }),
  shipping: z.object({ auto_book_when_paid: z.boolean(), cost_tolerance_idr: rupiah }),
  stock: z.object({ auto_adjust_max_units: count }),
  messaging: z.object({ active_window_hours: count, proactive_requires_approval: z.boolean() }),
  approval: z.object({ ttl_minutes: count }),
  breaker: z.object({
    agent_messages_per_conversation_per_hour: count,
    discount_total_per_day_idr: rupiah,
    refunds_per_day: count,
    bulk_recipients_per_day: count,
    runs_per_day: count,
  }),
});

export type Mandate = z.output<typeof mandateSchema>;

export const parseMandate = (settings: Record<string, unknown>): Mandate => mandateSchema.parse(settings);
