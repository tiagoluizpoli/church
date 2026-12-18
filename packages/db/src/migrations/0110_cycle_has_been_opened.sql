-- rollback-incompatible: renames cycle.has_been_sent to has_been_opened, which the previous application reads and writes
ALTER TABLE "cycle" RENAME COLUMN "has_been_sent" TO "has_been_opened";--> statement-breakpoint
ALTER TABLE "cycle" ALTER COLUMN "state" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "cycle" ALTER COLUMN "state" SET DEFAULT 'draft'::text;--> statement-breakpoint
DROP TYPE "public"."cycle_state";--> statement-breakpoint
CREATE TYPE "public"."cycle_state" AS ENUM('draft', 'open', 'past');--> statement-breakpoint
ALTER TABLE "cycle" ALTER COLUMN "state" SET DEFAULT 'draft'::"public"."cycle_state";--> statement-breakpoint
ALTER TABLE "cycle" ALTER COLUMN "state" SET DATA TYPE "public"."cycle_state" USING "state"::"public"."cycle_state";