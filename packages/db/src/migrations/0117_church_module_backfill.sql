-- rollback-compatible: it only writes rows of the church_module table, which the previous application never reads.
-- Every existing Church gets Volunteer Scheduling on (spec #1549): a Church with no row has it off.
-- An existing row is left alone, so running it again changes nothing.
INSERT INTO "church_module" ("church_id", "module", "is_on", "changed_at")
SELECT "id", 'scheduling', true, now() FROM "church"
ON CONFLICT ("church_id", "module") DO NOTHING;
