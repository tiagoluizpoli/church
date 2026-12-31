-- rollback-compatible: only adds a table, which the previous application never reads
CREATE TABLE "actually_serves" (
	"ministry_id" uuid NOT NULL,
	"event_time_block_id" uuid NOT NULL,
	"church_id" uuid NOT NULL,
	CONSTRAINT "actually_serves_ministry_id_event_time_block_id_pk" PRIMARY KEY("ministry_id","event_time_block_id")
);
--> statement-breakpoint
ALTER TABLE "actually_serves" ADD CONSTRAINT "actually_serves_ministry_id_ministry_id_fk" FOREIGN KEY ("ministry_id") REFERENCES "public"."ministry"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actually_serves" ADD CONSTRAINT "actually_serves_event_time_block_id_event_time_block_id_fk" FOREIGN KEY ("event_time_block_id") REFERENCES "public"."event_time_block"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actually_serves" ADD CONSTRAINT "actually_serves_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "actually_serves_event_time_block_idx" ON "actually_serves" USING btree ("event_time_block_id");