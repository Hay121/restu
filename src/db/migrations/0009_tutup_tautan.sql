ALTER TABLE "payments" ADD COLUMN "link_closed_at" timestamp with time zone;--> statement-breakpoint
-- Sama seperti di 0008, ditambah tagihan batal yang tautannya belum ditutup di penyedia.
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
      WHERE event.tenant_id = store.id AND event.processed_at IS NULL AND event.attempts < 10
    )
  ORDER BY random()
  LIMIT max_rows
$$;
