-- rollback-incompatible: empties member.role and invitation.role of "admin", which the previous application reads to know who is an admin
-- Admins become grants, the earliest of each Church its Owner, and an admin offer moves to its own column.
-- It stops on anything it doesn't expect: the reason is an ERROR line starting with "access_grant copy:"
-- in the log of the Postgres server it runs against. Everything rolls back.
-- Stop the previous server before this runs on data that matters: see #1534, Landing.
-- The lock lets an access change already under way finish and be copied. It is taken in full at once, because
-- the checks that follow need this strength and raising a weaker lock later can deadlock.
LOCK TABLE "member", "invitation" IN ACCESS EXCLUSIVE MODE;
--> statement-breakpoint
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

  SELECT string_agg(format('%s (%s)', o."name", o."id"), '; ' ORDER BY o."id")
  INTO wrong
  FROM "organization" o
  WHERE NOT EXISTS (SELECT 1 FROM "church" c WHERE c."id" = o."id")
    AND (
      EXISTS (SELECT 1 FROM "member" m WHERE m."organization_id" = o."id" AND m."role" = 'admin')
      OR EXISTS (SELECT 1 FROM "invitation" i WHERE i."organization_id" = o."id" AND i."role" = 'admin')
    );
  IF wrong IS NOT NULL THEN RAISE EXCEPTION 'access_grant copy: an admin or an admin offer without a church row: %', wrong; END IF;
END $$;
--> statement-breakpoint
-- One grant per person, however many rows they have. The Owner is the admin who joined the Church first, then by id.
WITH "joined" AS (
  SELECT DISTINCT ON ("organization_id", "user_id") "organization_id", "user_id", "created_at", "id",
    bool_or("role" = 'admin') OVER (PARTITION BY "organization_id", "user_id") AS "is_admin"
  FROM "member"
  ORDER BY "organization_id", "user_id", "created_at", "id"
)
INSERT INTO "access_grant" ("user_id", "church_id", "role")
SELECT "user_id", "organization_id",
  CASE WHEN row_number() OVER (PARTITION BY "organization_id" ORDER BY "created_at", "id") = 1 THEN 'owner' ELSE 'admin' END
FROM "joined"
WHERE "is_admin";
--> statement-breakpoint
DO $$
DECLARE wrong text;
BEGIN
  SELECT string_agg(format('%s (%s) had %s admins and now has %s, %s of them Owner', o."name", o."id", a."n", g."n", g."owners"), '; ' ORDER BY o."id")
  INTO wrong
  FROM "organization" o
  CROSS JOIN LATERAL (SELECT count(DISTINCT m."user_id") AS "n" FROM "member" m WHERE m."organization_id" = o."id" AND m."role" = 'admin') a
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
