-- rollback-compatible: it only merges double member rows; the previous application reads the row that stays.
-- One member row per person and Church (#1906): the oldest stays, with the latest last_opened_at of them all.
-- The lock lasts until 0137 has made its unique index, so no new double row gets in between.
LOCK TABLE "member" IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
UPDATE "member" "kept"
SET "last_opened_at" = "double"."last_opened_at"
FROM (
  SELECT (array_agg("id" ORDER BY "created_at", "id"))[1] AS "oldest_id", max("last_opened_at") AS "last_opened_at"
  FROM "member"
  GROUP BY "organization_id", "user_id"
  HAVING count(*) > 1
) "double"
WHERE "kept"."id" = "double"."oldest_id";
--> statement-breakpoint
DELETE FROM "member" "newer"
USING "member" "older"
WHERE "older"."organization_id" = "newer"."organization_id"
  AND "older"."user_id" = "newer"."user_id"
  AND ("older"."created_at", "older"."id") < ("newer"."created_at", "newer"."id");
