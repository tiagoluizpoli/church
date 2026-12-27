import {
  addCalendarDays,
  addCalendarMonths,
  type CalendarDay,
  compareCalendarDays,
  compareInstants,
  firstOfMonth,
  today,
} from '@lunalabs/time';
import type { ModuleRetentionMarks } from '../../entities/church-module';
import type {
  AddClampedMonthsInput,
  ClockOfInput,
  DayInput,
  DayOfInput,
  DecideRetentionInput,
  LaterByInput,
  LatestDayInput,
  NamedDayInput,
  NextActionInput,
  OnOrAfterInput,
  RetentionAction,
  RetentionClock,
  RetentionDecision,
  RetentionView,
  RetentionViewInput,
  RetentionWarningDayInput,
  SameInstantInput,
} from './retention-rule.types';

/** Days before the deletion day each warning is due, and counts for. */
export const FIRST_WARNING_DAYS = 30;
export const LAST_WARNING_DAYS = 7;

const NO_MARKS: ModuleRetentionMarks = {
  from: null,
  deletionOn: null,
  firstQueuedAt: null,
  lastQueuedAt: null,
  firstWarnedAt: null,
  lastWarnedAt: null,
};

const FIRST_DAY_OF_MONTH = 1;

const dayOfMonth = ({ day }: DayInput): number => Number(day.slice(-2));

/** Nothing is deleted on a 1st: the day moves to the 2nd. */
function offTheFirst({ day }: DayInput): CalendarDay {
  return dayOfMonth({ day }) === FIRST_DAY_OF_MONTH
    ? addCalendarDays({ day, days: 1 })
    : day;
}

/** No warning lands on a 1st: it goes the day before. */
function warningDayOff({ day }: DayInput): CalendarDay {
  return dayOfMonth({ day }) === FIRST_DAY_OF_MONTH
    ? addCalendarDays({ day, days: -1 })
    : day;
}

/** Calendar months later, clamped to the month's last day (29 Feb → 28 Feb). */
function addClampedMonths({ day, months }: AddClampedMonthsInput): CalendarDay {
  const first = addCalendarMonths({ day: firstOfMonth({ day }), months });
  const nextFirst = addCalendarMonths({ day: first, months: 1 });
  const lastDay = dayOfMonth({
    day: addCalendarDays({ day: nextFirst, days: -1 }),
  });
  const wanted = Math.min(dayOfMonth({ day }), lastDay);
  return addCalendarDays({ day: first, days: wanted - 1 });
}

function latestDay({ days }: LatestDayInput): CalendarDay {
  const known = days.filter((day): day is CalendarDay => day !== null);
  return known.reduce((latest, day) =>
    compareCalendarDays({ left: day, right: latest }) > 0 ? day : latest,
  );
}

const isOnOrAfter = ({ day, from }: OnOrAfterInput) =>
  compareCalendarDays({ left: day, right: from }) >= 0;

function dayOf({ instant, timeZone }: DayOfInput): CalendarDay | null {
  return instant && today({ instant, timeZone });
}

/** A day plus some days; null stays null. */
function laterBy({ day, days }: LaterByInput): CalendarDay | null {
  return day && addCalendarDays({ day, days });
}

