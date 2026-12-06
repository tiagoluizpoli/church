-- rollback-compatible: nullable columns the previous application never reads or writes; its inserts leave them null
ALTER TABLE "ministry_membership" ADD COLUMN "undo_key" uuid;--> statement-breakpoint
ALTER TABLE "ministry_membership" ADD COLUMN "undo_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ministry_membership" ADD COLUMN "undo_actor_id" text;--> statement-breakpoint
ALTER TABLE "ministry_membership" ADD COLUMN "undo_removes_volunteer" boolean;--> statement-breakpoint
ALTER TABLE "ministry_membership" ADD CONSTRAINT "ministry_membership_undo_actor_id_user_id_fk" FOREIGN KEY ("undo_actor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;