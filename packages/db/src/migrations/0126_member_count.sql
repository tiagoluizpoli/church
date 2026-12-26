-- rollback-compatible: it adds a table the previous application neither reads nor writes.
CREATE TABLE "member_count" (
	"church_id" uuid NOT NULL,
	"month" date NOT NULL,
	"highest_count" integer NOT NULL,
	"counted_at" timestamp with time zone NOT NULL,
	"range_notices_sent" text[] DEFAULT '{}' NOT NULL,
	CONSTRAINT "member_count_church_id_month_pk" PRIMARY KEY("church_id","month"),
	CONSTRAINT "member_count_month_check" CHECK (extract(day from "member_count"."month") = 1),
	CONSTRAINT "member_count_highest_check" CHECK ("member_count"."highest_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "member_count" ADD CONSTRAINT "member_count_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;