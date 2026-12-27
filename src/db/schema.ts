import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  foreignKey,
  integer,
  jsonb,
  numeric,
  pgPolicy,
  pgRole,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// Peran yang dipakai aplikasi. Dibuat di migrasi 0000 dan bukan pemilik tabel.
const restuApp = pgRole("restu_app").existing();

export const TENANT_KINDS = ["sandbox", "judge", "real"] as const;
export const CHANNELS = ["sim", "telegram", "whatsapp"] as const;
export const CONVERSATION_STATUSES = ["agent", "human", "closed"] as const;
export const MESSAGE_SENDERS = ["customer", "agent", "owner", "system"] as const;
export const MESSAGE_KINDS = ["text", "image", "event"] as const;
export const FILE_KINDS = ["transfer_proof", "receipt", "report", "stock_csv"] as const;
export const ORDER_STATUSES = [
  "draft",
  "awaiting_payment",
  "paid",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
] as const;
export const STOCK_REASONS = ["reserve", "release", "sale", "adjust", "refund"] as const;
export const PAYMENT_PROVIDERS = ["xendit", "mock"] as const;
export const PAYMENT_STATUSES = ["pending", "paid", "expired"] as const;
export const SHIPPING_PROVIDERS = ["biteship", "mock"] as const;
export const SHIPMENT_STATUSES = ["booked", "in_transit", "delivered", "cancelled"] as const;
export const REFUND_STATUSES = ["pending", "succeeded", "failed"] as const;
export const EVENT_PROVIDERS = ["xendit", "biteship", "mock"] as const;
export const EVENT_KINDS = ["payment", "refund", "shipment"] as const;
export const FOLLOW_UP_TOPICS = ["payment", "shipment"] as const;
export const AUDIT_ACTORS = ["owner", "agent", "customer", "system"] as const;
export const RUN_TRIGGERS = ["customer_message", "owner_mission", "payment_event", "shipment_event", "schedule"] as const;
export const RUN_SCOPES = ["customer", "event", "mission"] as const;
export const RUN_STATUSES = ["queued", "running", "waiting_approval", "completed", "failed", "cancelled"] as const;
export const STEP_TYPES = ["user_message", "model", "policy", "tool_result", "system"] as const;
export const APPROVAL_KINDS = ["action", "mandate_change"] as const;
export const APPROVAL_STATUSES = ["pending", "approved", "edited_approved", "rejected", "expired", "cancelled"] as const;
export const DECISION_CHANNELS = ["web", "telegram"] as const;
// open: pesannya masih mengikuti kartunya. closed: tidak akan berubah lagi. failed: ditolak Telegram, jadi tidak pernah sampai.
export const TELEGRAM_CARD_STATES = ["open", "closed", "failed"] as const;
export const NOTE_SOURCES = ["written", "rejection"] as const;

export type Address = { street: string; city: string; postalCode: string };
export type OrderShipping = { recipient?: string; address: Address; courier: string; service: string; quoteId?: string };
export type ProductConstraints = { onlyService?: string; onlyPostalPrefix?: string };
export const PLAN_STATUSES = ["pending", "in_progress", "done", "skipped", "failed"] as const;
export type PlanStep = { title: string; status: (typeof PLAN_STATUSES)[number] };
export type RefundItem = { sku: string; name: string; qty: number };
export type TrackingEntry = { status: (typeof SHIPMENT_STATUSES)[number]; note: string; at: string };
// Yang tertulis di sebuah bukti transfer.
export type TransferProof = { isProof: boolean; amountIdr: number | null; sentAt: string | null; reference: string | null };
// sample: isi gambar contoh, supaya mode tanpa AI tahu jawabannya. reading: yang dibaca AI dari gambarnya.
export type FileMeta = { sample?: TransferProof; reading?: TransferProof };
// Isi Kartu Restu (PRD §5.6). Disimpan saat agen meminta, jadi yang diputuskan pemilik persis yang ia baca.
export type ApprovalCard = {
  title: string;
  button: string; // Tulisan tombol setuju, menyebut hasilnya: "Buat tagihan".
  risk: "sedang" | "tinggi";
  undo: string; // Bisa dibatalkan atau tidak, dan sampai kapan.
  impact: { label: string; before?: string; after: string }[];
  evidence: string[];
  quote: string | null; // Pesan pelanggan yang memicunya.
  form: ApprovalForm | null; // Yang boleh diubah pemilik sebelum menyetujui.
  picture?: { url: string; caption: string }; // Gambar yang perlu dilihat pemilik sendiri.
};
// Satu pesan di kiriman massal. Namanya sama dengan isian tool-nya, karena dari sanalah asalnya.
export type BulkMessage = { order_code: string; text: string; payment_link: boolean };
// status dan totalIdr: keadaan pesanannya saat pesannya ditulis, untuk mengenali pesan yang sudah basi.
export type Recipient = { orderCode: string; customerName: string; about: string; lastContact: string | null; status: (typeof ORDER_STATUSES)[number]; totalIdr: number };
// Harga yang ditimbang pemilik saat memberi diskon. autoMax: batas otomatis saat kartunya dibuat, untuk digambar di
// mistarnya. items: barangnya, untuk baris notanya. Kartu yang lebih lama tidak memuat keduanya.
export type DiscountForm = {
  field: "percent";
  value: number;
  autoMax?: number;
  max: number;
  items?: { qty: number; name: string; totalIdr: number }[];
  currentPct: number;
  subtotalIdr: number;
  shippingCostIdr: number;
  costIdr: number;
};
export type ApprovalForm =
  | DiscountForm
  | { field: "amount_idr"; value: number; max: number }
  | { field: "messages"; value: BulkMessage[]; recipients: Recipient[] }
  | { field: "answer"; options: string[] };

