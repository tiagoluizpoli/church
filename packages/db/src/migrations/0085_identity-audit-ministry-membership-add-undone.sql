-- rollback-compatible: the previous application never writes this audit action and reads only the invitation actions it filters for.
-- #1443: an add undone within its undo window (Desfazer) is audited as its own action.
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'ministry_membership_add_undone';
