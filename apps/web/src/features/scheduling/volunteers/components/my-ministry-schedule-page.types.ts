import type { MinistryScheduleFilters } from '../lib/ministry-schedule-filters.types';
import type { RosterSeat } from './roster-seats.types';
import type { GetMinistrySchedule200 } from '@/infrastructure/api/churchAPI.schemas';

export interface MyMinistrySchedulePageProps {
  ministryId: string;
  cycleId: string;
  /** The Assignment the Volunteer came from; the way back returns there. */
  fromAssignmentId?: string;
  filters?: MinistryScheduleFilters;
  onFiltersChange?: (filters: MinistryScheduleFilters) => void;
}

export type ScheduleEvent = GetMinistrySchedule200['events'][number];

export type ScheduleRow = ScheduleEvent['rows'][number];

export type ScheduleCounts = GetMinistrySchedule200['counts'];

export interface WhenInput {
  start: string;
  end: string;
  timeZone: string;
}

export interface RoleLine {
  roleName: string;
  /** A null name: a Person who deleted their account (spec #1545). */
  people: RosterSeat[];
  openCount: number;
}

export interface SectorGroup {
  sectorName: string;
  roles: RoleLine[];
}

export interface ShiftGroup {
  shiftId: string;
  label: string | null;
  start: string;
  end: string;
  cancelled: boolean;
  /** The caller's own Assignment in this Shift, if any. */
  yourAssignmentId: string | null;
  sectors: SectorGroup[];
}

/** One Event as the page shows it: its Shifts grouped, and what it means for the caller. */
export interface EventView {
  event: ScheduleEvent;
  shifts: ShiftGroup[];
  dayLabel: string;
  past: boolean;
  yours: boolean;
  /** Nobody holds a place yet. */
  unstaffed: boolean;
  openCount: number;
  /** The first date still ahead. */
  next: boolean;
}

export interface TimeZoneProps {
  timeZone: string;
}

export interface EventCardProps extends TimeZoneProps {
  view: EventView;
  /** The Assignment the Volunteer came from; its Shift links back there. */
  fromAssignmentId?: string;
}

export interface ShiftBlockProps extends TimeZoneProps {
  shift: ShiftGroup;
  /** Name the Shift by its time: only when the Event has more than one. */
  showTime: boolean;
  eventCancelled: boolean;
  fromAssignmentId?: string;
}

export interface ScheduleCountsProps {
  counts: ScheduleCounts;
}
