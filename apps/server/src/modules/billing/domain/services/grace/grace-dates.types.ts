import type { CalendarDay } from '@lunalabs/time';
import type { GraceTimelineStart } from './overdue.types';

/** What already went out on the timeline, in the Church's days. */
export interface SentGraceNotices {
  /** The day the last notice arrived; null before it did. */
  lastNoticeOn: CalendarDay | null;
  /** The Lock date that last notice named; null before it was queued. */
  namedLockOn: CalendarDay | null;
}

/** The last notice as it was queued, and as its bells arrived. */
export interface ArrivedLastNoticeInput {
  /** The day it was queued; null before it was. */
  queuedOn: CalendarDay | null;
  /** The Lock date it was queued with. */
  namedLockOn: CalendarDay | null;
  /** The Lock date its arrived bells name; null while none arrived. */
  arrivedLockOn: CalendarDay | null;
}

export interface GraceDatesInput {
  start: GraceTimelineStart;
  /** The Grace Period in effect, in days. */
  graceDays: number;
  /** Today in the Church's time zone. */
  today: CalendarDay;
  sent: SentGraceNotices;
}

/** An overdue Bill's ruler, every date in the Church's time zone. */
export interface GraceDates {
  /** The day it became overdue. */
  firstNoticeOn: CalendarDay;
  /** D+7; null when it would not fall before the last notice. */
  reminderOn: CalendarDay | null;
  lastNoticeOn: CalendarDay;
  /** Locked from its 00:00. */
  lockOn: CalendarDay;
}
