-- rollback-compatible: only adds nullable church_module columns and an audit action; the previous application never reads or writes them.
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'module_data_deleted';--> statement-breakpoint
ALTER TABLE "church_module" ADD COLUMN "retention_from" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "church_module" ADD COLUMN "retention_deletion_on" date;--> statement-breakpoint
ALTER TABLE "church_module" ADD COLUMN "retention_first_queued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "church_module" ADD COLUMN "retention_last_queued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "church_module" ADD COLUMN "retention_first_warned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "church_module" ADD COLUMN "retention_last_warned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "church_module" ADD COLUMN "data_deleted_at" timestamp with time zone;