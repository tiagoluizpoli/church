import type { getLocale } from '@church/i18n/runtime';

/** The kinds Scheduling supplies words and links for. */
export type SchedulingNotificationKind = 'schedule_published';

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
