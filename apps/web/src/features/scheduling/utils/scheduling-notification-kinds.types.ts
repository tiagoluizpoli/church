import type { getLocale } from '@church/i18n/runtime';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

/** The kinds Scheduling supplies words and links for. */
export type SchedulingNotificationKind =
  | 'availability_opened'
  | 'availability_reminder'
  | 'schedule_published'
  | 'schedule_updated'
  | 'swap_request'
  | 'swap_request_answered'
  | 'swap_request_covered'
  | 'swap_request_placed'
  | 'cycle_ready_to_prepare'
  | 'event_changed'
  | 'event_cancelled';

/** The categories Scheduling's kinds fall in. */
export type SchedulingNotificationCategory =
  | 'schedules'
  | 'availability'
  | 'swaps'
  | 'events';

export interface ScheduleUpdateShift {
  startsAt: string;
  endsAt: string;
  /** An anonymised line puts the Ministry here, or nothing. */
  eventTitle?: string;
  roleName: string;
  sectorName?: string;
}

export interface FormatShiftLineInput {
  shift: ScheduleUpdateShift;
  timeZone: string;
  locale: ReturnType<typeof getLocale>;
}

export interface AvailabilityData {
  ministryName: string;
  cycleName: string;
  cycleStartDate: string;
  cycleEndDate: string;
  shiftCount?: number;
  answerBy?: string;
  deadlinePassed?: boolean;
}

export interface AvailabilityBodyInput {
  data: AvailabilityData;
  isReminder: boolean;
}

export type CycleReadyToPrepareData = Extract<
  GetNotifications200ItemsItem,
  { kind: 'cycle_ready_to_prepare' }
>['data'];

export type EventChangedData = Extract<
  GetNotifications200ItemsItem,
  { kind: 'event_changed' }
>['data'];

export type EventMoveImpact = Extract<
  EventChangedData['change'],
  { kind: 'move' }
>['impacts'][number];

export type ScheduleDestinationData = Pick<
  CycleReadyToPrepareData,
  'cycleId' | 'ministries'
>;

export interface WeekdayOfStartInput {
  start: string;
  timeZone: string;
}

export interface EventCancelledTitleInput {
  eventTitle: string;
  hidden?: boolean;
  eventTimeBlockId?: string;
  start: string;
  timeZone: string;
}

export interface EventWhenInput {
  start: string;
  end: string;
  timeZone: string;
}

export interface MessageLine {
  message?: string;
}
