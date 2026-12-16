-- rollback-compatible: only copies rows; the previous application still reads and writes the inclusions
-- Every inclusion moves to its participation's Ministry and the same block.
INSERT INTO "actually_serves" ("ministry_id", "event_time_block_id", "church_id")
SELECT p."ministry_id", i."event_time_block_id", i."church_id"
FROM "participation_event_time_block_inclusion" i
JOIN "ministry_participation" p ON p."id" = i."participation_id"
ON CONFLICT DO NOTHING;
