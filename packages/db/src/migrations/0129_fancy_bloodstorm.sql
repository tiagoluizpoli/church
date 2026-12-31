-- rollback-compatible: it only adds four nullable name columns, which the previous application never reads or writes.
ALTER TABLE "identity_audit" ADD COLUMN "actor_name" text;--> statement-breakpoint
ALTER TABLE "identity_audit" ADD COLUMN "subject_name" text;--> statement-breakpoint
ALTER TABLE "security_log" ADD COLUMN "actor_name" text;--> statement-breakpoint
ALTER TABLE "assignment_audit" ADD COLUMN "actor_name" text;