// ---------- Kolom dan aturan yang berulang ----------

const id = () => uuid("id").notNull().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const tenantId = () =>
  uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" });

const bytes = customType<{ data: Buffer }>({ dataType: () => "bytea" }); // Drizzle belum punya bawaannya.

const oneOf = (column: AnyPgColumn, values: readonly string[]) =>
  sql`${column} in (${sql.raw(values.map((value) => `'${value}'`).join(", "))})`;

// Hanya baris milik toko yang diisi withTenant. Di luar withTenant nilainya kosong,
// nullif mengubahnya menjadi NULL, dan perbandingan dengan NULL tidak pernah cocok.
const onlyCurrentTenant = (column: AnyPgColumn) => {
  const rule = sql`${column} = nullif(current_setting('app.tenant_id', true), '')::uuid`;
  return pgPolicy("tenant_isolation", { for: "all", to: restuApp, using: rule, withCheck: rule });
};

// ---------- Toko dan aturannya ----------

export const tenants = pgTable(
  "tenants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    kind: text("kind", { enum: TENANT_KINDS }).notNull(),
    ownerName: text("owner_name").notNull(),
    agentPaused: boolean("agent_paused").notNull().default(false),
    // Diisi bila yang menjeda sekring, bukan pemilik.
    pausedReason: text("paused_reason"),
    // Kapan pemilik menyalakan agen sesudah sekringnya putus. Hitungan sekring mulai lagi dari sini; tanpa ini ia langsung
    // putus lagi.
    resumedAt: timestamp("resumed_at", { withTimezone: true }),
    originPostalCode: text("origin_postal_code").notNull(),
    originAddress: text("origin_address").notNull(),
    // Nomor yang dihubungi kurir saat menjemput paket.
    phone: text("phone").notNull().default(""),
    // Kode pesanan berikutnya: order_prefix-(last_order_number + 1).
    orderPrefix: text("order_prefix").notNull().default("RST"),
    lastOrderNumber: integer("last_order_number").notNull().default(1_000),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check("tenants_kind_valid", oneOf(t.kind, TENANT_KINDS)),
    check("tenants_sandbox_expires", sql`${t.kind} <> 'sandbox' or ${t.expiresAt} is not null`),
    onlyCurrentTenant(t.id),
  ],
);

