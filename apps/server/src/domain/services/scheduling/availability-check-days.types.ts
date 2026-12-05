import type { CalendarDay, Instant } from '@church/time';
import type { AvailabilityCheckState } from '../../entities/availability-check';

export interface CheckDayShiftInput {
  published: boolean;
  /** Has an unfilled spot and has not started (the shared open-spot read). */
  openSpot: boolean;
  startTime: Instant;
  endTime: Instant;
}

export interface ShiftAnswerableInput {
  readOnly: boolean;
  checkState: AvailabilityCheckState;
  shift: CheckDayShiftInput;
  now: Instant;
}

export interface ShiftEndedInput {
  shift: CheckDayShiftInput;
  now: Instant;
}

export type CheckDayState = 'open' | 'past' | 'published';

export interface CheckDay<TShift> {
  date: CalendarDay;
  state: CheckDayState;
  shifts: (TShift & { answerable: boolean })[];
}

export interface CheckDayCounts {
  openDays: number;
  pastDays: number;
  publishedDays: number;
  openShifts: number;
}

export interface GroupCheckDaysInput<TShift extends CheckDayShiftInput> {
  readOnly: boolean;
  checkState: AvailabilityCheckState;
  shifts: TShift[];
  now: Instant;
  timeZone: string;
}

export interface GroupedCheckDays<TShift> {
  days: CheckDay<TShift>[];
  counts: CheckDayCounts;
}
