-- rollback-compatible: it adds a table, its enum and three audit actions, which the previous application neither reads nor writes (a pending transfer waits, untouched, for the application that completes it), and an index that lets nobody hold Owner and Admin of one Church: the previous application never gives both, and its Admin writer skips a conflict.
CREATE TYPE "public"."ownership_transfer_cancel_reason" AS ENUM('by_owner', 'receiver_left', 'owner_changed');--> statement-breakpoint
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'ownership_transfer_started' BEFORE 'ministry_access_changed';--> statement-breakpoint
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'ownership_transfer_completed' BEFORE 'ministry_access_changed';--> statement-breakpoint
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'ownership_transfer_cancelled' BEFORE 'ministry_access_changed';--> statement-breakpoint
CREATE TABLE "ownership_transfer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"church_id" uuid NOT NULL,
	"requested_by_id" text NOT NULL,
	"receiver_id" text NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"effective_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" "ownership_transfer_cancel_reason",
	CONSTRAINT "ownership_transfer_one_end_check" CHECK ("ownership_transfer"."completed_at" is null or "ownership_transfer"."cancelled_at" is null),
	CONSTRAINT "ownership_transfer_cancel_reason_check" CHECK (("ownership_transfer"."cancelled_at" is null) = ("ownership_transfer"."cancel_reason" is null)),
	CONSTRAINT "ownership_transfer_receiver_check" CHECK ("ownership_transfer"."receiver_id" <> "ownership_transfer"."requested_by_id")
);
--> statement-breakpoint
ALTER TABLE "ownership_transfer" ADD CONSTRAINT "ownership_transfer_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ownership_transfer" ADD CONSTRAINT "ownership_transfer_requested_by_id_user_id_fk" FOREIGN KEY ("requested_by_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ownership_transfer" ADD CONSTRAINT "ownership_transfer_receiver_id_user_id_fk" FOREIGN KEY ("receiver_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ownership_transfer_one_pending_idx" ON "ownership_transfer" USING btree ("church_id") WHERE "ownership_transfer"."completed_at" is null and "ownership_transfer"."cancelled_at" is null;--> statement-breakpoint
CREATE INDEX "ownership_transfer_pending_effective_at_idx" ON "ownership_transfer" USING btree ("effective_at","id") WHERE "ownership_transfer"."completed_at" is null and "ownership_transfer"."cancelled_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "access_grant_owner_or_admin_idx" ON "access_grant" USING btree ("church_id","user_id") WHERE "access_grant"."role" in ('owner', 'admin');