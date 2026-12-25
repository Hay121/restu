CREATE TABLE "telegram_cards" (
	"tenant_id" uuid NOT NULL,
	"approval_id" uuid NOT NULL,
	"chat_id" bigint NOT NULL,
	"message_id" integer,
	"messages_seen" integer NOT NULL,
	"state" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_cards_tenant_id_approval_id_pk" PRIMARY KEY("tenant_id","approval_id"),
	CONSTRAINT "telegram_cards_message" UNIQUE("chat_id","message_id"),
	CONSTRAINT "telegram_cards_state_valid" CHECK ("telegram_cards"."state" in ('open', 'closed', 'failed')),
	CONSTRAINT "telegram_cards_message_matches" CHECK (("telegram_cards"."state" = 'failed') = ("telegram_cards"."message_id" is null))
);
--> statement-breakpoint
ALTER TABLE "telegram_cards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "telegram_links" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"code_hash" text,
	"code_expires_at" timestamp with time zone,
	"chat_id" bigint,
	"telegram_user_id" bigint,
	"display_name" text,
	"linked_at" timestamp with time zone,
	"busy_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_links_code" UNIQUE("code_hash"),
	CONSTRAINT "telegram_links_chat" UNIQUE("tenant_id","chat_id"),
	CONSTRAINT "telegram_links_code_whole" CHECK (num_nulls("telegram_links"."code_hash", "telegram_links"."code_expires_at") in (0, 2)),
	CONSTRAINT "telegram_links_account_whole" CHECK (num_nulls("telegram_links"."chat_id", "telegram_links"."telegram_user_id", "telegram_links"."display_name", "telegram_links"."linked_at") in (0, 4))
);
--> statement-breakpoint
ALTER TABLE "telegram_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "decided_via" text;--> statement-breakpoint
ALTER TABLE "telegram_cards" ADD CONSTRAINT "telegram_cards_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_cards" ADD CONSTRAINT "telegram_cards_approval_fk" FOREIGN KEY ("tenant_id","approval_id") REFERENCES "public"."approvals"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_cards" ADD CONSTRAINT "telegram_cards_link_fk" FOREIGN KEY ("tenant_id","chat_id") REFERENCES "public"."telegram_links"("tenant_id","chat_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_links" ADD CONSTRAINT "telegram_links_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_decided_via_valid" CHECK ("approvals"."decided_via" in ('web', 'telegram'));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "telegram_cards" AS PERMISSIVE FOR ALL TO "restu_app" USING ("telegram_cards"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("telegram_cards"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "telegram_links" AS PERMISSIVE FOR ALL TO "restu_app" USING ("telegram_links"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("telegram_links"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "telegram_links" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "telegram_cards" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Akun yang sudah tertaut tidak bisa diganti di tempat, hanya dilepas bersama semua kartunya.
GRANT SELECT, INSERT, UPDATE (code_hash, code_expires_at, busy_until), DELETE ON "telegram_links" TO "restu_app";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (messages_seen, state) ON "telegram_cards" TO "restu_app";--> statement-breakpoint
GRANT UPDATE (decided_via) ON "approvals" TO "restu_app";--> statement-breakpoint
-- Kabar dari Telegram tidak menyebut tokonya. Seperti di 0008, yang keluar dari ketiga fungsi ini hanya id (docs/adr/0002).
CREATE FUNCTION internal.store_of_telegram_code(hash text) RETURNS TABLE (tenant_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT link.tenant_id FROM public.telegram_links AS link WHERE link.code_hash = hash
$$;
--> statement-breakpoint
CREATE FUNCTION internal.store_of_telegram_message(chat bigint, message integer) RETURNS TABLE (tenant_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT card.tenant_id FROM public.telegram_cards AS card WHERE card.chat_id = chat AND card.message_id = message
$$;
--> statement-breakpoint
-- Toko yang kartunya belum sampai ke Telegram, atau yang pesannya belum mengikuti keputusannya.
CREATE FUNCTION internal.stores_behind_on_telegram(max_rows integer) RETURNS TABLE (tenant_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT link.tenant_id FROM public.telegram_links AS link
  WHERE link.chat_id IS NOT NULL AND coalesce(link.busy_until < now(), true) AND EXISTS (
    SELECT FROM public.approvals AS approval
    LEFT JOIN public.telegram_cards AS card ON card.tenant_id = approval.tenant_id AND card.approval_id = approval.id
    WHERE approval.tenant_id = link.tenant_id
      AND (card.state = 'open' AND approval.status <> 'pending' OR card.state IS NULL AND approval.status = 'pending' AND approval.expires_at > now())
  )
  ORDER BY random()
  LIMIT max_rows
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION internal.store_of_telegram_code(text), internal.store_of_telegram_message(bigint, integer), internal.stores_behind_on_telegram(integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION internal.store_of_telegram_code(text), internal.store_of_telegram_message(bigint, integer), internal.stores_behind_on_telegram(integer) TO "restu_app";
