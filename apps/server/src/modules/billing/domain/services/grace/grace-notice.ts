import { compareCalendarDays } from '@lunalabs/time';
import type { DueGraceStageInput, GraceStage } from './grace-notice.types';

/**
 * The one notice to send about an overdue Bill today, or null (spec #1552,
 * section 6): only the latest one that is due, so an outage skips the older
 * ones; never two about one Bill on one day; never one once its Lock date has
 * come, which is the Lock's to ask (#1809).
 */
export function dueGraceStageOf({
  dates,
  today,
  sent,
}: DueGraceStageInput): GraceStage | null {
  const reached = (day: DueGraceStageInput['today']) =>
    compareCalendarDays({ left: today, right: day }) >= 0;
  const sentDays = [sent.firstNoticeOn, sent.reminderOn, sent.lastNoticeOn];
  if (sentDays.includes(today) || reached(dates.lockOn)) return null;
  if (sent.lastNoticeOn) return null;
  if (reached(dates.lastNoticeOn)) return 'last';
  if (sent.reminderOn) return null;
  if (dates.reminderOn && reached(dates.reminderOn)) return 'reminder';
  if (sent.firstNoticeOn) return null;
  return reached(dates.firstNoticeOn) ? 'first' : null;
}
