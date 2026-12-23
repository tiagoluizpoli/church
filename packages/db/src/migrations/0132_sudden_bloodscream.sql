-- rollback-compatible: it adds an outbox kind and two nullable bill columns, which the previous application never reads or writes.
ALTER TYPE "public"."outbox_message_kind" ADD VALUE 'billing.transactional';--> statement-breakpoint
ALTER TABLE "bill" ADD COLUMN "issued_told_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bill" ADD COLUMN "issued_emailed_at" timestamp with time zone;