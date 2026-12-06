import type { getLocale } from '@church/i18n/runtime';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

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

/** Which of the three coloured labels a detail line carries, if any. */
export type NotificationDetailLabel = 'added' | 'removed' | 'changed';

export interface NotificationDetailLine {
  /** Which coloured label the line carries: what happened to it. */
  change?: NotificationDetailLabel;
  text: string;
}

export interface NotificationWords {
  title: string;
  /** One line under the title; the bell and Home clamp it to two. */
  summary: string;
  /** The full text, one line per Shift or change. */
  details: NotificationDetailLine[];
  /** A reason or message someone wrote, as its own line. */
  message?: string;
  /** Set only for a kind this build does not know. */
  unknownKind?: true;
}

export interface RenderedNotification extends NotificationWords {
  /** The fixed verb for a kind that needs the person; never says it is done. */
  action?: string;
}

export type MinistryAddedData = Extract<
  GetNotifications200ItemsItem,
  { kind: 'ministry_added' }
>['data'];

export type MinistryInvitationData = Extract<
  GetNotifications200ItemsItem,
  { kind: 'ministry_invitation' }
>['data'];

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
