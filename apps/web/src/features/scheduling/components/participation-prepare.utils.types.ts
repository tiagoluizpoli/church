import type { TimeOfDay } from '@lunalabs/time';
import type { GetCycleParticipation200EventsItem } from '@/infrastructure/api/churchAPI.schemas';

export type PrepareFetchErrorKind = 'forbidden' | 'retryable';

export interface ClassifyPrepareFetchErrorInput {
  error: unknown;
}

export interface ToScheduleKeyInput {
  ministryId: string;
  cycleId: string;
}

export interface MinistryPrepareSummaryRow {
  ministryId: string;
  ministryName: string;
  eventCount: number;
  eventTimeBlockCount: number;
}

export interface BuildMinistryPrepareSummaryInput {
  ministries: { id: string; name: string }[];
  openCycleIds: string[];
  eventsByMinistryId: Record<string, { cycleId: string }[] | undefined>;
  eventTimeBlockCountByMinistryAndCycle: Record<string, number>;
}

export type IsoDateString = string;

export interface BuildEventTimeBlockDayMarkersInput {
  events: GetCycleParticipation200EventsItem[];
  timeZone: string;
}

export type TimeWindowMode = 'starts' | 'ends' | 'within';

/** A single [start, end] local-time-of-day window (`HH:mm` strings),
 * applied per `mode`: `'starts'` keeps time blocks whose start time falls in the
 * window, `'ends'` keeps time blocks whose end time falls in the window, and
 * `'within'` keeps time blocks whose entire span (start AND end) falls inside the
 * window. Either bound may be omitted to leave that side open-ended. */
export interface TimeWindowFilter {
  mode: TimeWindowMode;
  start?: TimeOfDay;
  end?: TimeOfDay;
}

export interface BlockTitleInput {
  eventTitle: string;
  label?: string | null;
  /** The block's church-local start, `HH:mm`. */
  startTime: string;
}

export type CoverageTone = 'neutral' | 'low' | 'short';

export interface CoverageToneInput {
  available: number;
  needed: number;
  /** Asked volunteers who have not answered yet. */
  pending: number;
  /** Answers can no longer change coverage: the deadline passed or the
   * Schedule is being assigned. */
  answersClosed: boolean;
}
