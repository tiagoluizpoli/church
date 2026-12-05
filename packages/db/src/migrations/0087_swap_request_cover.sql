-- rollback-compatible: adds nullable columns the previous application never reads
ALTER TABLE "swap_request" ADD COLUMN "placed_message" text;--> statement-breakpoint
ALTER TABLE "swap_request" ADD COLUMN "replacement_volunteer_id" uuid;--> statement-breakpoint
ALTER TABLE "swap_request" ADD COLUMN "cover_restore" jsonb;--> statement-breakpoint
ALTER TABLE "swap_request" ADD CONSTRAINT "swap_request_replacement_volunteer_id_volunteer_id_fk" FOREIGN KEY ("replacement_volunteer_id") REFERENCES "public"."volunteer"("id") ON DELETE set null ON UPDATE no action;