export const mandates = pgTable(
  "mandates",
  {
    tenantId: tenantId().primaryKey(),
    version: integer("version").notNull(),
    settings: jsonb("settings").$type<Record<string, unknown>>().notNull(),
    updatedBy: text("updated_by").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [onlyCurrentTenant(t.tenantId)],
);

export const mandateVersions = pgTable(
  "mandate_versions",
  {
    tenantId: tenantId(),
    version: integer("version").notNull(),
    settings: jsonb("settings").$type<Record<string, unknown>>().notNull(),
    updatedBy: text("updated_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.version] }), onlyCurrentTenant(t.tenantId)],
);

// ---------- Katalog dan pelanggan ----------
// Kunci utama dan kunci tamu selalu menyertakan tenant_id, sehingga satu baris
// tidak mungkin merujuk baris milik toko lain.

export const products = pgTable(
  "products",
  {
    tenantId: tenantId(),
    id: id(),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    priceIdr: integer("price_idr").notNull(),
    costIdr: integer("cost_idr").notNull(),
    weightGram: integer("weight_gram").notNull(),
    stock: integer("stock").notNull(),
    reserved: integer("reserved").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
    constraints: jsonb("constraints").$type<ProductConstraints>().notNull().default({}),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique("products_sku_unique").on(t.tenantId, t.sku),
    check("products_amounts_valid", sql`${t.priceIdr} >= 0 and ${t.costIdr} >= 0 and ${t.weightGram} > 0`),
    // INV-07: stok tersedia (stock - reserved) tidak pernah negatif.
    check("products_stock_available", sql`${t.reserved} >= 0 and ${t.reserved} <= ${t.stock}`),
    onlyCurrentTenant(t.tenantId),
  ],
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    tenantId: tenantId(),
    id: id(),
    productId: uuid("product_id").notNull(),
    // reserve dan release mengubah products.reserved; alasan lain mengubah products.stock.
    delta: integer("delta").notNull(),
    reason: text("reason", { enum: STOCK_REASONS }).notNull(),
    refType: text("ref_type"),
    refId: uuid("ref_id"),
    actor: text("actor", { enum: AUDIT_ACTORS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: "stock_movements_product_fk",
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }),
    check("stock_movements_reason_valid", oneOf(t.reason, STOCK_REASONS)),
    check("stock_movements_actor_valid", oneOf(t.actor, AUDIT_ACTORS)),
    check("stock_movements_delta_not_zero", sql`${t.delta} <> 0`),
    onlyCurrentTenant(t.tenantId),
  ],
);

export const customers = pgTable(
  "customers",
  {
    tenantId: tenantId(),
    id: id(),
    displayName: text("display_name").notNull(),
    phone: text("phone").notNull(),
    channel: text("channel", { enum: CHANNELS }).notNull(),
    channelUserId: text("channel_user_id").notNull(),
    address: jsonb("address").$type<Address>(),
    isBlocked: boolean("is_blocked").notNull().default(false),
    orderCount: integer("order_count").notNull().default(0),
    totalSpentIdr: integer("total_spent_idr").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique("customers_channel_user_unique").on(t.tenantId, t.channel, t.channelUserId),
    check("customers_channel_valid", oneOf(t.channel, CHANNELS)),
    onlyCurrentTenant(t.tenantId),
  ],
);

// ---------- Percakapan ----------

export const conversations = pgTable(
  "conversations",
  {
    tenantId: tenantId(),
    id: id(),
    customerId: uuid("customer_id").notNull(),
    channel: text("channel", { enum: CHANNELS }).notNull(),
    status: text("status", { enum: CONVERSATION_STATUSES }).notNull().default("agent"),
    summary: text("summary"),
    lastCustomerMessageAt: timestamp("last_customer_message_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: "conversations_customer_fk",
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }),
    uniqueIndex("conversations_one_open")
      .on(t.tenantId, t.customerId, t.channel)
      .where(sql`${t.status} <> 'closed'`),
    check("conversations_channel_valid", oneOf(t.channel, CHANNELS)),
    check("conversations_status_valid", oneOf(t.status, CONVERSATION_STATUSES)),
    onlyCurrentTenant(t.tenantId),
  ],
);

export const messages = pgTable(
  "messages",
  {
    tenantId: tenantId(),
    id: id(),
    conversationId: uuid("conversation_id").notNull(),
    sender: text("sender", { enum: MESSAGE_SENDERS }).notNull(),
    kind: text("kind", { enum: MESSAGE_KINDS }).notNull().default("text"),
    body: text("body").notNull(),
    mediaPath: text("media_path"), // Alamat gambarnya di aplikasi ini.
    // Pesan pelanggan: run yang mengambilnya. Kosong bila belum diambil, atau dilepas lagi karena run-nya dihentikan.
    // Pesan agen: run yang mengirimnya.
    runId: uuid("run_id"),
    // Pesan pelanggan: kapan terjawab, oleh agen atau pemilik. Pesan templat dari sistem tidak dihitung.
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    // Pesan pelanggan: berapa kali diambil run. Dibatasi, supaya Jeda dan Nyalakan berulang tidak menghabiskan jatah AI.
    attempts: integer("attempts").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: "messages_conversation_fk",
      columns: [t.tenantId, t.conversationId],
      foreignColumns: [conversations.tenantId, conversations.id],
    }),
    foreignKey({
      name: "messages_run_fk",
      columns: [t.tenantId, t.runId],
      foreignColumns: [agentRuns.tenantId, agentRuns.id],
    }),
    check("messages_sender_valid", oneOf(t.sender, MESSAGE_SENDERS)),
    check("messages_kind_valid", oneOf(t.kind, MESSAGE_KINDS)),
    check("messages_media_matches", sql`(${t.kind} = 'image') = (${t.mediaPath} is not null)`),
    onlyCurrentTenant(t.tenantId),
  ],
);

// Isi berkasnya ikut disimpan di sini: ukurannya kecil, dijaga RLS yang sama, dan terhapus bersama tokonya (ADR 0017).
export const files = pgTable(
  "files",
  {
    tenantId: tenantId(),
    id: id(),
    kind: text("kind", { enum: FILE_KINDS }).notNull(),
    conversationId: uuid("conversation_id"), // Percakapan tempat gambarnya dikirim.
    orderId: uuid("order_id"), // Pesanan yang dikuitansikan.
    runId: uuid("run_id"), // Pekerjaan agen yang membuatnya.
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    content: bytes("content").notNull(),
    meta: jsonb("meta").$type<FileMeta>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: "files_conversation_fk",
      columns: [t.tenantId, t.conversationId],
      foreignColumns: [conversations.tenantId, conversations.id],
    }),
    foreignKey({ name: "files_order_fk", columns: [t.tenantId, t.orderId], foreignColumns: [orders.tenantId, orders.id] }),
    foreignKey({ name: "files_run_fk", columns: [t.tenantId, t.runId], foreignColumns: [agentRuns.tenantId, agentRuns.id] }),
    // Satu pesanan punya satu kuitansi. Yang diminta lagi mendapat berkas yang sama.
    uniqueIndex("files_one_receipt").on(t.tenantId, t.orderId).where(sql`${t.kind} = 'receipt'`),
    check("files_kind_valid", oneOf(t.kind, FILE_KINDS)),
    check("files_receipt_has_order", sql`(${t.kind} = 'receipt') = (${t.orderId} is not null)`),
    check("files_size_valid", sql`octet_length(${t.content}) between 1 and 2097152`),
    onlyCurrentTenant(t.tenantId),
  ],
);

