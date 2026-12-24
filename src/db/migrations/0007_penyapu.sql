-- Toko yang mungkin punya pekerjaan tertinggal, untuk penyapu berkala. Seperti fungsi lintas toko yang lain
-- (docs/adr/0002), yang keluar hanya id; apa yang dikerjakan ditentukan kode di dalam withTenant. Urutannya acak,
-- supaya toko yang pekerjaannya macet tidak terus-menerus menutupi toko lain.
CREATE FUNCTION internal.unfinished_stores(max_rows integer) RETURNS TABLE (tenant_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT store.id FROM public.tenants AS store
  WHERE NOT store.agent_paused AND EXISTS (
      SELECT FROM public.messages AS message
      WHERE message.tenant_id = store.id AND message.sender = 'customer' AND message.answered_at IS NULL AND message.run_id IS NULL
    )
    OR EXISTS (
      SELECT FROM public.agent_runs AS run
      WHERE run.tenant_id = store.id AND run.status IN ('queued', 'running', 'waiting_approval')
    )
    OR EXISTS (
      SELECT FROM public.orders AS draft
      WHERE draft.tenant_id = store.id AND draft.status = 'draft' AND draft.expires_at < now()
    )
  ORDER BY random()
  LIMIT max_rows
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION internal.unfinished_stores(integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION internal.unfinished_stores(integer) TO restu_app;
