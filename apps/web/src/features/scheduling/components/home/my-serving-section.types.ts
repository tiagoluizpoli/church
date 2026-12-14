import type { CalendarDay } from '@lunalabs/time';
import type { ReactNode, RefObject } from 'react';
import type { HomeDashboard } from '@/features/scheduling/utils/home-dashboard-cache';
import type { ListAvailabilityChecks200ChecksItem } from '@/infrastructure/api/churchAPI.schemas';
import type { PriorityCandidate } from '@/shared/components/home-priority.types';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';

export interface ShiftLinkInput {
  assignmentId: string;
  /** The title to morph when it is not inside the link itself. */
  titleRef?: RefObject<HTMLElement | null>;
}

export interface LongRangeInput {
  start: string;
  end: string;
  timeZone: string;
}

export interface CheckDeadlineProps {
  check: ListAvailabilityChecks200ChecksItem;
  churchDay: CalendarDay;
}

export interface UpcomingRowsInput {
  data: HomeDashboard | undefined;
  timeZone: string;
}

export interface WeekLabelInput {
  day: CalendarDay;
  churchDay: CalendarDay;
}

export interface AgendaDay {
  day: CalendarDay;
  shifts: UpcomingShift[];
}

export interface AgendaWeek {
  label: string;
  days: AgendaDay[];
}

export interface DateTileProps {
  day: CalendarDay;
  size?: 'small' | 'large' | 'hero';
}

export interface ShiftLiveStatusProps {
  startTime: string;
  endTime: string;
  timeZone: string;
  /** Centred, ring above its words: the narrow ticket stub. */
  stacked?: boolean;
}

export interface DeadlineCountdownProps {
  daysLeft: number;
}

export interface NextShiftTeamProps extends HomeSectionProps {
  assignmentId: string;
}

export interface RoleLineInput {
  ministryName: string;
  sectorName: string;
  roleName: string;
}

export interface SameDayInput {
  data: HomeDashboard | undefined;
  timeZone: string;
}

export type UpcomingShift = HomeDashboard['upcomingAssignments'][number];

export interface PendingChecksWidgetProps extends HomeSectionProps {
  /** A check already asked for elsewhere on Home (the Priority line). */
  excludeCheckId?: string;
}

export interface ServingActionsProps extends HomeSectionProps {
  /** Home's priority when it is the caller's own availability request: its card comes first and the list leaves it out. */
  priority?: PriorityCandidate;
  /** Core's "O que mudou", under the requests. */
  updates: ReactNode;
}

export interface DurationProps {
  minutes: number;
  /** Smaller numbers for the narrow ticket stub. */
  compact?: boolean;
}

export interface ServingStatsProps {
  data: HomeDashboard;
  timeZone: string;
}

/** One chart column: shifts served that month and those already scheduled in it. */
export interface ServingMonth {
  /** `YYYY-MM`. */
  key: string;
  servedShifts: MonthShift[];
  scheduled: MonthShift[];
}

/** One day of a month's column: its shifts, served or still ahead. */
export interface MonthDay {
  kind: 'served' | 'scheduled';
  day: CalendarDay;
  shifts: MonthShift[];
}

export interface MonthDaysInput {
  month: ServingMonth;
  timeZone: string;
}

/** A shift as the month detail lists it. */
export type MonthShift =
  HomeDashboard['servingHistory'][number]['shifts'][number];

export interface KindLook {
  Icon: import('lucide-react').LucideIcon;
  tone: 'time' | 'serve' | 'agenda' | 'notice' | 'answer';
}
