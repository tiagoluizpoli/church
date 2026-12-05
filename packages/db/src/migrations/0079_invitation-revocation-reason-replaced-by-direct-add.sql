-- The type is recreated, not extended: drizzle runs pending migrations in one transaction, and a value
-- added by ADD VALUE cannot be used (0080) before it commits.
ALTER TYPE "public"."invitation_revocation_reason" RENAME TO "invitation_revocation_reason_old";--> statement-breakpoint
CREATE TYPE "public"."invitation_revocation_reason" AS ENUM('manual', 'ministry-archived', 'replaced-by-direct-add');--> statement-breakpoint
ALTER TABLE "ministry_invitation" ALTER COLUMN "cancel_reason" SET DATA TYPE "public"."invitation_revocation_reason" USING "cancel_reason"::text::"public"."invitation_revocation_reason";--> statement-breakpoint
ALTER TABLE "invitation" ALTER COLUMN "cancel_reason" SET DATA TYPE "public"."invitation_revocation_reason" USING "cancel_reason"::text::"public"."invitation_revocation_reason";--> statement-breakpoint
DROP TYPE "public"."invitation_revocation_reason_old";
