ALTER TABLE "files" DROP CONSTRAINT "files_kind_valid";--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "order_id" uuid;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "run_id" uuid;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_order_fk" FOREIGN KEY ("tenant_id","order_id") REFERENCES "public"."orders"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_run_fk" FOREIGN KEY ("tenant_id","run_id") REFERENCES "public"."agent_runs"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "files_one_receipt" ON "files" USING btree ("tenant_id","order_id") WHERE "files"."kind" = 'receipt';--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_receipt_has_order" CHECK (("files"."kind" = 'receipt') = ("files"."order_id" is not null));--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_kind_valid" CHECK ("files"."kind" in ('transfer_proof', 'receipt', 'report', 'stock_csv'));