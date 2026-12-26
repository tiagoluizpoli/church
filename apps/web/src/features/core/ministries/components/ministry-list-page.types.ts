import type { MinistryDirectoryFilters } from '@/shared/queries/ministry-queries.types';

export interface MinistryRow {
  id: string;
  name: string;
  sectorCount: number;
  roleCount: number;
  needsReview: boolean;
}

export type StatusFilter = NonNullable<MinistryDirectoryFilters['status']>;

export interface FilterBarProps {
  filters: MinistryDirectoryFilters;
  /** Offers "needs review", which is Scheduling's. */
  showsReview: boolean;
  onChange: (filters: MinistryDirectoryFilters) => void;
}

export interface MinistryListPageProps {
  filters: MinistryDirectoryFilters;
  onFiltersChange: (filters: MinistryDirectoryFilters) => void;
}
