CREATE TABLE "eval_results" (
	"started_at" timestamp with time zone NOT NULL,
	"scenario_id" text NOT NULL,
	"round" integer NOT NULL,
	"model" text NOT NULL,
	"problems" jsonb NOT NULL,
	CONSTRAINT "eval_results_started_at_scenario_id_round_pk" PRIMARY KEY("started_at","scenario_id","round")
);
--> statement-breakpoint
ALTER TABLE "eval_results" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "app_only" ON "eval_results" AS PERMISSIVE FOR ALL TO "restu_app" USING (true) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE "eval_results" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT ON "eval_results" TO "restu_app";
