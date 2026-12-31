import type { CalendarDay } from '@lunalabs/time';
import type { GraceDates } from './grace-dates.types';
import type { OVERDUE_NOTICE_STAGES } from '@/modules/billing/domain/billing-notification-kinds';

/** A Bill's three Grace Period notices, in the order they go. */
export type GraceStage = (typeof OVERDUE_NOTICE_STAGES)[number];

/** The days, in the Church's time zone, each notice of the timeline went out. */
export interface SentGraceDays {
  firstNoticeOn: CalendarDay | null;
  reminderOn: CalendarDay | null;
  lastNoticeOn: CalendarDay | null;
}

export interface DueGraceStageInput {
  /** The timeline's dates today, from graceDatesOf. */
  dates: GraceDates;
  /** Today in the Church's time zone. */
  today: CalendarDay;
  sent: SentGraceDays;
}
