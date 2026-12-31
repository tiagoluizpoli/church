-- rollback-compatible: only adds a nullable column and two columns with defaults, which the previous application never reads
ALTER TABLE "ministry_scheduling_settings" ADD COLUMN "stop_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ministry_scheduling_settings" ADD COLUMN "prep_minutes" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ministry_scheduling_settings" ADD COLUMN "wrap_up_minutes" smallint DEFAULT 0 NOT NULL;