/** The dates of this time off (decision 1), in the Church's days. */
function clockOf({ record, months, timeZone }: ClockOfInput): RetentionClock {
  const { changedAt, retention } = record;
  const offDay = today({ instant: changedAt, timeZone });
  const periodEnd = addClampedMonths({ day: offDay, months });
  const byPeriod = offTheFirst({ day: periodEnd });
  const forThisTimeOff = retention.from === changedAt ? retention : NO_MARKS;
  const frozen = forThisTimeOff.firstWarnedAt
    ? forThisTimeOff.deletionOn
    : null;
  // A longer period moves the day: the warnings start again for the new one, a
  // queued one that hasn't counted too. The stored day is the period's when
  // the first was queued, never the later one a late warning names.
  const storedDay = forThisTimeOff.deletionOn;
  const dropsMarks =
    storedDay !== null &&
    compareCalendarDays({ left: byPeriod, right: storedDay }) > 0;
  const marks = dropsMarks ? NO_MARKS : forThisTimeOff;
  const deletionOn = (!dropsMarks && frozen) || byPeriod;
  const firstDay = dayOf({ instant: marks.firstWarnedAt, timeZone });
  const lastDay = dayOf({ instant: marks.lastWarnedAt, timeZone });
  const firstCountsTo = laterBy({ day: firstDay, days: FIRST_WARNING_DAYS });
  const lastCountsTo = laterBy({ day: lastDay, days: LAST_WARNING_DAYS });
  const latestBeforeLast = latestDay({ days: [deletionOn, firstCountsTo] });
  const beforeLast = offTheFirst({ day: latestBeforeLast });
  const latestDeletion = latestDay({ days: [beforeLast, lastCountsTo] });
  const deletesFrom = offTheFirst({ day: latestDeletion });
  const firstDue = addCalendarDays({
    day: deletionOn,
    days: -FIRST_WARNING_DAYS,
  });
  const lastDue = addCalendarDays({
    day: beforeLast,
    days: -LAST_WARNING_DAYS,
  });
  return {
    offSince: changedAt,
    deletionOn,
    deletesFrom,
    firstWarningOn: warningDayOff({ day: firstDue }),
    lastWarningOn: warningDayOff({ day: lastDue }),
    marks,
    dropsMarks,
    toldDeletionOn: marks.firstWarnedAt ? deletesFrom : null,
  };
}

/** The day a warning stored today makes the deletion day. */
function namedDay({ from, todayIs, days }: NamedDayInput): CalendarDay {
  const countsTo = addCalendarDays({ day: todayIs, days });
  const latest = latestDay({ days: [from, countsTo] });
  return offTheFirst({ day: latest });
}

/**
 * What is due today. A day missed (the server was down) never puts a warning
 * or the deletion on a 1st: it waits for the 2nd, and a warning sent then
 * names the day counted from the 2nd.
 */
function nextAction({
  clock,
  today: todayIs,
}: NextActionInput): RetentionAction {
  const action = dueAction({ clock, today: todayIs });
  const isFirst = dayOfMonth({ day: todayIs }) === FIRST_DAY_OF_MONTH;
  if (action.step !== 'wait' && isFirst) {
    return { step: 'wait', reason: 'first-of-the-month' };
  }
  return action;
}

function dueAction({
  clock,
  today: todayIs,
}: NextActionInput): RetentionAction {
  const { marks, deletionOn, deletesFrom } = clock;
  if (!marks.firstWarnedAt) {
    if (marks.firstQueuedAt) {
      return { step: 'wait', reason: 'first-warning-not-counted' };
    }
    if (!isOnOrAfter({ day: todayIs, from: clock.firstWarningOn })) {
      return { step: 'wait', reason: 'first-warning-not-due' };
    }
    return {
      step: 'queue-warning',
      warning: 'first',
      deletionOn: namedDay({
        from: deletionOn,
        todayIs,
        days: FIRST_WARNING_DAYS,
      }),
    };
  }
  if (!marks.lastWarnedAt) {
    if (marks.lastQueuedAt) {
      return { step: 'wait', reason: 'last-warning-not-counted' };
    }
    if (!isOnOrAfter({ day: todayIs, from: clock.lastWarningOn })) {
      return { step: 'wait', reason: 'last-warning-not-due' };
    }
    return {
      step: 'queue-warning',
      warning: 'last',
      deletionOn: namedDay({
        from: deletesFrom,
        todayIs,
        days: LAST_WARNING_DAYS,
      }),
    };
  }
  if (!isOnOrAfter({ day: todayIs, from: deletesFrom })) {
    return { step: 'wait', reason: 'day-not-reached' };
  }
  return { step: 'delete' };
}

/**
 * The one rule (spec #1555, decision 3) for one Church's Module at an instant:
 * the reason it is skipped, or its dates and what is due now: a warning to
 * queue, the deletion, or why it waits. The job asks it before the Church lock
 * to pick, and again under it before any write.
 */
export function decideRetention({
  hasShare,
  record,
  months,
  paused,
  timeZone,
  at,
}: DecideRetentionInput): RetentionDecision {
  if (!hasShare) return { status: 'skipped', reason: 'no-retention-share' };
  if (!record) return { status: 'skipped', reason: 'never-turned-on' };
  // Only a Module that is on waits to turn off (the record's check constraint).
  if (record.turningOff) {
    return { status: 'skipped', reason: 'turn-off-waiting' };
  }
  if (record.isOn) return { status: 'skipped', reason: 'on' };
  const { dataDeletedAt, changedAt } = record;
  if (
    dataDeletedAt &&
    compareInstants({ left: dataDeletedAt, right: changedAt }) > 0
  ) {
    return { status: 'skipped', reason: 'already-deleted' };
  }
  const clock = clockOf({ record, months, timeZone });
  const todayIs = today({ instant: at, timeZone });
  const action = nextAction({ clock, today: todayIs });
  return {
    status: 'counting',
    clock,
    next: paused ? { step: 'paused', held: action } : action,
  };
}

