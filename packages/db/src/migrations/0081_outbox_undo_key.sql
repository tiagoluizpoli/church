-- rollback-compatible: a nullable column and an index the previous application never reads; held rows it would drain at their window's end
ALTER TABLE "outbox_message" ADD COLUMN "undo_key" uuid;--> statement-breakpoint
CREATE INDEX "outbox_message_undo_key_idx" ON "outbox_message" USING btree ("undo_key") WHERE "outbox_message"."undo_key" IS NOT NULL;