-- rollback-incompatible: refuses "admin" in member.role and invitation.role, which the previous application writes
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_plain_role_check" CHECK ("invitation"."role" = 'member');--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_plain_role_check" CHECK ("member"."role" = 'member');