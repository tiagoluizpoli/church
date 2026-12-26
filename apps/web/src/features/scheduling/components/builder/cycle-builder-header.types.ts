import type { ReactNode } from 'react';
import type { CycleCountsSummary } from '@/features/scheduling/utils/builder/cycle-builder-staffing.utils.types';
import type { ListSchedules200SchedulesItem } from '@/infrastructure/api/churchAPI.schemas';

export interface FormatCycleDateRangeInput {
  startDate?: string;
  endDate?: string;
}

export interface CycleBuilderHeaderProps {
  cycleName?: string;
  ministryName?: string;
  cycleStartDate?: string;
  cycleEndDate?: string;
  counts: CycleCountsSummary;
  /** The Schedule's stage, read after the date range; absent until the summary loads. */
  stage?: ListSchedules200SchedulesItem['stage'];
  /** "Pedidos de troca · Ver próximo", shown only while a request is open. */
  swapRequestAction?: ReactNode;
  /** Volunteers whose changes were not sent yet; a badge only when above 0. */
  unsentCount?: number;
  /** A past Cycle: the header says the Schedule is only for reference. */
  pastCycle?: boolean;
  /** Epoch ms of the last successful read of the builder query. */
  syncedAt?: number;
  isRefreshing?: boolean;
}
