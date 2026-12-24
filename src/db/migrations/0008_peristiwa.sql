CREATE TABLE "idempotency_keys" (
	"tenant_id" uuid NOT NULL,
	"key" text NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idempotency_keys_tenant_id_key_pk" PRIMARY KEY("tenant_id","key")
);
--> statement-breakpoint
ALTER TABLE "idempotency_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"event_id" text NOT NULL,
	"kind" text NOT NULL,
	"provider_ref" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webhook_events_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "webhook_events_once" UNIQUE("provider","event_id"),
	CONSTRAINT "webhook_events_provider_valid" CHECK ("webhook_events"."provider" in ('xendit', 'biteship', 'mock')),
	CONSTRAINT "webhook_events_kind_valid" CHECK ("webhook_events"."kind" in ('payment', 'refund', 'shipment'))
);
--> statement-breakpoint
ALTER TABLE "webhook_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "order_id" uuid;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "started_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "refunds" ADD COLUMN "status" text DEFAULT 'succeeded' NOT NULL;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "raw" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "phone" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_events" ADD CONSTRAINT "webhook_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_order_fk" FOREIGN KEY ("tenant_id","order_id") REFERENCES "public"."orders"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_one_mission" ON "agent_runs" USING btree ("tenant_id") WHERE "agent_runs"."scope" = 'mission' and "agent_runs"."status" in ('queued', 'running', 'waiting_approval');--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_one_active" ON "shipments" USING btree ("tenant_id","order_id") WHERE "shipments"."status" <> 'cancelled';--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_target_valid" CHECK (("agent_runs"."scope" = 'mission') = ("agent_runs"."conversation_id" is null) and ("agent_runs"."scope" = 'event') = ("agent_runs"."order_id" is not null));--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_status_valid" CHECK ("refunds"."status" in ('pending', 'succeeded', 'failed'));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "idempotency_keys" AS PERMISSIVE FOR ALL TO "restu_app" USING ("idempotency_keys"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("idempotency_keys"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "webhook_events" AS PERMISSIVE FOR ALL TO "restu_app" USING ("webhook_events"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("webhook_events"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
-- Tambahan yang tidak dibuat drizzle-kit.
UPDATE "agent_runs" SET "started_at" = "created_at";
--> statement-breakpoint
ALTER TABLE "webhook_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "idempotency_keys" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Refund yang sudah tercatat hanya bisa diperbarui kabarnya. Kunci dihapus bila penyedianya pasti belum mengerjakan.
GRANT UPDATE (status) ON refunds TO restu_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (attempts, processed_at) ON webhook_events TO restu_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (result), DELETE ON idempotency_keys TO restu_app;
--> statement-breakpoint
-- Kabar dari penyedia hanya membawa nomor rujukannya. Fungsi ini mencari tokonya, dan yang keluar hanya id (docs/adr/0002).
CREATE FUNCTION internal.store_of_provider_ref(provider_name text, reference text) RETURNS TABLE (tenant_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT payment.tenant_id FROM public.payments AS payment
  WHERE payment.provider = provider_name AND payment.provider_ref = reference
  UNION
  SELECT shipment.tenant_id FROM public.shipments AS shipment
  WHERE shipment.provider = provider_name AND shipment.provider_ref = reference
  UNION
  SELECT refund.tenant_id FROM public.refunds AS refund
  JOIN public.payments AS payment ON payment.tenant_id = refund.tenant_id AND payment.id = refund.payment_id
  WHERE payment.provider = provider_name AND refund.provider_ref = reference
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION internal.store_of_provider_ref(text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION internal.store_of_provider_ref(text, text) TO restu_app;
--> statement-breakpoint
-- Sama seperti di 0007, ditambah kabar penyedia yang belum diproses, tagihan yang lewat waktu, dan pekerjaan yang masih antre.
-- Yang antre tidak dihitung selama pemilik menahannya, supaya tokonya tidak disapu sia-sia tiap menit.
CREATE OR REPLACE FUNCTION internal.unfinished_stores(max_rows integer) RETURNS TABLE (tenant_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT store.id FROM public.tenants AS store
  WHERE NOT store.agent_paused AND EXISTS (
      SELECT FROM public.messages AS message
      WHERE message.tenant_id = store.id AND message.sender = 'customer' AND message.answered_at IS NULL AND message.run_id IS NULL
    )
    OR EXISTS (
      SELECT FROM public.agent_runs AS run
      WHERE run.tenant_id = store.id AND run.status IN ('running', 'waiting_approval')
    )
    OR NOT store.agent_paused AND EXISTS (
      SELECT FROM public.agent_runs AS run
      LEFT JOIN public.conversations AS conversation ON conversation.tenant_id = run.tenant_id AND conversation.id = run.conversation_id
      WHERE run.tenant_id = store.id AND run.status = 'queued' AND coalesce(conversation.status, 'agent') = 'agent'
    )
    OR EXISTS (
      SELECT FROM public.orders AS unpaid
      WHERE unpaid.tenant_id = store.id AND unpaid.status IN ('draft', 'awaiting_payment') AND unpaid.expires_at < now()
    )
    OR EXISTS (
      SELECT FROM public.webhook_events AS event
      WHERE event.tenant_id = store.id AND event.processed_at IS NULL AND event.attempts < 10
    )
  ORDER BY random()
  LIMIT max_rows
$$;
