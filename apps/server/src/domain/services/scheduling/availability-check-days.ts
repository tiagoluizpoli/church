import {
  type CalendarDay,
  compareCalendarDays,
  compareInstants,
  today,
} from '@church/time';
import type {
  CheckDay,
  CheckDayShiftInput,
  CheckDayState,
  GroupCheckDaysInput,
  GroupedCheckDays,
  ShiftAnswerableInput,
  ShiftEndedInput,
} from './availability-check-days.types';

/** A Shift has ended once its end time is not after now. */
export function hasShiftEnded({ shift, now }: ShiftEndedInput): boolean {
  return compareInstants({ left: shift.endTime, right: now }) <= 0;
}

/**
 * The Volunteer can still change an answer on a Shift that has not ended, in a
 * check that is not read-only, while the Shift is unpublished. After publishing,
 * a not-confirmed check stays answerable for a Shift with an unfilled spot that
 * has not started (CONTEXT.md, AvailabilityCheck).
 */
export function isShiftAnswerable({
  readOnly,
  checkState,
  shift,
  now,
}: ShiftAnswerableInput): boolean {
  if (readOnly || hasShiftEnded({ shift, now })) return false;
  if (!shift.published) return true;
  return checkState === 'pending' && shift.openSpot;
}

/** Groups a check's Shifts by the Church-local day they start on, keeping their order, and counts the days by state. */
export function groupCheckDays<TShift extends CheckDayShiftInput>({
  readOnly,
  checkState,
  shifts,
  now,
  timeZone,
}: GroupCheckDaysInput<TShift>): GroupedCheckDays<TShift> {
  const shiftsByDate = new Map<CalendarDay, CheckDay<TShift>['shifts']>();
  for (const shift of shifts) {
    const date = today({ instant: shift.startTime, timeZone });
    const dayShifts = shiftsByDate.get(date) ?? [];
    dayShifts.push({
      ...shift,
      answerable: isShiftAnswerable({ readOnly, checkState, shift, now }),
    });
    shiftsByDate.set(date, dayShifts);
  }

  const days = [...shiftsByDate]
    .sort(([left], [right]) => compareCalendarDays({ left, right }))
    .map(([date, dayShifts]): CheckDay<TShift> => {
      let state: CheckDayState = 'published';
      if (dayShifts.every((shift) => hasShiftEnded({ shift, now }))) {
        state = 'past';
      } else if (dayShifts.some((shift) => shift.answerable)) {
        state = 'open';
      }
      return { date, state, shifts: dayShifts };
    });

  const countDays = (state: CheckDayState) =>
    days.filter((day) => day.state === state).length;
  return {
    days,
    counts: {
      openDays: countDays('open'),
      pastDays: countDays('past'),
      publishedDays: countDays('published'),
      openShifts: days
        .flatMap((day) => day.shifts)
        .filter((shift) => shift.answerable).length,
    },
  };
}
