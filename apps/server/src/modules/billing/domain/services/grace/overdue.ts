import {
  addCalendarDays,
  type CalendarDay,
  compareCalendarDays,
  today as dayOf,
} from '@lunalabs/time';
import {
  addBusinessDays,
  businessDayOnOrAfter,
} from '../calendar/business-days';
import type {
  GraceTimelineStart,
  GraceTimelineStartInput,
  IsOverdueInput,
  OverdueBillFacts,
  OverdueFromInput,
  UnpaidBillFactsOfInput,
} from './overdue.types';

/**
 * The business days a payment made on the last on-time day may take to reach
 * us (O1). Not proven yet: it comes from Asaas's help pages, to be confirmed
 * with the first real boletos.
 */
export const ON_TIME_CLEARING_BUSINESS_DAYS = 2;

/**
 * The latest of its due day, the day its first charge was created (nobody
 * could pay it before; only for a payer it had by its due day) the day we
 * learnt it was reopened (O2) and the day billing came back on (#1912). The
 * due day wins a tie. Null for a Bill that is
 * never overdue: not unpaid, its Church deleted, or a payer it had by its due
 * day still without a charge.
 */
export function graceTimelineStartOf({
  bill,
}: GraceTimelineStartInput): GraceTimelineStart | null {
  const {
    status,
    hasChurch,
    dueOn,
    hadPayerOnDueDay,
    firstChargeOn,
    reopenedOn,
    billingBackOn,
  } = bill;
  if (status !== 'unpaid' || !hasChurch) return null;
  if (hadPayerOnDueDay && firstChargeOn === null) return null;
  let startsOn = dueOn;
  const laterStarts = [
    hadPayerOnDueDay ? firstChargeOn : null,
    reopenedOn,
    billingBackOn,
  ];
  for (const day of laterStarts) {
    if (day && compareCalendarDays({ left: day, right: startsOn }) > 0) {
      startsOn = day;
    }
  }
  // The start moves only to a later day, so the due day wins a tie with the reopen.
  return {
    startsOn,
    isReopened: startsOn === reopenedOn && startsOn !== dueOn,
  };
}

/**
 * The first overdue day, from its 00:00 in the Church's time zone. The last
 * on-time day is the start, moved to Monday off a weekend; the Bill is late
 * the day after the clearing time's last business day. A reopened Bill has no
 * clearing window.
 */
export function overdueFromOf({ start }: OverdueFromInput): CalendarDay {
  const { startsOn, isReopened } = start;
  if (isReopened) return startsOn;
  const lastOnTime = businessDayOnOrAfter({ day: startsOn });
  const lastClearingDay = addBusinessDays({
    day: lastOnTime,
    count: ON_TIME_CLEARING_BUSINESS_DAYS,
  });
  return addCalendarDays({ day: lastClearingDay, days: 1 });
}

/** The one overdue rule: the badge, alerts, notices and turn-on refusal ask it. */
export function isOverdue({ bill, today }: IsOverdueInput): boolean {
  const start = graceTimelineStartOf({ bill });
  if (!start) return false;
  const from = overdueFromOf({ start });
  return compareCalendarDays({ left: today, right: from }) >= 0;
}

/** A Church's unpaid Bill as the overdue rule reads it, its instants made the Church's days. */
export function unpaidBillFactsOf({
  bill,
  timeZone,
  backOnAt,
}: UnpaidBillFactsOfInput): OverdueBillFacts {
  const { firstChargeAt, backToUnpaidAt, payerAttachedAt } = bill;
  const attachedOn =
    payerAttachedAt && dayOf({ instant: payerAttachedAt, timeZone });
  return {
    status: 'unpaid',
    hasChurch: true,
    dueOn: bill.dueOn,
    hadPayerOnDueDay:
      bill.hasPayer &&
      (attachedOn === null ||
        compareCalendarDays({ left: attachedOn, right: bill.dueOn }) <= 0),
    firstChargeOn: firstChargeAt && dayOf({ instant: firstChargeAt, timeZone }),
    reopenedOn: backToUnpaidAt && dayOf({ instant: backToUnpaidAt, timeZone }),
    billingBackOn: backOnAt && dayOf({ instant: backOnAt, timeZone }),
  };
}
