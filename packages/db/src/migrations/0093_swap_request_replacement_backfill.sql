-- rollback-compatible: fills only the nullable column 0092 added, which the previous application never reads
-- Covers made from the request before 0092 recorded the Replacement's Assignment
-- only in their undo record; board covers recorded nobody and stay unmarked.
UPDATE "swap_request" AS "request"
SET "replacement_assignment_id" = "placed"."id"
FROM "assignment" AS "placed"
WHERE "request"."status" = 'covered'
  AND "request"."replacement_assignment_id" IS NULL
  AND "placed"."id"::text = "request"."cover_restore" ->> 'replacementAssignmentId'
  AND "placed"."volunteer_id" = "request"."replacement_volunteer_id"
  AND "placed"."church_id" = "request"."church_id";
