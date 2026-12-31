-- rollback-compatible: it adds the terms_version and terms_acceptance tables, which the previous application never reads, and an identity_audit action it never writes and whose rows its reads filter out.
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'terms_accepted' BEFORE 'ministry_access_changed';--> statement-breakpoint
CREATE TABLE "terms_acceptance" (
	"church_id" uuid NOT NULL,
	"version" text NOT NULL,
	"accepted_by_id" text,
	"accepted_at" timestamp with time zone NOT NULL,
	CONSTRAINT "terms_acceptance_church_id_version_pk" PRIMARY KEY("church_id","version")
);
--> statement-breakpoint
CREATE TABLE "terms_version" (
	"version" text PRIMARY KEY NOT NULL,
	"announced_at" timestamp with time zone NOT NULL,
	"effective_from" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "terms_acceptance" ADD CONSTRAINT "terms_acceptance_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terms_acceptance" ADD CONSTRAINT "terms_acceptance_version_terms_version_version_fk" FOREIGN KEY ("version") REFERENCES "public"."terms_version"("version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terms_acceptance" ADD CONSTRAINT "terms_acceptance_accepted_by_id_user_id_fk" FOREIGN KEY ("accepted_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;