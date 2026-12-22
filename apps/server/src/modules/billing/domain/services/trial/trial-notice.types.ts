import type { CalendarDay } from '@lunalabs/time';

export interface DueTrialNoticeInput {
  /** The Trial's last free day. */
  lastDay: CalendarDay;
  /** Today in the Church's time zone. */
  today: CalendarDay;
  /** The notices, by the days before the last day they go out: `billing.trialNoticeDays`. */
  noticeDays: readonly number[];
  /** The notices already sent, as recorded on the Trial. */
  sent: readonly number[];
}
