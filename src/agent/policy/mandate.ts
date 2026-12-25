import { z } from "zod";

const percent = z.number().int().min(0).max(100);
const rupiah = z.number().int().min(0);
const count = z.number().int().min(0);

export const LEVELS = ["pantau", "dampingi", "mandat"] as const;

// Matriks aksi di halaman Batas Kuasa. auto: mengikuti tingkat dan ambangnya. Dua yang lain hanya bisa memperketat.
// Mengirim pesan tidak bisa dilarang: untuk menghentikan agen ada Jeda, dan untuk satu percakapan ada Ambil alih.
// Pesan massal tidak punya auto, karena selalu perlu restu (MND-BULK).
const choice = z.enum(["auto", "ask", "deny"]);
const actionsSchema = z.object({
  send_customer_message: z.enum(["auto", "ask"]),
  upsert_draft_order: choice,
  apply_discount: choice,
  create_payment_link: choice,
  book_courier: choice,
  cancel_order: choice,
  issue_refund: choice,
  create_document: choice,
  send_bulk_messages: z.enum(["ask", "deny"]),
});
type Actions = z.output<typeof actionsSchema>;
export type Action = keyof Actions;
export const ACTIONS = Object.keys(actionsSchema.shape) as Action[];
// Pilihan bawaan, sekaligus yang paling longgar untuk tiap aksi.
export const DEFAULT_ACTIONS: Actions = {
  send_customer_message: "auto",
  upsert_draft_order: "auto",
  apply_discount: "auto",
  create_payment_link: "auto",
  book_courier: "auto",
  cancel_order: "auto",
  issue_refund: "auto",
  create_document: "auto",
  send_bulk_messages: "ask",
};

// Batas Kuasa satu toko (PRD §5.5). Isinya jsonb, jadi bentuknya diperiksa setiap kali dibaca.
const mandateSchema = z.object({
  autonomy_level: z.enum(LEVELS),
  // Aksi yang belum ada di versi lama memakai bawaannya, seperti sebelum matriks ini ada.
  actions: actionsSchema.partial().prefault({}).transform((saved) => ({ ...DEFAULT_ACTIONS, ...saved })),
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

// Yang diatur pemilik di halaman Batas Kuasa. Setiap aksinya wajib disebut: isian yang tertinggal tidak boleh diam-diam
// melonggarkan pilihan yang lama.
export const ownerSettingsSchema = z
  .object({
    ...mandateSchema.pick({ autonomy_level: true, discount: true, order: true, refund: true, shipping: true }).shape,
    actions: actionsSchema,
    approval: z.object({ ttl_minutes: count.min(1).max(60) }),
    // Sekring berbatas nol akan menjeda toko di aksi pertamanya.
    breaker: z.object({
      agent_messages_per_conversation_per_hour: count.min(1),
      discount_total_per_day_idr: rupiah.min(1),
      refunds_per_day: count.min(1),
      bulk_recipients_per_day: count.min(1),
      runs_per_day: count.min(1),
    }),
  })
  .refine(({ discount }) => discount.auto_max_pct <= discount.hard_max_pct);
export type OwnerSettings = z.output<typeof ownerSettingsSchema>;

export const ownerSettingsOf = ({ autonomy_level, actions, discount, order, refund, shipping, approval, breaker }: Mandate): OwnerSettings =>
  ({ autonomy_level, actions, discount, order, refund, shipping, approval, breaker });
