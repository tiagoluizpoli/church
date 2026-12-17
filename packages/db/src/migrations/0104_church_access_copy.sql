-- rollback-incompatible: empties member.role and invitation.role of "admin", which the previous application reads to know who is an admin
-- Admins become grants, the earliest of each Church its Owner, and an admin offer moves to its own column.
-- It stops on anything it doesn't expect: the reason is an ERROR line starting with "access_grant copy:"
-- in the log of the Postgres server it runs against. Everything rolls back.
DO $$
DECLARE wrong text;
BEGIN
  SELECT string_agg(format('%s (%s) holds %s in %s', o."name", o."id", quote_literal(v."role"), v."held_in"), '; ' ORDER BY o."id", v."held_in", v."role")
  INTO wrong
  FROM (
    SELECT DISTINCT "organization_id", "role", 'member.role' AS "held_in" FROM "member" WHERE "role" NOT IN ('admin', 'member')
    UNION ALL
    SELECT DISTINCT "organization_id", "role", 'invitation.role' FROM "invitation" WHERE "role" NOT IN ('admin', 'member')
  ) v
  JOIN "organization" o ON o."id" = v."organization_id";
  IF wrong IS NOT NULL THEN RAISE EXCEPTION 'access_grant copy: unknown role: %', wrong; END IF;
END $$;
--> statement-breakpoint
-- One grant per person, the earliest by when they joined the Church, then by id.
WITH "admins" AS (
  SELECT DISTINCT ON ("organization_id", "user_id") "organization_id", "user_id", "created_at", "id"
  FROM "member" WHERE "role" = 'admin'
  ORDER BY "organization_id", "user_id", "created_at", "id"
)
INSERT INTO "access_grant" ("user_id", "church_id", "role")
SELECT "user_id", "organization_id",
  CASE WHEN row_number() OVER (PARTITION BY "organization_id" ORDER BY "created_at", "id") = 1 THEN 'owner' ELSE 'admin' END
FROM "admins";
--> statement-breakpoint
DO $$
DECLARE wrong text;
BEGIN
  SELECT string_agg(format('%s (%s) had %s admins and now has %s, %s of them Owner', o."name", o."id", a."n", g."n", g."owners"), '; ' ORDER BY o."id")
  INTO wrong
  FROM "organization" o
  CROSS JOIN LATERAL (SELECT count(*) AS "n" FROM "member" m WHERE m."organization_id" = o."id" AND m."role" = 'admin') a
  CROSS JOIN LATERAL (
    SELECT count(*) AS "n", count(*) FILTER (WHERE "role" = 'owner') AS "owners"
    FROM "access_grant" WHERE "church_id" = o."id" AND "ministry_id" IS NULL AND "role" IN ('owner', 'admin')
  ) g
  WHERE a."n" <> g."n" OR g."owners" <> least(a."n", 1);
  IF wrong IS NOT NULL THEN RAISE EXCEPTION 'access_grant copy: admin counts differ: %', wrong; END IF;
END $$;
--> statement-breakpoint
UPDATE "invitation" SET "offered_access_role" = 'admin' WHERE "role" = 'admin';
--> statement-breakpoint
UPDATE "invitation" SET "role" = 'member' WHERE "role" IS DISTINCT FROM 'member';
--> statement-breakpoint
UPDATE "member" SET "role" = 'member' WHERE "role" <> 'member';