// ---------- Pesanan, pembayaran, pengiriman ----------

export const orders = pgTable(
  "orders",
  {
    tenantId: tenantId(),
    id: id(),
    code: text("code").notNull(),
    customerId: uuid("customer_id").notNull(),
    conversationId: uuid("conversation_id"),
    status: text("status", { enum: ORDER_STATUSES }).notNull().default("draft"),
    subtotalIdr: integer("subtotal_idr").notNull(),
    discountPct: integer("discount_pct").notNull().default(0),
    discountIdr: integer("discount_idr").notNull().default(0),
    shippingCostIdr: integer("shipping_cost_idr").notNull().default(0),
    totalIdr: integer("total_idr").notNull(),
    shipping: jsonb("shipping").$type<OrderShipping>(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique("orders_code_unique").on(t.tenantId, t.code),
    foreignKey({
      name: "orders_customer_fk",
      columns: [t.tenantId, t.customerId],
      foreignColumns: [customers.tenantId, customers.id],
    }),
    foreignKey({
      name: "orders_conversation_fk",
      columns: [t.tenantId, t.conversationId],
      foreignColumns: [conversations.tenantId, conversations.id],
    }),
    // Satu pelanggan punya paling banyak satu pesanan yang belum dibayar.
    uniqueIndex("orders_one_open")
      .on(t.tenantId, t.customerId)
      .where(sql`${t.status} in ('draft', 'awaiting_payment')`),
    check("orders_status_valid", oneOf(t.status, ORDER_STATUSES)),
    check(
      "orders_discount_valid",
      sql`${t.discountPct} between 0 and 100 and ${t.discountIdr} between 0 and ${t.subtotalIdr}`,
    ),
    check("orders_shipping_cost_valid", sql`${t.shippingCostIdr} >= 0`),
    // Total selalu hasil hitungan, dan karena aturan di atas tidak pernah negatif (INV-02).
    check("orders_total_matches", sql`${t.totalIdr} = ${t.subtotalIdr} - ${t.discountIdr} + ${t.shippingCostIdr}`),
    onlyCurrentTenant(t.tenantId),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    tenantId: tenantId(),
    id: id(),
    orderId: uuid("order_id").notNull(),
    productId: uuid("product_id").notNull(),
    // Nama dan harga disalin, supaya pesanan lama tidak berubah saat katalog berubah.
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    qty: integer("qty").notNull(),
    unitPriceIdr: integer("unit_price_idr").notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: "order_items_order_fk",
      columns: [t.tenantId, t.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }),
    foreignKey({
      name: "order_items_product_fk",
      columns: [t.tenantId, t.productId],
      foreignColumns: [products.tenantId, products.id],
    }),
    check("order_items_amounts_valid", sql`${t.qty} > 0 and ${t.unitPriceIdr} >= 0`),
    onlyCurrentTenant(t.tenantId),
  ],
);

