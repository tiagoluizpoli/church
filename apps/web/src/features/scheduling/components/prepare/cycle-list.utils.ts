import { m } from '@church/i18n/messages';
import { compareCalendarDays, parseCalendarDay } from '@lunalabs/time';
import type {
  BuildScheduleSummariesInput,
  CycleDateRangeFilter,
  CyclePrepareStatusBadgeVariantInput,
  CyclePrepareStatusLabelInput,
  FilterCycleSummariesInput,
  IsDateWithinRangeInput,
  PrepareCountsSummaryInput,
  PrepareCycleSummary,
} from './cycle-list.utils.types';
import { toCalendarDateString } from '@/features/scheduling/components/participation-prepare.utils';
import { formatCalendarDateOnly } from '@/shared/utils/church-time';
import { pluralMessage } from '@/shared/utils/plural';

export type {
  BuildScheduleSummariesInput,
  CycleDateRangeFilter,
  CycleDateRangeMode,
  CycleFilterSpec,
  CyclePrepareStatus,
  CyclePrepareStatusBadgeVariantInput,
  CyclePrepareStatusLabelInput,
  FilterCycleSummariesInput,
  MinistryInvolvementFilter,
  PrepareCountsSummaryInput,
  PrepareCycleSummary,
} from './cycle-list.utils.types';

export function isCycleDateRangeFilterEmpty(
  filter: CycleDateRangeFilter,
): boolean {
  return !filter.start && !filter.end;
}

function isDateWithinRange({ date, filter }: IsDateWithinRangeInput): boolean {
  if (filter.start && date < filter.start) return false;
  if (filter.end && date > filter.end) return false;
  return true;
}

/** Iteration 3 (research.md R15/R16): sole data source for the cycle-list
 * screen — sorts the batch endpoint's rows chronologically by start date
 * (not alphabetically by formatted label, per the earlier T060a fix) and
 * derives the display-ready window string. Replaces the old client-side
 * join of Events and Cycles outright (post-analyze
 * findings I1/I2) — every open cycle church-wide is included here,
 * including ones this ministry has zero events in (`isPartOf: false`). */
export function buildScheduleSummaries({
  cycles,
}: BuildScheduleSummariesInput): PrepareCycleSummary[] {
  return [...cycles]
    .sort((left, right) =>
      compareCalendarDays({
        left: parseCalendarDay({ value: toCalendarDateString(left.startDate) }),
        right: parseCalendarDay({
          value: toCalendarDateString(right.startDate),
        }),
      }),
    )
    .map((cycle) => ({
      id: cycle.cycleId,
      name: cycle.name,
      window: `${formatCalendarDateOnly({ value: cycle.startDate })} - ${formatCalendarDateOnly({ value: cycle.endDate })}`,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      eventCount: cycle.eventCount,
      eventTimeBlockCount: cycle.eventTimeBlockCount,
      status: cycle.status,
      isPartOf: cycle.isPartOf,
      availabilityRequestedForAll: cycle.availabilityRequestedForAll,
      availabilityRequestedForAny: cycle.availabilityRequestedForAny,
    }));
}

export function filterCycleSummaries({
  cycles,
  filter,
}: FilterCycleSummariesInput): PrepareCycleSummary[] {
  return cycles.filter((cycle) => {
    if (filter.dateRange && !isCycleDateRangeFilterEmpty(filter.dateRange)) {
      const { mode } = filter.dateRange;
      if (mode === 'starts') {
        if (
          !isDateWithinRange({
            date: cycle.startDate,
            filter: filter.dateRange,
          })
        ) {
          return false;
        }
      } else if (mode === 'ends') {
        if (
          !isDateWithinRange({ date: cycle.endDate, filter: filter.dateRange })
        ) {
          return false;
        }
      } else if (
        !isDateWithinRange({
          date: cycle.startDate,
          filter: filter.dateRange,
        }) ||
        !isDateWithinRange({ date: cycle.endDate, filter: filter.dateRange })
      ) {
        return false;
      }
    }
    if (filter.involvement === 'part_of' && !cycle.isPartOf) {
      return false;
    }
    if (filter.involvement === 'not_part_of' && cycle.isPartOf) {
      return false;
    }
    if (
      filter.status &&
      filter.status !== 'all' &&
      cycle.status !== filter.status
    ) {
      return false;
    }
    return true;
  });
}

/** Humanizes FR-030's leader-facing prepare-progress status (research.md
 * R15/R16) — never `Cycle.state` (the P0 mistake this iteration
 * corrects, see research.md R15). */
export function cyclePrepareStatusLabel({
  status,
}: CyclePrepareStatusLabelInput): string {
  if (status === 'not_started') {
    return m.prepare_cycle_status_not_started();
  }
  if (status === 'in_progress') {
    return m.prepare_cycle_status_in_progress();
  }
  return m.schedules_published();
}

/** DESIGN.md's "One Voice Rule" (primary reserved for the rare, meaningful
 * signal): `published` is the goal state a leader is working toward, so it
 * gets the sole `default` (solid) badge; `not_started` is muted (`outline`,
 * least attention-worthy); `in_progress` — the common, wide middle bucket
 * per R15 — is `secondary`, matching how `participationStateLabel`'s badge
 * already avoids `default` for anything that isn't rare/terminal. */
export function cyclePrepareStatusBadgeVariant({
  status,
}: CyclePrepareStatusBadgeVariantInput): 'default' | 'outline' | 'secondary' {
  if (status === 'published') return 'default';
  if (status === 'not_started') return 'outline';
  return 'secondary';
}

/** "3 Events · 9 Time blocks" with zero/one/many wording per count. */
export function prepareCountsSummary({
  eventCount,
  eventTimeBlockCount,
}: PrepareCountsSummaryInput): string {
  const events = pluralMessage({
    count: eventCount,
    one: () => m.prepare_ask_events_one(),
    other: () => m.prepare_ask_events_other({ count: eventCount }),
  });
  const timeBlocks = pluralMessage({
    count: eventTimeBlockCount,
    one: () => m.prepare_time_blocks_count_one(),
    other: () =>
      m.prepare_time_blocks_count_other({ count: eventTimeBlockCount }),
  });
  return m.prepare_counts_summary({ events, timeBlocks });
}
