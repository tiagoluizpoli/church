import type {
  ListScheduleSummaries200CyclesItem,
  ListScheduleSummaries200CyclesItemStatus,
} from '@/infrastructure/api/churchAPI.schemas';

export type CyclePrepareStatus = ListScheduleSummaries200CyclesItemStatus;

export interface PrepareCycleSummary {
  id: string;
  name: string;
  window: string;
  startDate: string;
  endDate: string;
  eventCount: number;
  eventTimeBlockCount: number;
  status: CyclePrepareStatus;
  isPartOf: boolean;
  availabilityRequestedForAll: boolean;
  availabilityRequestedForAny: boolean;
}

export type MinistryInvolvementFilter = 'all' | 'part_of' | 'not_part_of';

export type CycleDateRangeMode = 'starts' | 'ends' | 'within';

/** Mirrors `TimeWindowFilter` (the prepare workspace's time-of-day
 * filter): `'starts'` keeps cycles whose start date falls in
 * `[start, end]`, `'ends'` keeps cycles whose end date falls in the range,
 * `'within'` keeps cycles whose entire span (start AND end) falls inside
 * it. Either bound may be omitted to leave that side open-ended; both
 * omitted (the default) applies no date filtering at all. */
export interface CycleDateRangeFilter {
  mode: CycleDateRangeMode;
  start?: string;
  end?: string;
}

export interface CycleFilterSpec {
  dateRange?: CycleDateRangeFilter;
  involvement?: MinistryInvolvementFilter;
  status?: CyclePrepareStatus | 'all';
}

export interface IsDateWithinRangeInput {
  date: string;
  filter: CycleDateRangeFilter;
}

export interface BuildScheduleSummariesInput {
  cycles: ListScheduleSummaries200CyclesItem[];
}

/** FR-033: date-range/involvement/status filters combine with AND
 * semantics. Date range is mode-driven, mirroring the prepare
 * workspace's `TimeWindowFilter` (`starts`/`ends`/`within`) rather than a
 * fixed overlap rule — a leader can ask for "cycles starting in this
 * range," "ending in this range," or "entirely within this range." All
 * filters operate on already-fetched data — zero network requests
 * (FR-032's batched endpoint already returned everything up front). */
export interface FilterCycleSummariesInput {
  cycles: PrepareCycleSummary[];
  filter: CycleFilterSpec;
}

export interface CyclePrepareStatusLabelInput {
  status: CyclePrepareStatus;
}

export interface CyclePrepareStatusBadgeVariantInput {
  status: CyclePrepareStatus;
}

export interface PrepareCountsSummaryInput {
  eventCount: number;
  eventTimeBlockCount: number;
}
