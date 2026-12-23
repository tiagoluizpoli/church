-- rollback-compatible: it adds the courtesy_period table, which the previous application never reads or writes.
CREATE TABLE "courtesy_period" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"church_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"until" date,
	"ending_notice_sent_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "courtesy_period" ADD CONSTRAINT "courtesy_period_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "courtesy_period_church_idx" ON "courtesy_period" USING btree ("church_id");