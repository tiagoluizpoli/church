-- rollback-compatible: adds a column with a default; the previous application never reads it and its inserts take the default
ALTER TABLE "notification" ADD COLUMN "ministry_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
CREATE INDEX "notification_ministry_ids_idx" ON "notification" USING gin ("ministry_ids");--> statement-breakpoint
-- Backfill each stored row from its frozen data, kind by kind, as the server's
-- Ministry id readers (notificationMinistryIdReaders) fill new rows: each id once,
-- in the order the data names it. Event cancelled rows queued before their
-- Shifts carried a Ministry id, and any kind without one, name none.
UPDATE "notification" SET "ministry_ids" = CASE
  WHEN "kind" IN (
    'ministry_invitation',
    'availability_opened',
    'availability_reminder',
    'schedule_published',
    'schedule_updated',
    'swap_request',
    'swap_request_answered',
    'swap_request_covered',
    'swap_request_placed',
    'ministry_added',
    'ministry_removed',
    'ministry_leader_level_changed'
  ) AND jsonb_typeof("data" -> 'ministryId') = 'string'
    THEN ARRAY[("data" ->> 'ministryId')::uuid]
  WHEN "kind" IN ('cycle_ready_to_prepare', 'event_changed')
    AND jsonb_typeof("data" -> 'ministries') = 'array'
    THEN COALESCE((
      SELECT array_agg("named"."id" ORDER BY "named"."first")
      FROM (
        SELECT ("listed"."entry" ->> 'id')::uuid AS "id", min("listed"."position") AS "first"
        FROM jsonb_array_elements("data" -> 'ministries') WITH ORDINALITY AS "listed"("entry", "position")
        WHERE jsonb_typeof("listed"."entry" -> 'id') = 'string'
        GROUP BY 1
      ) AS "named"
    ), '{}'::uuid[])
  WHEN "kind" = 'event_cancelled' AND jsonb_typeof("data" -> 'shifts') = 'array'
    THEN COALESCE((
      SELECT array_agg("named"."id" ORDER BY "named"."first")
      FROM (
        SELECT ("listed"."entry" ->> 'ministryId')::uuid AS "id", min("listed"."position") AS "first"
        FROM jsonb_array_elements("data" -> 'shifts') WITH ORDINALITY AS "listed"("entry", "position")
        WHERE jsonb_typeof("listed"."entry" -> 'ministryId') = 'string'
        GROUP BY 1
      ) AS "named"
    ), '{}'::uuid[])
  ELSE '{}'::uuid[]
END;
