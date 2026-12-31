import type { CalendarDay } from '@lunalabs/time';
import type { GetAvailabilityCheck200DaysItemShiftsItem } from '@/infrastructure/api/churchAPI.schemas';

export type CheckShift = GetAvailabilityCheck200DaysItemShiftsItem;

export interface UnavailableShiftDraft {
  markedShiftIds: Set<string>;
  wholeDayDates: Set<string>;
}

export interface CreateInitialUnavailableShiftDraftInput {
  shifts: CheckShift[];
  timeZone: string;
}

export interface ToggleShiftUnavailableInput {
  draft: UnavailableShiftDraft;
  shifts: CheckShift[];
  shiftId: string;
  timeZone: string;
}

export interface ToggleWholeDayUnavailableInput {
  draft: UnavailableShiftDraft;
  shifts: CheckShift[];
  date: CalendarDay;
  timeZone: string;
}

export interface BuildUnavailableShiftsBodyInput {
  draft: UnavailableShiftDraft;
}

export interface ShiftsOnDateInput {
  shifts: CheckShift[];
  date: CalendarDay;
  timeZone: string;
}

export interface IsWholeDateMarkedInput {
  shifts: CheckShift[];
  date: CalendarDay;
  markedShiftIds: Set<string>;
  timeZone: string;
}

export interface GetShiftDateInput {
  shift: CheckShift;
  timeZone: string;
}
