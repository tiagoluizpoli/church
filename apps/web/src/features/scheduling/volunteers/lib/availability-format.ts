import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { formatCalendarDayWithWeekday, parseCalendarDay } from '@lunalabs/time';
import type { CheckShift } from './unavailable-shifts.types';
import {
  dayOf,
  formatInstantRangeOf,
  formatTimeOf,
} from '@/shared/utils/church-time';

export interface FormatShiftTimesInput {
  shift: CheckShift;
  timeZone: string;
}

/** `10:30 – 12:30` under its day heading; the full range only when it crosses midnight. */
export function formatShiftTimes({
  shift,
  timeZone,
}: FormatShiftTimesInput): string {
  const start = shift.startTime;
  const end = shift.endTime;
  return dayOf({ value: start, timeZone }) === dayOf({ value: end, timeZone })
    ? `${formatTimeOf({ value: start, timeZone })} – ${formatTimeOf({ value: end, timeZone })}`
    : formatInstantRangeOf({ start, end, timeZone });
}

/** "Domingo, 22/11/2026" for a day the server sends. */
export function formatCheckDay(date: string): string {
  return formatCalendarDayWithWeekday({
    day: parseCalendarDay({ value: date }),
    locale: getLocale(),
  });
}

/** "Faltam 8 dias" style countdown to the answer deadline. */
export function formatDeadlineCountdown(daysLeft: number): string {
  if (daysLeft === 0) return m.availability_detail_due_today();
  if (daysLeft === 1) return m.availability_detail_due_in_one();
  return m.availability_detail_due_in({ days: daysLeft });
}
