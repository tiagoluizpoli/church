-- rollback-incompatible: drops ministry_membership.ministry_access_level, which the previous application reads and writes
ALTER TABLE "ministry_membership" DROP COLUMN "ministry_access_level";