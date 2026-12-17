import { ministry, templateTimeBlock, usualSetup } from '@church/db';
import { and, eq, exists, type SQL, sql } from 'drizzle-orm';
import type { SchedulingMinistryReviewInput } from './ministry-needs-review.sql.types';
import type {
  MinistryNeedsReviewInput,
  MinistryReviewAnswer,
  MinistryRowCondition,
} from '@/modules/core/domain/contracts/infrastructure/ministry-review-answer';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

/** Wall-clock minutes forward from the block's start; an earlier time is next day. */
function offsetFromBlockStart(time: SQL): SQL {
  const minutes = (value: SQL) =>
    sql`(extract(hour from ${value})::int * ${sql.raw(`${MINUTES_PER_HOUR}`)} + extract(minute from ${value})::int)`;
  const delta = sql`${minutes(time)} - ${minutes(sql`${templateTimeBlock.startTime}`)}`;
  const day = sql.raw(`${MINUTES_PER_DAY}`);
  return sql`((${delta} + ${day}) % ${day})`;
}

/**
 * A manual split with a span that is empty or reversed, starts before the
 * previous one ends (or before the block), or ends after the block.
 */
function splitOverflowsBlock(): SQL {
  const start = offsetFromBlockStart(sql`(span.value ->> 'startTime')::time`);
  const end = offsetFromBlockStart(sql`(span.value ->> 'endTime')::time`);
  const blockEnd = offsetFromBlockStart(sql`${templateTimeBlock.endTime}`);
  return sql`exists (
    select 1
    from (
      select
        ${start} as starts,
        ${end} as ends,
        lag(${end}, 1, 0) over (order by span.position) as previous_end
      from jsonb_array_elements(${usualSetup.shiftSplit} -> 'spans')
        with ordinality as span(value, position)
    ) as spans
    where spans.ends <= spans.starts
      or spans.starts < spans.previous_end
      or spans.ends > ${blockEnd}
  )`;
}

/**
 * Scheduling's answer: whether the outer query's `ministry` row has a Usual
 * setup block needing review, `usualSetupNeedsReview` of the domain answered
 * in SQL. The two must change together.
 */
export class SchedulingMinistryReview implements MinistryReviewAnswer {
  constructor({ db }: SchedulingMinistryReviewInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  needsReview({ churchId }: MinistryNeedsReviewInput): MinistryRowCondition {
    const condition = exists(
      this.db
        .select({ one: sql`1` })
        .from(usualSetup)
        .innerJoin(
          templateTimeBlock,
          and(
            eq(templateTimeBlock.id, usualSetup.sourceTemplateTimeBlockId),
            eq(templateTimeBlock.churchId, churchId),
          ),
        )
        .where(
          and(
            // A staffing row exists only for a served block.
            eq(usualSetup.ministryId, ministry.id),
            eq(usualSetup.churchId, churchId),
            sql`${usualSetup.shiftSplit} ->> 'kind' = 'manual'`,
            splitOverflowsBlock(),
          ),
        ),
    );
    return condition as unknown as MinistryRowCondition;
  }
}