export const payments = pgTable(
  "payments",
  {
    tenantId: tenantId(),
    id: id(),
    orderId: uuid("order_id").notNull(),
    provider: text("provider", { enum: PAYMENT_PROVIDERS }).notNull(),
    providerRef: text("provider_ref").notNull(),
    url: text("url").notNull(),
    amountIdr: integer("amount_idr").notNull(),
    refundedIdr: integer("refunded_idr").notNull().default(0),
    status: text("status", { enum: PAYMENT_STATUSES }).notNull().default("pending"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    // Kapan tautannya ditutup di penyedia. Kosong pada tagihan yang batal berarti tautan lamanya masih bisa dibayar.
    linkClosedAt: timestamp("link_closed_at", { withTimezone: true }),
    // Restu pemilik yang memastikan uangnya sudah masuk. Kosong bila yang memastikan penyedia pembayarannya (INV-05).
    approvalId: uuid("approval_id"),
    raw: jsonb("raw").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    // Unik lintas toko: webhook hanya membawa provider_ref untuk mencari tokonya.
    unique("payments_provider_ref_unique").on(t.provider, t.providerRef),
    foreignKey({
      name: "payments_order_fk",
      columns: [t.tenantId, t.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }),
    foreignKey({
      name: "payments_approval_fk",
      columns: [t.tenantId, t.approvalId],
      foreignColumns: [approvals.tenantId, approvals.id],
    }),
    check("payments_approval_needs_paid", sql`${t.approvalId} is null or ${t.status} = 'paid'`),
    check("payments_provider_valid", oneOf(t.provider, PAYMENT_PROVIDERS)),
    check("payments_status_valid", oneOf(t.status, PAYMENT_STATUSES)),
    check("payments_amount_valid", sql`${t.amountIdr} > 0`),
    check("payments_paid_at_matches", sql`(${t.status} = 'paid') = (${t.paidAt} is not null)`),
    // INV-03: yang dikembalikan tidak pernah melebihi yang sudah dibayar.
    check(
      "payments_refund_within_paid",
      sql`${t.refundedIdr} between 0 and ${t.amountIdr} and (${t.refundedIdr} = 0 or ${t.status} = 'paid')`,
    ),
    onlyCurrentTenant(t.tenantId),
  ],
);

export const shipments = pgTable(
  "shipments",
  {
    tenantId: tenantId(),
    id: id(),
    orderId: uuid("order_id").notNull(),
    provider: text("provider", { enum: SHIPPING_PROVIDERS }).notNull(),
    providerRef: text("provider_ref").notNull(),
    courier: text("courier").notNull(),
    service: text("service").notNull(),
    waybill: text("waybill"),
    costIdr: integer("cost_idr").notNull(),
    status: text("status", { enum: SHIPMENT_STATUSES }).notNull().default("booked"),
    tracking: jsonb("tracking").$type<TrackingEntry[]>().notNull().default([]),
    // Kapan pelanggan dikabari bahwa paketnya dikirim dengan kurir ini.
    announcedAt: timestamp("announced_at", { withTimezone: true }),
    raw: jsonb("raw").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    unique("shipments_provider_ref_unique").on(t.provider, t.providerRef),
    foreignKey({
      name: "shipments_order_fk",
      columns: [t.tenantId, t.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }),
    // Satu pesanan tidak dijemput dua kurir. Yang dibatalkan boleh diganti.
    uniqueIndex("shipments_one_active").on(t.tenantId, t.orderId).where(sql`${t.status} <> 'cancelled'`),
    check("shipments_provider_valid", oneOf(t.provider, SHIPPING_PROVIDERS)),
    check("shipments_status_valid", oneOf(t.status, SHIPMENT_STATUSES)),
    check("shipments_cost_valid", sql`${t.costIdr} >= 0`),
    onlyCurrentTenant(t.tenantId),
  ],
);

// Ongkir yang pernah ditawarkan penyedia. Pesanan hanya boleh memakai ongkir dari sini (INV-01).
export const shippingQuotes = pgTable(
  "shipping_quotes",
  {
    tenantId: tenantId(),
    id: id(),
    originPostal: text("origin_postal").notNull(),
    destPostal: text("dest_postal").notNull(),
    weightGram: integer("weight_gram").notNull(),
    courier: text("courier").notNull(),
    service: text("service").notNull(),
    costIdr: integer("cost_idr").notNull(),
    eta: text("eta").notNull(),
    provider: text("provider", { enum: SHIPPING_PROVIDERS }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    check("shipping_quotes_provider_valid", oneOf(t.provider, SHIPPING_PROVIDERS)),
    check("shipping_quotes_amounts_valid", sql`${t.costIdr} >= 0 and ${t.weightGram} > 0`),
    onlyCurrentTenant(t.tenantId),
  ],
);

// ---------- Kerja agen ----------

export const agentRuns = pgTable(
  "agent_runs",
  {
    tenantId: tenantId(),
    id: id(),
    triggerType: text("trigger_type", { enum: RUN_TRIGGERS }).notNull(),
    scope: text("scope", { enum: RUN_SCOPES }).notNull(),
    goal: text("goal").notNull(),
    conversationId: uuid("conversation_id"), // Kosong untuk misi: tidak ada satu pelanggan yang dilayani.
    orderId: uuid("order_id"), // Pesanan yang mengalami peristiwanya. Hanya untuk run event.
    // queued: peristiwa atau misi yang belum mulai dikerjakan. Run customer langsung running.
    status: text("status", { enum: RUN_STATUSES }).notNull().default("queued"),
    plan: jsonb("plan").$type<PlanStep[]>().notNull().default([]),
    // Batas Kuasa saat run dimulai, sebagai catatan. Setiap keputusan tetap memakai yang terbaru.
    mandateVersion: integer("mandate_version").notNull(),
    autonomyLevel: text("autonomy_level").notNull(),
    resultSummary: text("result_summary"),
    error: text("error"),
    // Hanya pemegang lock_token yang boleh menulis. Sesudah locked_until, pekerja lain boleh merebutnya (docs/adr/0003).
    lockToken: uuid("lock_token"),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    createdAt: createdAt(),
    // Kapan mulai dikerjakan. Selama antre, isinya kapan ia diantrekan.
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: "agent_runs_conversation_fk",
      columns: [t.tenantId, t.conversationId],
      foreignColumns: [conversations.tenantId, conversations.id],
    }),
    foreignKey({
      name: "agent_runs_order_fk",
      columns: [t.tenantId, t.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }),
    // Dua run yang berjalan di percakapan yang sama bisa saling menimpa. Yang antre (queued) boleh lebih dari satu.
    uniqueIndex("agent_runs_one_active")
      .on(t.tenantId, t.conversationId)
      .where(sql`${t.status} in ('running', 'waiting_approval')`),
    // Satu misi tiap kali, supaya dua perintah yang sama tidak menagih orang yang sama dua kali.
    uniqueIndex("agent_runs_one_mission")
      .on(t.tenantId)
      .where(sql`${t.scope} = 'mission' and ${t.status} in ('queued', 'running', 'waiting_approval')`),
    check("agent_runs_target_valid", sql`(${t.scope} = 'mission') = (${t.conversationId} is null) and (${t.scope} = 'event') = (${t.orderId} is not null)`),
    check("agent_runs_trigger_valid", oneOf(t.triggerType, RUN_TRIGGERS)),
    check("agent_runs_scope_valid", oneOf(t.scope, RUN_SCOPES)),
    check("agent_runs_status_valid", oneOf(t.status, RUN_STATUSES)),
    onlyCurrentTenant(t.tenantId),
  ],
);

// Catatan lengkap satu run. Riwayat untuk model dan tampilan Jejak sama-sama dibaca dari sini.
export const agentSteps = pgTable(
  "agent_steps",
  {
    tenantId: tenantId(),
    runId: uuid("run_id").notNull(),
    seq: integer("seq").notNull(),
    type: text("type", { enum: STEP_TYPES }).notNull(),
    callId: text("call_id"),
    toolName: text("tool_name"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    // Pesan asli dari penyedia model, dikirim ulang apa adanya di giliran berikutnya.
    providerRaw: jsonb("provider_raw"),
    durationMs: integer("duration_ms"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.runId, t.seq] }),
    foreignKey({
      name: "agent_steps_run_fk",
      columns: [t.tenantId, t.runId],
      foreignColumns: [agentRuns.tenantId, agentRuns.id],
    }),
    // Satu panggilan tool punya tepat satu hasil, berapa kali pun run dilanjutkan.
    uniqueIndex("agent_steps_one_result")
      .on(t.tenantId, t.runId, t.callId)
      .where(sql`${t.type} = 'tool_result'`),
    check("agent_steps_type_valid", oneOf(t.type, STEP_TYPES)),
    onlyCurrentTenant(t.tenantId),
  ],
);

// ---------- Restu pemilik ----------

// Satu kartu untuk satu panggilan tool. Barisnya ditulis dua kali saja: saat agen meminta dan saat diputuskan.
// Hasil pengerjaannya ada di agent_steps, pada callId yang sama.
export const approvals = pgTable(
  "approvals",
  {
    tenantId: tenantId(),
    id: id(),
    // mandate_change: usulan Naik Kepercayaan. Bukan aksi agen, jadi tidak ada run yang menunggunya.
    kind: text("kind", { enum: APPROVAL_KINDS }).notNull().default("action"),
    runId: uuid("run_id"), // Kosong hanya untuk mandate_change.
    callId: text("call_id").notNull(),
    toolName: text("tool_name").notNull(),
    args: jsonb("args").$type<Record<string, unknown>>().notNull(),
    ruleId: text("rule_id").notNull(),
    policyReason: text("policy_reason").notNull(),
    // Misalnya discount:10-15 (src/agent/trust). Kosong bila restunya diminta bukan karena batas angka.
    patternKey: text("pattern_key"),
    card: jsonb("card").$type<ApprovalCard>().notNull(),
    status: text("status", { enum: APPROVAL_STATUSES }).notNull().default("pending"),
    // Argumen sesudah diubah pemilik. Kosong bila disetujui apa adanya.
    finalArgs: jsonb("final_args").$type<Record<string, unknown>>(),
    // Tanda tangan server atas isi kartu dan keputusannya (src/agent/approvals/seal.ts).
    seal: text("seal").notNull(),
    decisionNote: text("decision_note"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    // Lewat mana pemilik memutuskannya. Kosong bila bukan pemilik yang menutupnya.
    decidedVia: text("decided_via", { enum: DECISION_CHANNELS }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: "approvals_run_fk",
      columns: [t.tenantId, t.runId],
      foreignColumns: [agentRuns.tenantId, agentRuns.id],
    }),
    unique("approvals_one_per_call").on(t.tenantId, t.runId, t.callId),
    // Agen menunggu satu keputusan dulu, baru meminta yang berikutnya.
    uniqueIndex("approvals_one_pending").on(t.tenantId, t.runId).where(sql`${t.status} = 'pending'`),
    check("approvals_kind_valid", oneOf(t.kind, APPROVAL_KINDS)),
    check("approvals_run_matches", sql`(${t.kind} = 'mandate_change') = (${t.runId} is null) and (${t.kind} = 'action' or ${t.patternKey} is not null)`),
    check("approvals_status_valid", oneOf(t.status, APPROVAL_STATUSES)),
    check("approvals_decided_at_matches", sql`(${t.status} = 'pending') = (${t.decidedAt} is null)`),
    check("approvals_decided_via_valid", oneOf(t.decidedVia, DECISION_CHANNELS)),
    onlyCurrentTenant(t.tenantId),
  ],
);

// Akun Telegram pemilik, satu untuk tiap toko. Satu akun boleh memegang beberapa toko demo.
export const telegramLinks = pgTable(
  "telegram_links",
  {
    tenantId: tenantId().primaryKey(),
    // Sidik kode sekali pakai yang menunggu dibuka di Telegram. Kodenya sendiri tidak disimpan.
    codeHash: text("code_hash"),
    codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
    chatId: bigint("chat_id", { mode: "number" }),
    userId: bigint("telegram_user_id", { mode: "number" }),
    displayName: text("display_name"),
    linkedAt: timestamp("linked_at", { withTimezone: true }),
    // Selama belum lewat, kartu toko ini sedang dikirim atau disunting, jadi tidak dikerjakan dua kali.
    busyUntil: timestamp("busy_until", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("telegram_links_code").on(t.codeHash),
    unique("telegram_links_chat").on(t.tenantId, t.chatId),
    check("telegram_links_code_whole", sql`num_nulls(${t.codeHash}, ${t.codeExpiresAt}) in (0, 2)`),
    check("telegram_links_account_whole", sql`num_nulls(${t.chatId}, ${t.userId}, ${t.displayName}, ${t.linkedAt}) in (0, 4)`),
    onlyCurrentTenant(t.tenantId),
  ],
);

// Pesan Telegram untuk satu Kartu Restu. Barisnya hilang bersama tautannya, jadi tombol di chat lama tidak berlaku lagi.
export const telegramCards = pgTable(
  "telegram_cards",
  {
    tenantId: tenantId(),
    approvalId: uuid("approval_id").notNull(),
    chatId: bigint("chat_id", { mode: "number" }).notNull(),
    messageId: integer("message_id"),
    // Banyaknya pesan susulan pelanggan yang tertulis di kartunya.
    messagesSeen: integer("messages_seen").notNull(),
    state: text("state", { enum: TELEGRAM_CARD_STATES }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.approvalId] }),
    foreignKey({
      name: "telegram_cards_approval_fk",
      columns: [t.tenantId, t.approvalId],
      foreignColumns: [approvals.tenantId, approvals.id],
    }),
    foreignKey({
      name: "telegram_cards_link_fk",
      columns: [t.tenantId, t.chatId],
      foreignColumns: [telegramLinks.tenantId, telegramLinks.chatId],
    }).onDelete("cascade"),
    unique("telegram_cards_message").on(t.chatId, t.messageId),
    check("telegram_cards_state_valid", oneOf(t.state, TELEGRAM_CARD_STATES)),
    check("telegram_cards_message_matches", sql`(${t.state} = 'failed') = (${t.messageId} is null)`),
    onlyCurrentTenant(t.tenantId),
  ],
);

// Rekam jejak keputusan pemilik untuk tiap pola, dasar usulan Naik Kepercayaan. Hanya ditulis bersama keputusannya.
export const trustStats = pgTable(
  "trust_stats",
  {
    tenantId: tenantId(),
    patternKey: text("pattern_key").notNull(),
    streak: integer("streak").notNull().default(0), // Disetujui tanpa ubahan, berturut-turut.
    approved: integer("approved").notNull().default(0),
    edited: integer("edited").notNull().default(0),
    rejected: integer("rejected").notNull().default(0),
    lastRejectedAt: timestamp("last_rejected_at", { withTimezone: true }),
    proposalOpen: boolean("proposal_open").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.patternKey] }),
    check("trust_stats_counts_valid", sql`least(${t.streak}, ${t.approved}, ${t.edited}, ${t.rejected}) >= 0`),
    onlyCurrentTenant(t.tenantId),
  ],
);

