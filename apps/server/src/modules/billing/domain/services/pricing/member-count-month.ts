import {
  type CalendarDay,
  compareInstants,
  firstOfMonth,
  today,
} from '@lunalabs/time';
import type {
  IsMemberCountDueInput,
  MemberCountMonthOfInput,
} from './member-count-month.types';

/** The month a count at `at` belongs to: its 1st, in the Church's time zone. */
export function memberCountMonthOf({
  at,
  timeZone,
}: MemberCountMonthOfInput): CalendarDay {
  const day = today({ instant: at, timeZone });
  return firstOfMonth({ day });
}

/**
 * The first count in a Church's month happens whatever changed; a later one
 * only after a member joined. A departure can never raise the highest.
 */
export function isMemberCountDue({
  at,
  timeZone,
  lastCount,
  newestMemberAt,
}: IsMemberCountDueInput): boolean {
  const month = memberCountMonthOf({ at, timeZone });
  if (lastCount?.month !== month) return true;
  if (newestMemberAt === null) return false;
  const { countedAt } = lastCount;
  return compareInstants({ left: newestMemberAt, right: countedAt }) > 0;
}
