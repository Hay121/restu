import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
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
export const AUDIT_ACTORS = ["owner", "agent", "customer", "system"] as const;

export type Address = { street: string; city: string; postalCode: string };
export type OrderShipping = { address: Address; courier: string; service: string };
export type ProductConstraints = { onlyService?: string; onlyPostalPrefix?: string };

// ---------- Kolom dan aturan yang berulang ----------

const id = () => uuid("id").notNull().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const tenantId = () =>
  uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" });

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
    originPostalCode: text("origin_postal_code").notNull(),
    originAddress: text("origin_address").notNull(),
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
    mediaPath: text("media_path"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    foreignKey({
      name: "messages_conversation_fk",
      columns: [t.tenantId, t.conversationId],
      foreignColumns: [conversations.tenantId, conversations.id],
    }),
    check("messages_sender_valid", oneOf(t.sender, MESSAGE_SENDERS)),
    check("messages_kind_valid", oneOf(t.kind, MESSAGE_KINDS)),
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
    status: text("status", { enum: PAYMENT_STATUSES }).notNull().default("pending"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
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
    check("payments_provider_valid", oneOf(t.provider, PAYMENT_PROVIDERS)),
    check("payments_status_valid", oneOf(t.status, PAYMENT_STATUSES)),
    check("payments_amount_valid", sql`${t.amountIdr} > 0`),
    check("payments_paid_at_matches", sql`(${t.status} = 'paid') = (${t.paidAt} is not null)`),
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
    tracking: jsonb("tracking").$type<Record<string, unknown>[]>().notNull().default([]),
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
    check("shipments_provider_valid", oneOf(t.provider, SHIPPING_PROVIDERS)),
    check("shipments_status_valid", oneOf(t.status, SHIPMENT_STATUSES)),
    check("shipments_cost_valid", sql`${t.costIdr} >= 0`),
    onlyCurrentTenant(t.tenantId),
  ],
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
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.id] }),
    check("audit_log_actor_valid", oneOf(t.actorType, AUDIT_ACTORS)),
    onlyCurrentTenant(t.tenantId),
  ],
);

// Bukan milik satu toko: batas laju berlaku sebelum toko ada, dan kuota LLM dipakai bersama.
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
