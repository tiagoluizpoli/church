-- rollback-compatible: it only adds two columns with a default and their indexes; the previous application never reads them, and its inserts get the empty default.
ALTER TABLE "notification" ADD COLUMN "named_people" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "outbox_message" ADD COLUMN "named_people" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "notification_named_people_idx" ON "notification" USING gin ("named_people" jsonb_path_ops);--> statement-breakpoint
CREATE INDEX "outbox_message_named_people_idx" ON "outbox_message" USING gin ("named_people" jsonb_path_ops);