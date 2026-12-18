-- rollback-compatible: only because nothing is in production. If the previous application runs on this schema, its save path still deletes a row at default values, and listServing then reads that Ministry as not serving.
-- Every Ministry, archived included, gets Scheduling's part, serving; a row it already has keeps its values.
INSERT INTO "ministry_scheduling_settings" ("ministry_id", "church_id")
SELECT "id", "church_id"
FROM "ministry"
ON CONFLICT ("ministry_id") DO NOTHING;
