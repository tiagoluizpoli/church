import type { Locale } from '@lunalabs/time';
import type { CycleBuilderEventSummary } from '../../hooks/use-cycle-builder';

export interface ChurchDayOfInput {
  /** A CalendarDay (`yyyy-MM-dd`) or an Instant ISO string. */
  value: string;
  timeZone: string;
}

export type DateMode = 'event_dates' | 'all_cycle_dates';

export type DateSpanMode = 'starts' | 'ends' | 'within';

export interface DateLabelInput {
  /** A CalendarDay, or a raw value `churchDayOf` can resolve to one. */
  day: string;
  locale: Locale;
}

export interface TimeLabelInput {
  instant: string;
  timeZone: string;
}

export interface EventDayKeysInput {
  event: CycleBuilderEventSummary;
  timeZone: string;
}

export interface DeriveEventDatesInput {
  events: CycleBuilderEventSummary[];
  timeZone: string;
}

export interface EventTimeBlocksOnDayInput {
  event: CycleBuilderEventSummary;
  day: string;
  timeZone: string;
}

export interface EventOccursOnDayInput {
  event: CycleBuilderEventSummary;
  day: string;
  timeZone: string;
}

export interface EnumerateDatesInput {
  startDate: string;
  endDate: string;
}

export interface IsDateWithinRangeInput {
  date: string;
  rangeStart: string;
  rangeEnd: string;
}

export interface EventMatchesDateSpanInput {
  event: CycleBuilderEventSummary;
  mode: DateSpanMode;
  rangeStart: string;
  rangeEnd: string;
  timeZone: string;
}

export interface WeekdayForDayKeyInput {
  day: string;
}

export interface WeekdayLongNameInput {
  /** 0 (Sunday) … 6 (Saturday), as returned by `weekdayForDayKey`. */
  weekday: number;
  locale: Locale;
}

export interface LastServedMillisInput {
  lastServedAt: string | undefined;
}
