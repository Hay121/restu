-- FORCE: aturan RLS juga berlaku bagi pemilik tabel.
ALTER TABLE "tenants" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "mandates" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "products" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "conversations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "messages" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orders" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "order_items" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "payments" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "shipments" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "usage_counters" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "mandate_versions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "stock_movements" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "audit_log" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Hak peran aplikasi. Tabel riwayat hanya bisa dibaca dan ditambah.
GRANT USAGE ON SCHEMA public TO restu_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON
  tenants, mandates, products, customers, conversations, messages, orders, order_items, payments, shipments, usage_counters
TO restu_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON mandate_versions, stock_movements, audit_log TO restu_app;
--> statement-breakpoint
-- Pekerjaan lintas toko (docs/adr/0002). Fungsi di skema ini berjalan dengan hak pemilik tabel,
-- jadi hanya boleh mengembalikan id. Skema "internal" tidak dibuka oleh Data API Supabase.
CREATE SCHEMA internal;
--> statement-breakpoint
GRANT USAGE ON SCHEMA internal TO restu_app;
--> statement-breakpoint
CREATE FUNCTION internal.expired_sandboxes(max_rows integer) RETURNS TABLE (tenant_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT id FROM public.tenants
  WHERE kind = 'sandbox' AND expires_at < now()
  ORDER BY expires_at
  LIMIT max_rows
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION internal.expired_sandboxes(integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION internal.expired_sandboxes(integer) TO restu_app;
