-- rollback-incompatible: leaders are grants from here on, which the previous application neither reads nor writes
-- Everybody who leads a Ministry gets one grant for it: an active membership, as leader, of a current Volunteer profile.
-- Archived Ministries are included, so restoring one brings its leaders back.
-- It stops on any difference: the reason is an ERROR line starting with "access_grant copy:" in the log of the
-- Postgres server it runs against. Everything rolls back.
-- Stop the previous server before this runs on data that matters: see #1534, Landing.
-- The lock lets a change already under way finish and be copied. The profile comes before the membership, as in the
-- application, and it is taken in full at once, because the next file needs this strength to drop the column.
LOCK TABLE "volunteer", "ministry_membership" IN ACCESS EXCLUSIVE MODE;
--> statement-breakpoint
INSERT INTO "access_grant" ("user_id", "church_id", "ministry_id", "role")
SELECT DISTINCT v."user_id", mm."church_id", mm."ministry_id", 'ministry-leader'
FROM "ministry_membership" mm
JOIN "volunteer" v ON v."id" = mm."volunteer_id" AND v."church_id" = mm."church_id"
JOIN "ministry" m ON m."id" = mm."ministry_id" AND m."church_id" = mm."church_id"
WHERE mm."ministry_access_level" = 'leader' AND mm."status" = 'active' AND v."left_at" IS NULL;
--> statement-breakpoint
-- People, not rows: somebody with two active leader memberships in one Ministry has one grant.
DO $$
DECLARE wrong text;
BEGIN
  SELECT string_agg(format('%s (%s) of %s (%s) had %s leaders and now has %s', m."name", m."id", o."name", o."id", l."n", g."n"), '; ' ORDER BY m."id")
  INTO wrong
  FROM "ministry" m
  JOIN "organization" o ON o."id" = m."church_id"
  CROSS JOIN LATERAL (
    SELECT count(DISTINCT v."user_id") AS "n"
    FROM "ministry_membership" mm
    JOIN "volunteer" v ON v."id" = mm."volunteer_id" AND v."church_id" = mm."church_id"
    WHERE mm."ministry_id" = m."id" AND mm."church_id" = m."church_id"
      AND mm."ministry_access_level" = 'leader' AND mm."status" = 'active' AND v."left_at" IS NULL
  ) l
  CROSS JOIN LATERAL (
    SELECT count(DISTINCT ag."user_id") AS "n"
    FROM "access_grant" ag
    WHERE ag."ministry_id" = m."id" AND ag."church_id" = m."church_id" AND ag."role" = 'ministry-leader'
  ) g
  WHERE l."n" <> g."n";
  IF wrong IS NOT NULL THEN RAISE EXCEPTION 'access_grant copy: leader counts differ: %', wrong; END IF;
END $$;