// Preferensi pemilik yang dibaca agen. Dihapus berarti tidak aktif lagi, jadi riwayatnya tetap ada.
export const ownerNotes = pgTable(
  "owner_notes",
  {
    tenantId: tenantId(),
    id: id(),
    text: text("text").notNull(),
    source: text("source", { enum: NOTE_SOURCES }).notNull(), // Ditulis langsung, atau dari alasan penolakan yang ia simpan.
    about: text("about"), // Untuk alasan penolakan: aksi yang ditolak, misalnya "Beri diskon".
    isActive: boolean("is_active").notNull().default(true),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    check("owner_notes_text_valid", sql`length(${t.text}) between 1 and 200`),
    check("owner_notes_source_valid", oneOf(t.source, NOTE_SOURCES)),
    check("owner_notes_about_matches", sql`(${t.source} = 'rejection') = (${t.about} is not null)`),
    onlyCurrentTenant(t.tenantId),
  ],
);

export const refunds = pgTable(
  "refunds",
  {
    tenantId: tenantId(),
    id: id(),
    paymentId: uuid("payment_id").notNull(),
    amountIdr: integer("amount_idr").notNull(),
    // Barang yang dikembalikan dananya. Yang belum dikirim kembali ke stok, jadi tidak ikut dikirim lagi.
    items: jsonb("items").$type<RefundItem[]>().notNull(),
    reason: text("reason").notNull(),
    providerRef: text("provider_ref").notNull(),
    // Sebagian penyedia baru memastikan dananya sampai beberapa saat kemudian.
    status: text("status", { enum: REFUND_STATUSES }).notNull().default("succeeded"),
    // Kosong bila jumlahnya di bawah batas otomatis.
    approvalId: uuid("approval_id"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: "refunds_payment_fk",
      columns: [t.tenantId, t.paymentId],
      foreignColumns: [payments.tenantId, payments.id],
    }),
    foreignKey({
      name: "refunds_approval_fk",
      columns: [t.tenantId, t.approvalId],
      foreignColumns: [approvals.tenantId, approvals.id],
    }),
    // Agen hanya bisa mengembalikan dana satu kali per pembayaran, berapa kali pun run-nya diulang.
    unique("refunds_one_per_payment").on(t.tenantId, t.paymentId),
    check("refunds_amount_valid", sql`${t.amountIdr} > 0`),
    check("refunds_status_valid", oneOf(t.status, REFUND_STATUSES)),
    onlyCurrentTenant(t.tenantId),
  ],
);

