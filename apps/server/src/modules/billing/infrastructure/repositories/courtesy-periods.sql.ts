import { courtesyPeriod } from '@church/db';
import { parseCalendarDay, parseInstant } from '@lunalabs/time';
import { type AnyColumn, getTableName, sql } from 'drizzle-orm';
import type { CourtesyPeriod } from '../../domain/services/courtesy/courtesy.types';
import type { CourtesyPeriodRow } from './courtesy-periods.sql.types';

/**
 * A column with its table's name: a select from one table writes its columns
 * bare, which inside this subquery would name `courtesy_period`'s own.
 */
const qualified = (column: AnyColumn) =>
  sql`${sql.identifier(getTableName(column.table))}.${sql.identifier(column.name)}`;

/** An instant as `Instant` writes it, whatever the session's time zone. */
const instantText = (column: AnyColumn) =>
  sql`to_char(${qualified(column)} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/**
 * Every Courtesy period of the Church in `churchId`, by start, as one JSON
 * column: a read gets them inside a statement it already makes (spec #1554).
 */
export function courtesyPeriodsColumn(churchId: AnyColumn) {
  return sql<CourtesyPeriodRow[]>`(
    select coalesce(json_agg(json_build_object(
      'id', ${qualified(courtesyPeriod.id)},
      'startedAt', ${instantText(courtesyPeriod.startedAt)},
      'until', ${qualified(courtesyPeriod.until)}::text,
      'endingNoticeSentAt', ${instantText(courtesyPeriod.endingNoticeSentAt)}
    ) order by ${qualified(courtesyPeriod.startedAt)}, ${qualified(courtesyPeriod.id)}), '[]'::json)
    from ${courtesyPeriod}
    where ${qualified(courtesyPeriod.churchId)} = ${qualified(churchId)}
  )`;
}

export function courtesyPeriodsFrom(
  rows: readonly CourtesyPeriodRow[],
): CourtesyPeriod[] {
  return rows.map(({ id, startedAt, until, endingNoticeSentAt }) => ({
    id,
    startedAt: parseInstant({ value: startedAt }),
    until: until === null ? null : parseCalendarDay({ value: until }),
    endingNoticeSentAt:
      endingNoticeSentAt === null
        ? null
        : parseInstant({ value: endingNoticeSentAt }),
  }));
}
