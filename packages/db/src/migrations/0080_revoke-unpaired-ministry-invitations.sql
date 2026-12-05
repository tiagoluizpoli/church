-- ADR-0019: Ministry Invitations are paired-only. Every pending one with no paired Church Invitation
-- is revoked by the system (no actor) as replaced by direct add. Paired halves stay pending.
-- Not rollback-compatible: the previous application cannot read the new revocation reason.
UPDATE "ministry_invitation"
SET "status" = 'canceled',
	"canceled_at" = now(),
	"canceled_by_id" = NULL,
	"cancel_reason" = 'replaced-by-direct-add',
	"updated_at" = now()
WHERE "status" = 'pending' AND "church_invitation_id" IS NULL;
