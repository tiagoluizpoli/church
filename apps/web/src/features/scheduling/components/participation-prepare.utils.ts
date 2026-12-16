import { isAxiosError } from 'axios';
import type {
  BlockTitleInput,
  BuildEventTimeBlockDayMarkersInput,
  BuildMinistryPrepareSummaryInput,
  ClassifyPrepareFetchErrorInput,
  CoverageTone,
  CoverageToneInput,
  IsoDateString,
  MinistryPrepareSummaryRow,
  PrepareFetchErrorKind,
  TimeWindowFilter,
  ToScheduleKeyInput,
} from './participation-prepare.utils.types';
import { dayOf } from '@/shared/utils/church-time';
import { toCycleDayKey } from '@/shared/utils/date';

export type {
  BlockTitleInput,
  BuildEventTimeBlockDayMarkersInput,
  BuildMinistryPrepareSummaryInput,
  ClassifyPrepareFetchErrorInput,
  CoverageTone,
  CoverageToneInput,
  IsoDateString,
  MinistryPrepareSummaryRow,
  PrepareFetchErrorKind,
  TimeWindowFilter,
  TimeWindowMode,
  ToScheduleKeyInput,
} from './participation-prepare.utils.types';

/** Classifies a prepare-route data-fetch failure into the two UI states
 * the routes render (test-master Class 4/5): a 403 is a permission-denied
 * state, everything else (network error, 5xx, unknown) is retryable. */
export function classifyPrepareFetchError({
  error,
}: ClassifyPrepareFetchErrorInput): PrepareFetchErrorKind {
  if (isAxiosError(error) && error.response?.status === 403) {
    return 'forbidden';
  }
  return 'retryable';
}

/** Calendar day of a date-only value, such as a cycle bound.
 *
 * Only for values that name a day rather than a moment. Time block and shift
 * timestamps are real church-local wall-clock instants (a 9am time block is stored as
 * `12:00Z` in UTC-3), so slicing their UTC prefix reports the wrong day for
 * anything served late enough to cross UTC midnight — use `dayOf` (church
 * timezone) for those. */
export function toCalendarDateString(value: string): IsoDateString {
  return toCycleDayKey(value);
}

export function toScheduleKey({
  ministryId,
  cycleId,
}: ToScheduleKeyInput): string {
  return `${ministryId}:${cycleId}`;
}

/** Aggregates per-ministry event/time block counts for the ministry-list landing
 * page. Pure function over already-fetched data: the caller fetches the
 * Ministries, the sent Cycles, each Ministry's Events and its participation
 * per sent Cycle (research.md R10). "Cycle set" = union of every cycle
 * currently in `sent` state, not a single "most recent" cycle. */
export function buildMinistryPrepareSummary({
  ministries,
  sentCycleIds,
  eventsByMinistryId,
  eventTimeBlockCountByMinistryAndCycle,
}: BuildMinistryPrepareSummaryInput): MinistryPrepareSummaryRow[] {
  const sentCycleIdSet = new Set(sentCycleIds);

  return ministries.map((ministry) => {
    const relevantEvents = (eventsByMinistryId[ministry.id] ?? []).filter(
      (event) => sentCycleIdSet.has(event.cycleId),
    );
    const relevantCycleIds = new Set(
      relevantEvents.map((event) => event.cycleId),
    );

    const eventTimeBlockCount = [...relevantCycleIds].reduce(
      (total, cycleId) =>
        total +
        (eventTimeBlockCountByMinistryAndCycle[
          toScheduleKey({ ministryId: ministry.id, cycleId })
        ] ?? 0),
      0,
    );

    return {
      ministryId: ministry.id,
      ministryName: ministry.name,
      eventCount: relevantEvents.length,
      eventTimeBlockCount,
    };
  });
}

/** Derives the set of calendar days with at least one visible prepare time block.
 * The strip dot is a "there is something to work on this day" marker, so it
 * should come from actual time block timestamps, not a parent event's full span. */
export function buildEventTimeBlockDayMarkers({
  events,
  timeZone,
}: BuildEventTimeBlockDayMarkersInput): Set<IsoDateString> {
  const markers = new Set<IsoDateString>();

  for (const eventView of events) {
    for (const eventTimeBlockView of eventView.eventTimeBlocks) {
      markers.add(
        dayOf({ value: eventTimeBlockView.eventTimeBlock.startTime, timeZone }),
      );
    }
  }

  return markers;
}

export function isTimeWindowFilterEmpty(filter: TimeWindowFilter): boolean {
  return !filter.start && !filter.end;
}

function titleWords(value: string): string[] {
  return value
    .toLocaleLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .split(/[^\p{L}\p{N}:]+/u)
    .filter(Boolean);
}

/** The event title, plus the block label only when the label says something
 * the title and start time don't ("Culto de Domingo" for "Culto 10:30"). */
export function blockTitle({
  eventTitle,
  label,
  startTime,
}: BlockTitleInput): string {
  if (!label?.trim()) return eventTitle;
  const known = new Set([
    ...titleWords(eventTitle),
    startTime,
    startTime.replace(':', 'h'),
    startTime.replace(/:00$/, 'h'),
  ]);
  const redundant = titleWords(label).every((word) => known.has(word));
  return redundant ? eventTitle : `${eventTitle} · ${label}`;
}

const HALF_STAFFED_RATIO = 0.5;

/** Coverage colours a shortfall only when it is real: answers are closed, or
 * even every pending answer could not fill the block. */
export function coverageTone({
  available,
  needed,
  pending,
  answersClosed,
}: CoverageToneInput): CoverageTone {
  if (available >= needed) return 'neutral';
  if (!answersClosed && available + pending >= needed) return 'neutral';
  return available / needed < HALF_STAFFED_RATIO ? 'short' : 'low';
}
