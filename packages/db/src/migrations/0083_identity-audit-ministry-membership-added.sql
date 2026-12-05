-- rollback-compatible: the previous application never writes this audit action and reads only the invitation actions it filters for.
-- #1435: a direct add to a Ministry (ADR-0019) is audited as its own action.
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'ministry_membership_added';