const isSameInstant = ({ left, right }: SameInstantInput) =>
  left !== null && compareInstants({ left, right }) === 0;

/**
 * The day a warning delivered at `at` names: the deletion day once its bell is
 * stored then, or the day it already made when it counted before. Null when it
 * must not be delivered: the Module isn't off since `offSince` any more, its
 * data went, or the warning was dropped or queued again since.
 */
export function retentionWarningDay({
  record,
  warning,
  offSince,
  queuedAt,
  months,
  timeZone,
  at,
}: RetentionWarningDayInput): CalendarDay | null {
  const decision = decideRetention({
    // It was queued, so the Module has a retention share.
    hasShare: true,
    record,
    months,
    paused: false,
    timeZone,
    at,
  });
  if (decision.status === 'skipped') return null;
  const { deletionOn, deletesFrom, marks, offSince: offNow } = decision.clock;
  const isFirst = warning === 'first';
  const markedAt = isFirst ? marks.firstQueuedAt : marks.lastQueuedAt;
  if (
    !isSameInstant({ left: offNow, right: offSince }) ||
    !isSameInstant({ left: markedAt, right: queuedAt })
  ) {
    return null;
  }
  const countedAt = isFirst ? marks.firstWarnedAt : marks.lastWarnedAt;
  if (countedAt) return deletesFrom;
  const todayIs = today({ instant: at, timeZone });
  if (!isFirst) {
    return namedDay({ from: deletesFrom, todayIs, days: LAST_WARNING_DAYS });
  }
  // A period made shorter since keeps the day the warning was queued with.
  const from = latestDay({ days: [deletionOn, marks.deletionOn] });
  return namedDay({ from, todayIs, days: FIRST_WARNING_DAYS });
}

/**
 * The day a counting Module's data goes, as today stands. Once the first
 * warning counted, the day it named, as moved since. Before, the day that
 * warning would name if it counted today: the period's, or later when the
 * warning is late, so the data never goes before the day answered.
 */
function deletionDay({ clock, today: todayIs }: NextActionInput): CalendarDay {
  const { marks, deletionOn, deletesFrom } = clock;
  if (marks.firstWarnedAt) return deletesFrom;
  // One already queued may count today, a 1st too; one still to queue waits for the 2nd.
  const countsOn = marks.firstQueuedAt
    ? todayIs
    : offTheFirst({ day: todayIs });
  // A period made shorter since keeps the day the warning was queued with.
  const from = latestDay({ days: [deletionOn, marks.deletionOn] });
  return namedDay({ from, todayIs: countsOn, days: FIRST_WARNING_DAYS });
}

/**
 * What the Modules screen reads of one Module's retention: the period; the day
 * its data goes, while the time off counts; the deletion day the Owner was told
 * once the first warning counted, unless a longer period dropped the warnings;
 * and the day its data went, if it went in this time off. Null for a Module
 * with no retention share, whose data is never counted or deleted, and for one
 * never turned on, which has none.
 */
export function retentionViewOf({
  hasShare,
  record,
  months,
  timeZone,
  at,
}: RetentionViewInput): RetentionView | null {
  if (!hasShare || !record) return null;
  const decision = decideRetention({
    hasShare,
    record,
    months,
    paused: false,
    timeZone,
    at,
  });
  const deletedAt =
    decision.status === 'skipped' && decision.reason === 'already-deleted'
      ? record.dataDeletedAt
      : null;
  const told =
    decision.status === 'counting' && !decision.clock.dropsMarks
      ? decision.clock.toldDeletionOn
      : null;
  const todayIs = today({ instant: at, timeZone });
  return {
    periodMonths: months,
    deletionOn:
      decision.status === 'counting'
        ? deletionDay({ clock: decision.clock, today: todayIs })
        : null,
    toldDeletionOn: told,
    deletedOn: deletedAt ? today({ instant: deletedAt, timeZone }) : null,
  };
}
