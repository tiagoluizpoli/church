-- rollback-compatible: only copies into the table 0094 added, which the previous application never reads
-- Only non-default values move: a missing row reads as all_out and the default catch-all name.
INSERT INTO "ministry_scheduling_settings" (
  "ministry_id", "church_id", "default_direction", "event_group_catch_all_name"
)
SELECT "id", "church_id", "default_direction", "event_group_catch_all_name"
FROM "ministry"
WHERE "default_direction" <> 'all_out' OR "event_group_catch_all_name" IS NOT NULL;
