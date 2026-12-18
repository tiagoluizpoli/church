-- rollback-compatible: only adds rows that hold the defaults, which the previous application reads the same as no row
-- Every Ministry, archived included, gets Scheduling's part, serving; a row it already has keeps its values.
INSERT INTO "ministry_scheduling_settings" ("ministry_id", "church_id")
SELECT "id", "church_id"
FROM "ministry"
ON CONFLICT ("ministry_id") DO NOTHING;
