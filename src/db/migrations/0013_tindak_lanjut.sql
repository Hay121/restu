CREATE TABLE "scheduled_jobs" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"topic" text NOT NULL,
	"note" text NOT NULL,
	"run_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scheduled_jobs_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "scheduled_jobs_topic_valid" CHECK ("scheduled_jobs"."topic" in ('payment', 'shipment'))
);
--> statement-breakpoint
ALTER TABLE "scheduled_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scheduled_jobs" ADD CONSTRAINT "scheduled_jobs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_jobs" ADD CONSTRAINT "scheduled_jobs_order_fk" FOREIGN KEY ("tenant_id","order_id") REFERENCES "public"."orders"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "scheduled_jobs_one_waiting" ON "scheduled_jobs" USING btree ("tenant_id","order_id") WHERE "scheduled_jobs"."started_at" is null;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "scheduled_jobs" AS PERMISSIVE FOR ALL TO "restu_app" USING ("scheduled_jobs"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("scheduled_jobs"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "scheduled_jobs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (run_at, started_at) ON "scheduled_jobs" TO "restu_app";--> statement-breakpoint
-- Sama seperti di 0012, ditambah toko yang tindak lanjutnya sudah jatuh tempo.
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
      SELECT FROM public.payments AS bill
      WHERE bill.tenant_id = store.id AND bill.status = 'expired' AND bill.link_closed_at IS NULL
    )
    OR EXISTS (
      SELECT FROM public.webhook_events AS event
      WHERE event.tenant_id = store.id AND event.processed_at IS NULL AND internal.is_event_due(event.attempts, event.created_at)
    )
    OR NOT store.agent_paused AND EXISTS (
      SELECT FROM public.scheduled_jobs AS job
      WHERE job.tenant_id = store.id AND job.started_at IS NULL AND job.run_at <= now()
    )
  ORDER BY random()
  LIMIT max_rows
$$;
