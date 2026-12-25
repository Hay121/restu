-- Kapan kabar dari penyedia yang belum selesai boleh dicoba lagi: 1, 3, 7, 15 menit sesudah datang, dan seterusnya, sampai
-- kira-kira 34 jam. Dipakai penyapu dan pekerjanya, supaya keduanya tidak pernah berbeda pendapat.
CREATE FUNCTION internal.is_event_due(attempts integer, created_at timestamp with time zone) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT attempts < 12 AND now() >= created_at + make_interval(mins => power(2, attempts)::integer - 1)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION internal.is_event_due(integer, timestamp with time zone) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION internal.is_event_due(integer, timestamp with time zone) TO restu_app;--> statement-breakpoint
-- Sama seperti di 0009, kecuali syarat untuk kabar dari penyedia.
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
  ORDER BY random()
  LIMIT max_rows
$$;
