CREATE TABLE "owner_notes" (
	"tenant_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"text" text NOT NULL,
	"source" text NOT NULL,
	"about" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_notes_tenant_id_id_pk" PRIMARY KEY("tenant_id","id"),
	CONSTRAINT "owner_notes_text_valid" CHECK (length("owner_notes"."text") between 1 and 200),
	CONSTRAINT "owner_notes_source_valid" CHECK ("owner_notes"."source" in ('written', 'rejection')),
	CONSTRAINT "owner_notes_about_matches" CHECK (("owner_notes"."source" = 'rejection') = ("owner_notes"."about" is not null))
);
--> statement-breakpoint
ALTER TABLE "owner_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "trust_stats" (
	"tenant_id" uuid NOT NULL,
	"pattern_key" text NOT NULL,
	"streak" integer DEFAULT 0 NOT NULL,
	"approved" integer DEFAULT 0 NOT NULL,
	"edited" integer DEFAULT 0 NOT NULL,
	"rejected" integer DEFAULT 0 NOT NULL,
	"last_rejected_at" timestamp with time zone,
	"proposal_open" boolean DEFAULT false NOT NULL,
	CONSTRAINT "trust_stats_tenant_id_pattern_key_pk" PRIMARY KEY("tenant_id","pattern_key"),
	CONSTRAINT "trust_stats_counts_valid" CHECK (least("trust_stats"."streak", "trust_stats"."approved", "trust_stats"."edited", "trust_stats"."rejected") >= 0)
);
--> statement-breakpoint
ALTER TABLE "trust_stats" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "approvals" ALTER COLUMN "run_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "kind" text DEFAULT 'action' NOT NULL;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "pattern_key" text;--> statement-breakpoint
ALTER TABLE "owner_notes" ADD CONSTRAINT "owner_notes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_stats" ADD CONSTRAINT "trust_stats_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_kind_valid" CHECK ("approvals"."kind" in ('action', 'mandate_change'));--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_run_matches" CHECK (("approvals"."kind" = 'mandate_change') = ("approvals"."run_id" is null) and ("approvals"."kind" = 'action' or "approvals"."pattern_key" is not null));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "owner_notes" AS PERMISSIVE FOR ALL TO "restu_app" USING ("owner_notes"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("owner_notes"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "trust_stats" AS PERMISSIVE FOR ALL TO "restu_app" USING ("trust_stats"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid) WITH CHECK ("trust_stats"."tenant_id" = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
-- Di bawah ini ditulis tangan. Hak ubah kartunya diberi per kolom (0004), jadi kind dan pattern_key tidak bisa diubah aplikasi.
ALTER TABLE "owner_notes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_stats" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (is_active) ON "owner_notes" TO "restu_app";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (streak, approved, edited, rejected, last_rejected_at, proposal_open) ON "trust_stats" TO "restu_app";
