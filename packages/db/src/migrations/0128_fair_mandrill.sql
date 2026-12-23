-- rollback-incompatible: it lets seven links be empty and loosens the addressee check to allow an empty link on a closed Ministry Invitation, and Account deletion, released with it, empties them; the previous application requires a Volunteer ID on every Assignment and counts an emptied filled place as open, so once a deletion has run it misreads those rows.
ALTER TABLE "ministry_invitation" DROP CONSTRAINT "ministry_invitation_exactly_one_addressee_check";--> statement-breakpoint
ALTER TABLE "identity_audit" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ministry_invitation" ALTER COLUMN "inviter_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "invitation" ALTER COLUMN "inviter_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ownership_transfer" ALTER COLUMN "requested_by_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ownership_transfer" ALTER COLUMN "receiver_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "assignment" ALTER COLUMN "volunteer_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "assignment_audit" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ministry_invitation" ADD CONSTRAINT "ministry_invitation_one_addressee_check" CHECK (NOT ("ministry_invitation"."invitee_user_id" IS NOT NULL AND "ministry_invitation"."church_invitation_id" IS NOT NULL) AND ("ministry_invitation"."status" <> 'pending' OR "ministry_invitation"."invitee_user_id" IS NOT NULL OR "ministry_invitation"."church_invitation_id" IS NOT NULL));