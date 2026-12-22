-- rollback-compatible: it only writes rows of the price_table table, which the previous application never reads.
-- Volunteer Scheduling's six launch prices, one per Member Range, in whole reais, effective at once (spec #1550).
-- A Range that already has a Scheduling price is left alone, so running it again changes nothing.
INSERT INTO "price_table" ("module", "member_range", "price_reais", "effective_from", "announced_at")
SELECT 'scheduling', launch."member_range", launch."price_reais", now(), now()
FROM (VALUES (1, 50), (2, 99), (3, 139), (4, 188), (5, 267), (6, 376)) AS launch ("member_range", "price_reais")
WHERE NOT EXISTS (
  SELECT 1 FROM "price_table"
  WHERE "price_table"."module" = 'scheduling' AND "price_table"."member_range" = launch."member_range"
);
