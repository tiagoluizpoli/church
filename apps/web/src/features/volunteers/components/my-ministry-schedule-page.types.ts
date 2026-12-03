import type { GetMinistrySchedule200 } from '@/infrastructure/api/churchAPI.schemas';

export interface MyMinistrySchedulePageProps {
  ministryId: string;
  cycleId: string;
  /** The Assignment the Volunteer came from; the way back returns there. */
  fromAssignmentId?: string;
}

export type ScheduleEvent = GetMinistrySchedule200['events'][number];

export type ScheduleRow = ScheduleEvent['rows'][number];

export interface WhenInput {
  start: string;
  end: string;
  timeZone: string;
}

export interface PlaceGroup {
  sectorName: string;
  roleName: string;
  people: { name: string; isYou: boolean }[];
  openCount: number;
}

export interface ShiftGroup {
  shiftId: string;
  label: string | null;
  start: string;
  end: string;
  cancelled: boolean;
  places: PlaceGroup[];
}

export interface TimeZoneProps {
  timeZone: string;
}

export interface YourShiftsProps extends TimeZoneProps {
  events: ScheduleEvent[];
}

export interface PlaceLineProps {
  place: PlaceGroup;
}

export interface EventSectionProps extends TimeZoneProps {
  event: ScheduleEvent;
}
