ALTER TABLE "audit_log" ADD COLUMN "chain_seq" bigint;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "prev_hash" text;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "hash" text;--> statement-breakpoint
CREATE UNIQUE INDEX "audit_log_chain" ON "audit_log" USING btree ("tenant_id","chain_seq") WHERE "audit_log"."chain_seq" is not null;--> statement-breakpoint
-- Semua di bawah ini ditulis tangan. Alasannya ada di docs/adr/0014-audit-berantai.md.
--
-- Kode satu catatan: SHA-256 dari kode catatan sebelumnya disambung isinya. Kolomnya disebut satu per satu, supaya kolom yang
-- ditambah belakangan tidak mengubah kode lama. Waktunya dalam detik, supaya tidak bergantung pada zona waktu sesi.
CREATE FUNCTION internal.audit_hash(entry public.audit_log) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT encode(sha256(convert_to(entry.prev_hash || jsonb_build_array(
    entry.tenant_id, entry.chain_seq, entry.id, entry.actor_type, entry.actor_id, entry.action, entry.entity_type,
    entry.entity_id, entry.summary, entry.data, extract(epoch FROM entry.created_at)
  )::text, 'UTF8')), 'hex')
$$;
--> statement-breakpoint
-- Menyambung satu catatan di belakang catatan terakhir tokonya.
CREATE FUNCTION internal.link_audit(entry public.audit_log) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  last public.audit_log;
BEGIN
  SELECT * INTO last FROM public.audit_log
  WHERE tenant_id = entry.tenant_id AND chain_seq IS NOT NULL
  ORDER BY chain_seq DESC LIMIT 1;
  entry.chain_seq := coalesce(last.chain_seq, 0) + 1;
  entry.prev_hash := coalesce(last.hash, repeat('0', 64));
  UPDATE public.audit_log
  SET chain_seq = entry.chain_seq, prev_hash = entry.prev_hash, hash = internal.audit_hash(entry)
  WHERE tenant_id = entry.tenant_id AND id = entry.id;
END
$$;
--> statement-breakpoint
-- Dijalankan saat transaksinya disimpan, bukan saat catatannya ditulis. Transaksi yang masih bekerja jadi tidak memegang
-- kunci ini, dan yang menunggu gilirannya sudah pasti melihat catatan terakhir begitu kuncinya didapat.
CREATE FUNCTION internal.link_audit_on_commit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('audit_log:' || NEW.tenant_id, 0));
  PERFORM internal.link_audit(NEW);
  RETURN NULL;
END
$$;
--> statement-breakpoint
-- Menolak semua perubahan, juga dari pemilik tabelnya. Yang boleh hanya mengisi rantai yang masih kosong, dan ikut terhapus
-- bersama tokonya. Saat itu barisnya di tenants sudah lebih dulu hilang.
CREATE FUNCTION internal.keep_audit() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  chain CONSTANT text[] := ARRAY['chain_seq', 'prev_hash', 'hash'];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.hash IS NULL AND to_jsonb(OLD) - chain = to_jsonb(NEW) - chain THEN RETURN NEW; END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT FROM public.tenants WHERE id = OLD.tenant_id) THEN RETURN OLD; END IF;
  END IF;
  RAISE EXCEPTION 'Catatan audit tidak bisa diubah atau dihapus.' USING ERRCODE = 'insufficient_privilege';
END
$$;
--> statement-breakpoint
CREATE FUNCTION internal.keep_real_store() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Toko sungguhan tidak bisa dihapus, karena catatan auditnya ikut hilang.' USING ERRCODE = 'insufficient_privilege';
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION internal.audit_hash(public.audit_log), internal.link_audit(public.audit_log),
  internal.link_audit_on_commit(), internal.keep_audit(), internal.keep_real_store() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION internal.audit_hash(public.audit_log) TO restu_app;
--> statement-breakpoint
-- Catatan yang sudah ada disambung menurut idnya.
DO $$
DECLARE
  entry public.audit_log;
BEGIN
  FOR entry IN SELECT * FROM public.audit_log ORDER BY tenant_id, id LOOP
    PERFORM internal.link_audit(entry);
  END LOOP;
END
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER audit_log_link AFTER INSERT ON public.audit_log
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION internal.link_audit_on_commit();
--> statement-breakpoint
CREATE TRIGGER audit_log_keep BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION internal.keep_audit();
--> statement-breakpoint
CREATE TRIGGER audit_log_keep_all BEFORE TRUNCATE ON public.audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION internal.keep_audit();
--> statement-breakpoint
CREATE TRIGGER tenants_keep_real BEFORE DELETE ON public.tenants
  FOR EACH ROW WHEN (OLD.kind = 'real') EXECUTE FUNCTION internal.keep_real_store();
