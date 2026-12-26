import type { SCOPE_OPTIONS, STATE_OPTIONS } from './cycle-list-card';
/** No status means the current and upcoming Cycles: Draft and Open. */
export type CycleStatusFilter = 'draft' | 'open' | 'past' | 'all';

export interface CycleFilters {
  status?: CycleStatusFilter;
  search?: string;
  /** `yyyy-MM-dd`: only Cycles overlapping [from, to]. */
  from?: string;
  to?: string;
}

export type StatusOption =
  | (typeof SCOPE_OPTIONS)[number]
  | (typeof STATE_OPTIONS)[number];

export interface StatusNameInput {
  status: StatusOption;
}

export interface ToListParamsInput {
  filters: CycleFilters;
}

export interface EventCountInput {
  count: number;
}

export interface FilterBarProps {
  filters: CycleFilters;
  onChange: (filters: CycleFilters) => void;
  /** Offer "clear filters": something is filtered and rows still show. */
  showClear: boolean;
}

export interface CycleListCardProps {
  filters: CycleFilters;
  onFiltersChange: (filters: CycleFilters) => void;
}
