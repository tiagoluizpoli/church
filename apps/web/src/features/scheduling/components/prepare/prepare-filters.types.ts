import type { TimeWindowFilter } from '../participation-prepare.utils';

export interface PrepareFiltersProps {
  needsAttention?: boolean;
  onNeedsAttentionChange?: (value: boolean) => void;
  nameQuery: string;
  onNameQueryChange: (query: string) => void;
  timeWindowFilter: TimeWindowFilter;
  onTimeWindowFilterChange: (filter: TimeWindowFilter) => void;
}

export type NameFilterProps = Pick<
  PrepareFiltersProps,
  'nameQuery' | 'onNameQueryChange'
>;
