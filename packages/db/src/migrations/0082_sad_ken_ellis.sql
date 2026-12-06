-- rollback-compatible: nullable columns the previous application never reads or writes; the foreign key only nulls the mark when a user is deleted
ALTER TABLE "swap_request" ADD COLUMN "looking_by" text;--> statement-breakpoint
ALTER TABLE "swap_request" ADD COLUMN "looking_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "swap_request" ADD CONSTRAINT "swap_request_looking_by_user_id_fk" FOREIGN KEY ("looking_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;