import {
  addCalendarDays,
  addCalendarMonths,
  type CalendarDay,
  calendarDayBounds,
  compareInstants,
  firstOfMonth,
  today,
} from '@lunalabs/time';
import type {
  CourtesyDayInput,
  CourtesyInForceAtInput,
  CourtesyPeriod,
  GetsBillInput,
  TrialUsedByCourtesy,
  TrialUsedByCourtesyInput,
} from './courtesy.types';

/** A Courtesy's end is set at least this many days ahead, and announced as many days before it. */
export const COURTESY_NOTICE_DAYS = 30;

/**
 * The period in force at `at`, or null: started at or before it, and open-ended
 * or `at` before the start of the day after its last day.
 */
export function courtesyInForceAt({
  periods,
  at,
  timeZone,
}: CourtesyInForceAtInput): CourtesyPeriod | null {
  return (
    periods.find(({ startedAt, until }) => {
      if (compareInstants({ left: startedAt, right: at }) > 0) return false;
      if (until === null) return true;
      const { start: endsAt } = calendarDayBounds({
        day: addCalendarDays({ day: until, days: 1 }),
        timeZone,
      });
      return compareInstants({ left: at, right: endsAt }) < 0;
    }) ?? null
  );
}

/**
 * The one question (spec #1554, section 4): does this Church get a Bill for
 * this month? No when a Courtesy is in force at the month's first instant in
 * its time zone. Issuing, the next-Bill calculation and the notices ask it;
 * nothing else decides a free month.
 */
export function getsBill({ periods, month, timeZone }: GetsBillInput): boolean {
  const { start } = calendarDayBounds({ day: month, timeZone });
  return courtesyInForceAt({ periods, at: start, timeZone }) === null;
}

/** The earliest end a change made on `day` may set. */
export function earliestCourtesyEnd({ day }: CourtesyDayInput): CalendarDay {
  return addCalendarDays({ day, days: COURTESY_NOTICE_DAYS });
}

/** The 1st the Bills come back on, for a Courtesy whose last day is `day`. */
export function firstBillAfterCourtesy({ day }: CourtesyDayInput): CalendarDay {
  return addCalendarMonths({ day: firstOfMonth({ day }), months: 1 });
}

/**
 * Whether a Courtesy in force at `at` still waits for its ending notice: the
 * Member Range notices and the Billing Profile alert wait with it.
 */
export function waitsForEndingNotice(input: CourtesyInForceAtInput): boolean {
  const period = courtesyInForceAt(input);
  return period !== null && period.endingNoticeSentAt === null;
}

/**
 * A paid Module first turned on during a Courtesy gets no Trial: it is
 * recorded as used, costing money from the turn-on's day (P2, spec #1554).
 */
export function trialUsedByCourtesy({
  at,
  timeZone,
}: TrialUsedByCourtesyInput): TrialUsedByCourtesy {
  const chargeableFrom = today({ instant: at, timeZone });
  return {
    lastDay: addCalendarDays({ day: chargeableFrom, days: -1 }),
    chargeableFrom,
  };
}
