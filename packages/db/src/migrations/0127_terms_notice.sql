-- rollback-compatible: it adds the terms_notice table, which the previous application never reads.
CREATE TABLE "terms_notice" (
	"church_id" uuid NOT NULL,
	"version" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "terms_notice_church_id_version_pk" PRIMARY KEY("church_id","version")
);
--> statement-breakpoint
ALTER TABLE "terms_notice" ADD CONSTRAINT "terms_notice_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terms_notice" ADD CONSTRAINT "terms_notice_version_terms_version_version_fk" FOREIGN KEY ("version") REFERENCES "public"."terms_version"("version") ON DELETE no action ON UPDATE no action;