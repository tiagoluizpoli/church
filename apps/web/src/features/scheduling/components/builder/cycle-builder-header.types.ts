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
  /** Epoch ms of the last successful read of the builder query. */
  syncedAt?: number;
  isRefreshing?: boolean;
}
