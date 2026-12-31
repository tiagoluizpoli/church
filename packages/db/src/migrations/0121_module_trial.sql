-- rollback-compatible: it adds the module_trial table, which the previous application never reads, and a price_table check every stored price meets.
CREATE TABLE "module_trial" (
	"church_id" uuid NOT NULL,
	"module" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"last_day" date NOT NULL,
	"chargeable_from" date NOT NULL,
	"notice_days_sent" smallint[] DEFAULT '{}' NOT NULL,
	CONSTRAINT "module_trial_church_id_module_pk" PRIMARY KEY("church_id","module"),
	CONSTRAINT "module_trial_chargeable_check" CHECK ("module_trial"."chargeable_from" > "module_trial"."last_day")
);
--> statement-breakpoint
ALTER TABLE "module_trial" ADD CONSTRAINT "module_trial_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_table" ADD CONSTRAINT "price_table_member_range_check" CHECK ("price_table"."member_range" between 1 and 6);