ALTER TABLE "swap_request" ADD COLUMN "undo_key" uuid;--> statement-breakpoint
ALTER TABLE "swap_request" ADD COLUMN "undo_ends_at" timestamp with time zone;