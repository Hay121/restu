CREATE TABLE "agent_runs" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"trigger_type" text NOT NULL,
	"scope" text NOT NULL,
	"goal" text NOT NULL,
	"conversation_id" uuid,
	"status" text DEFAULT 'queued' NOT NULL,
	"plan" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mandate_version" integer NOT NULL,
	"autonomy_level" text NOT NULL,
	"result_summary" text,
	"error" text,
	"lock_token" uuid,
	"locked_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "agent_runs_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "agent_runs_trigger_valid" CHECK ("agent_runs"."trigger_type" in ('customer_message', 'owner_mission', 'payment_event', 'shipment_event', 'schedule')),
	CONSTRAINT "agent_runs_scope_valid" CHECK ("agent_runs"."scope" in ('customer', 'event', 'mission')),
	CONSTRAINT "agent_runs_status_valid" CHECK ("agent_runs"."status" in ('queued', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "agent_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "agent_steps" (
	"tenant_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"type" text NOT NULL,
	"call_id" text,
	"tool_name" text,
	"payload" jsonb NOT NULL,
	"provider_raw" jsonb,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_steps_tenant_id_run_id_seq_pk" PRIMARY KEY("tenant_id","run_id","seq"),
	CONSTRAINT "agent_steps_type_valid" CHECK ("agent_steps"."type" in ('user_message', 'model', 'policy', 'tool_result', 'system'))
);
--> statement-breakpoint
ALTER TABLE "agent_steps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "shipping_quotes" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"origin_postal" text NOT NULL,
	"dest_postal" text NOT NULL,
	"weight_gram" integer NOT NULL,
	"courier" text NOT NULL,
	"service" text NOT NULL,
	"cost_idr" integer NOT NULL,
	"eta" text NOT NULL,
	"provider" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipping_quotes_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "shipping_quotes_provider_valid" CHECK ("shipping_quotes"."provider" in ('biteship', 'mock')),
	CONSTRAINT "shipping_quotes_amounts_valid" CHECK ("shipping_quotes"."cost_idr" >= 0 and "shipping_quotes"."weight_gram" > 0)
);
--> statement-breakpoint
ALTER TABLE "shipping_quotes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "run_id" uuid;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "order_prefix" text DEFAULT 'RST' NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "last_order_number" integer DEFAULT 1000 NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_conversation_fk" FOREIGN KEY ("tenant_id","conversation_id") REFERENCES "public"."conversations"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_steps" ADD CONSTRAINT "agent_steps_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_steps" ADD CONSTRAINT "agent_steps_run_fk" FOREIGN KEY ("tenant_id","run_id") REFERENCES "public"."agent_runs"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipping_quotes" ADD CONSTRAINT "shipping_quotes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_one_active" ON "agent_runs" USING btree ("tenant_id","conversation_id") WHERE "agent_runs"."status" in ('running', 'waiting_approval');--> statement-breakpoint
CREATE UNIQUE INDEX "agent_steps_one_result" ON "agent_steps" USING btree ("tenant_id","run_id","call_id") WHERE "agent_steps"."type" = 'tool_result';--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_run_fk" FOREIGN KEY ("tenant_id","run_id") REFERENCES "public"."agent_runs"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_one_open" ON "conversations" USING btree ("tenant_id","customer_id","channel") WHERE "conversations"."status" <> 'closed';--> statement-breakpoint
CREATE UNIQUE INDEX "orders_one_open" ON "orders" USING btree ("tenant_id","customer_id") WHERE "orders"."status" in ('draft', 'awaiting_payment');--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "agent_runs" AS PERMISSIVE FOR ALL TO "restu_app" USING ("agent_runs"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("agent_runs"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "agent_steps" AS PERMISSIVE FOR ALL TO "restu_app" USING ("agent_steps"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("agent_steps"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "shipping_quotes" AS PERMISSIVE FOR ALL TO "restu_app" USING ("shipping_quotes"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("shipping_quotes"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
-- Tambahan yang tidak dibuat drizzle-kit: RLS juga berlaku bagi pemilik tabel, dan hak peran aplikasi.
-- Kutipan ongkir dan langkah agen hanya bisa dibaca dan ditambah.
ALTER TABLE "agent_runs" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "agent_steps" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "shipping_quotes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON agent_runs TO restu_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON agent_steps, shipping_quotes TO restu_app;
