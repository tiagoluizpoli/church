-- rollback-compatible: it only writes rows of the module_trial table, which the previous application never reads.
-- Every Church with Volunteer Scheduling on gets its Trial, starting at the migration's time (spec #1550):
-- the start day plus 29 more in the Church's time zone, costing money from day 31.
-- A Church that already has a Scheduling Trial is left alone, so running it again changes nothing.
INSERT INTO "module_trial" ("church_id", "module", "started_at", "last_day", "chargeable_from")
SELECT "church_module"."church_id", 'scheduling', now(),
  (now() AT TIME ZONE "church"."timezone")::date + 29,
  (now() AT TIME ZONE "church"."timezone")::date + 30
FROM "church_module"
JOIN "church" ON "church"."id" = "church_module"."church_id"
WHERE "church_module"."module" = 'scheduling' AND "church_module"."is_on"
ON CONFLICT ("church_id", "module") DO NOTHING;
