import type { CycleCountsSummary } from '@/features/scheduling/utils/builder/cycle-builder-staffing.utils';

export interface FormatCycleDateRangeInput {
  startDate?: string;
  endDate?: string;
}

export interface CycleBuilderHeaderProps {
  cycleName?: string;
  cycleStartDate?: string;
  cycleEndDate?: string;
  counts: CycleCountsSummary;
  /** Open Swap requests on this Schedule; a badge only when above 0. */
  openSwapRequestCount?: number;
  /** Volunteers whose changes were not sent yet; a badge only when above 0. */
  unsentCount?: number;
  /** A past Cycle: the header says the Schedule is only for reference. */
  pastCycle?: boolean;
  /** Epoch ms of the last successful read of the builder query. */
  syncedAt?: number;
  isRefreshing?: boolean;
}