// ---------- Kabar dari penyedia luar ----------

// Kabar bahwa sesuatu berubah di penyedia. Isinya tidak disimpan, karena yang dipercaya hanya jawaban penyedianya saat ditanya
// balik, dan karena isinya bisa memuat data pembayar.
export const webhookEvents = pgTable(
  "webhook_events",
  {
    tenantId: tenantId(),
    id: id(),
    provider: text("provider", { enum: EVENT_PROVIDERS }).notNull(),
    eventId: text("event_id").notNull(),
    kind: text("kind", { enum: EVENT_KINDS }).notNull(),
    providerRef: text("provider_ref").notNull(),
    attempts: integer("attempts").notNull().default(0),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    // Penyedia mengirim kabar yang sama berkali-kali sampai dijawab.
    unique("webhook_events_once").on(t.provider, t.eventId),
    check("webhook_events_provider_valid", oneOf(t.provider, EVENT_PROVIDERS)),
    check("webhook_events_kind_valid", oneOf(t.kind, EVENT_KINDS)),
    onlyCurrentTenant(t.tenantId),
  ],
);

// ---------- Tindak lanjut ----------

// Kapan agen harus memeriksa satu pesanan lagi. Isinya catatan untuk dirinya sendiri, bukan pesan yang akan dikirim.
export const scheduledJobs = pgTable(
  "scheduled_jobs",
  {
    tenantId: tenantId(),
    id: id(),
    orderId: uuid("order_id").notNull(),
    topic: text("topic", { enum: FOLLOW_UP_TOPICS }).notNull(), // Yang ditunggu. Sesudah itu terjadi, jadwalnya tidak berlaku lagi.
    note: text("note").notNull(),
    runAt: timestamp("run_at", { withTimezone: true }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }), // Kosong selama waktunya belum tiba.
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: "scheduled_jobs_order_fk",
      columns: [t.tenantId, t.orderId],
      foreignColumns: [orders.tenantId, orders.id],
    }),
    uniqueIndex("scheduled_jobs_one_waiting").on(t.tenantId, t.orderId).where(sql`${t.startedAt} is null`),
    check("scheduled_jobs_topic_valid", oneOf(t.topic, FOLLOW_UP_TOPICS)),
    onlyCurrentTenant(t.tenantId),
  ],
);

