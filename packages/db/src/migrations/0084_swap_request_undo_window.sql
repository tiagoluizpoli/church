-- rollback-compatible: nullable columns the previous application never reads or writes; its inserts leave them null
ALTER TABLE "swap_request" ADD COLUMN "undo_key" uuid;--> statement-breakpoint
ALTER TABLE "swap_request" ADD COLUMN "undo_ends_at" timestamp with time zone;