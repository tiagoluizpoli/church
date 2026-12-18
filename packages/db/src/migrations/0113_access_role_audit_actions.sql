-- rollback-compatible: it only adds two audit actions, which the previous application never writes and never reads.
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'access_role_granted' BEFORE 'ministry_access_changed';--> statement-breakpoint
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'access_role_revoked' BEFORE 'ministry_access_changed';