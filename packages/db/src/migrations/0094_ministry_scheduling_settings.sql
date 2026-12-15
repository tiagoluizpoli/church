-- rollback-compatible: only adds a table, which the previous application never reads
CREATE TABLE "ministry_scheduling_settings" (
	"ministry_id" uuid PRIMARY KEY NOT NULL,
	"church_id" uuid NOT NULL,
	"default_direction" "default_direction" DEFAULT 'all_out' NOT NULL,
	"event_group_catch_all_name" varchar(255)
);
--> statement-breakpoint
ALTER TABLE "ministry_scheduling_settings" ADD CONSTRAINT "ministry_scheduling_settings_ministry_id_ministry_id_fk" FOREIGN KEY ("ministry_id") REFERENCES "public"."ministry"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ministry_scheduling_settings" ADD CONSTRAINT "ministry_scheduling_settings_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;