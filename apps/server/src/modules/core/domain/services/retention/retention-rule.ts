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
  DecideRetentionInput,
  LatestDayInput,
  NamedDayInput,
  NextActionInput,
  OnOrAfterInput,
  RetentionAction,
  RetentionClock,
  RetentionDecision,
  RetentionView,
  RetentionViewInput,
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

/** The dates of this time off (decision 1), in the Church's days. */
function clockOf({ record, months, timeZone }: ClockOfInput): RetentionClock {
  const { changedAt, retention } = record;
  const dayOf = (instant: ModuleRetentionMarks['firstWarnedAt']) =>
    instant && today({ instant, timeZone });
  const offDay = today({ instant: changedAt, timeZone });
  const byPeriod = offTheFirst({
    day: addClampedMonths({ day: offDay, months }),
  });
  const forThisTimeOff = retention.from === changedAt ? retention : NO_MARKS;
  const frozen = forThisTimeOff.firstWarnedAt
    ? forThisTimeOff.deletionOn
    : null;
  // A longer period moves the day: the warnings start again for the new one.
  const dropsMarks =
    frozen !== null &&
    compareCalendarDays({ left: byPeriod, right: frozen }) > 0;
  const marks = dropsMarks ? NO_MARKS : forThisTimeOff;
  const deletionOn = (!dropsMarks && frozen) || byPeriod;
  const firstDay = dayOf(marks.firstWarnedAt);
  const lastDay = dayOf(marks.lastWarnedAt);
  const afterFirst = (days: number) =>
    firstDay && addCalendarDays({ day: firstDay, days });
  const beforeLast = offTheFirst({
    day: latestDay({ days: [deletionOn, afterFirst(FIRST_WARNING_DAYS)] }),
  });
  const deletesFrom = offTheFirst({
    day: latestDay({
      days: [
        beforeLast,
        lastDay && addCalendarDays({ day: lastDay, days: LAST_WARNING_DAYS }),
      ],
    }),
  });
  return {
    offSince: changedAt,
    deletionOn,
    deletesFrom,
    firstWarningOn: warningDayOff({
      day: addCalendarDays({ day: deletionOn, days: -FIRST_WARNING_DAYS }),
    }),
    lastWarningOn: warningDayOff({
      day: addCalendarDays({ day: beforeLast, days: -LAST_WARNING_DAYS }),
    }),
    marks,
    dropsMarks,
    toldDeletionOn: marks.firstWarnedAt ? deletesFrom : null,
  };
}

/** The day a warning stored today makes the deletion day. */
function namedDay({ from, todayIs, days }: NamedDayInput): CalendarDay {
  return offTheFirst({
    day: latestDay({ days: [from, addCalendarDays({ day: todayIs, days })] }),
  });
}

function nextAction({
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
  const action = nextAction({ clock, today: today({ instant: at, timeZone }) });
  return {
    status: 'counting',
    clock,
    next: paused ? { step: 'paused', held: action } : action,
  };
}

/**
 * What the Modules screen reads of one Module's retention: the period; the
 * deletion day once the first warning counted, unless a longer period dropped
 * the warnings; and the day its data went, if it went in this time off.
 */
export function retentionViewOf({
  record,
  months,
  timeZone,
  at,
}: RetentionViewInput): RetentionView {
  const decision = decideRetention({
    hasShare: true,
    record,
    months,
    paused: false,
    timeZone,
    at,
  });
  const deletedAt =
    decision.status === 'skipped' && decision.reason === 'already-deleted'
      ? record?.dataDeletedAt
      : null;
  const told =
    decision.status === 'counting' && !decision.clock.dropsMarks
      ? decision.clock.toldDeletionOn
      : null;
  return {
    periodMonths: months,
    toldDeletionOn: told,
    deletedOn: deletedAt ? today({ instant: deletedAt, timeZone }) : null,
  };
}
