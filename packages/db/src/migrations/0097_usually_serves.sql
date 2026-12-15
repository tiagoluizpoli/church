-- rollback-compatible: only adds a table, which the previous application never reads
CREATE TABLE "usually_serves" (
	"ministry_id" uuid NOT NULL,
	"template_time_block_id" uuid NOT NULL,
	"church_id" uuid NOT NULL,
	"serves" boolean NOT NULL,
	CONSTRAINT "usually_serves_ministry_id_template_time_block_id_pk" PRIMARY KEY("ministry_id","template_time_block_id")
);
--> statement-breakpoint
ALTER TABLE "usually_serves" ADD CONSTRAINT "usually_serves_ministry_id_ministry_id_fk" FOREIGN KEY ("ministry_id") REFERENCES "public"."ministry"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usually_serves" ADD CONSTRAINT "usually_serves_template_time_block_id_template_time_block_id_fk" FOREIGN KEY ("template_time_block_id") REFERENCES "public"."template_time_block"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usually_serves" ADD CONSTRAINT "usually_serves_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usually_serves_template_time_block_idx" ON "usually_serves" USING btree ("template_time_block_id");