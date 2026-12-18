-- rollback-compatible: the previous application reads a missing row as the defaults; its save path deletes a row whenever default_direction and event_group_catch_all_name are at their defaults, so an untouched Ministry loses nothing, while a stop or minutes set before the rollback can be lost; acceptable because nothing is in production.
-- Every Ministry, archived included, gets Scheduling's part, serving; a row it already has keeps its values.
INSERT INTO "ministry_scheduling_settings" ("ministry_id", "church_id")
SELECT "id", "church_id"
FROM "ministry"
ON CONFLICT ("ministry_id") DO NOTHING;