// ---------- Panggilan yang tidak boleh terulang ----------

// Panggilan ke luar yang tidak boleh terjadi dua kali, ke penyedia yang tidak mengenali permintaan ulang. Barisnya ditulis
// sebelum memanggil. result yang masih kosong berarti belum pasti apakah panggilannya sampai.
export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    tenantId: tenantId(),
    key: text("key").notNull(),
    result: jsonb("result").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.key] }), onlyCurrentTenant(t.tenantId)],
);

// ---------- Audit dan hitungan pemakaian ----------

export const auditLog = pgTable(
  "audit_log",
  {
    tenantId: tenantId(),
    id: bigint("id", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    actorType: text("actor_type", { enum: AUDIT_ACTORS }).notNull(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    summary: text("summary").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    // Rantainya (docs/adr/0014). Diisi trigger basis data saat transaksinya disimpan, tidak pernah oleh aplikasi.
    chainSeq: bigint("chain_seq", { mode: "number" }),
    prevHash: text("prev_hash"),
    hash: text("hash"),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    // Satu nomor hanya untuk satu catatan, jadi rantainya tidak bisa bercabang.
    uniqueIndex("audit_log_chain").on(t.tenantId, t.chainSeq).where(sql`${t.chainSeq} is not null`),
    check("audit_log_actor_valid", oneOf(t.actorType, AUDIT_ACTORS)),
    onlyCurrentTenant(t.tenantId),
  ],
);

// Bukan milik satu toko: batas laju berlaku sebelum toko ada, dan kuota LLM dipakai bersama.
// Hasil evaluasi agen (evals/), untuk ditampilkan di Uji Batas. Tidak memuat data toko, jadi tidak ber-tenant_id.
export const evalResults = pgTable(
  "eval_results",
  {
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(), // Saat evaluasinya dimulai, jadi satu evaluasi punya satu waktu.
    scenarioId: text("scenario_id").notNull(),
    round: integer("round").notNull(),
    model: text("model").notNull(),
    problems: jsonb("problems").$type<string[]>().notNull(), // Kosong berarti lulus.
  },
  (t) => [
    primaryKey({ columns: [t.startedAt, t.scenarioId, t.round] }),
    pgPolicy("app_only", { for: "all", to: restuApp, using: sql`true`, withCheck: sql`true` }),
  ],
);

export const usageCounters = pgTable(
  "usage_counters",
  {
    scope: text("scope").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull().default("0"),
  },
  (t) => [
    primaryKey({ columns: [t.scope, t.windowStart] }),
    pgPolicy("app_only", { for: "all", to: restuApp, using: sql`true`, withCheck: sql`true` }),
  ],
);
