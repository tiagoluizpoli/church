-- rollback-incompatible: renames the Cycle state 'sent' to 'open', which the previous application cannot read
ALTER TYPE "public"."cycle_state" RENAME VALUE 'sent' TO 'open';
