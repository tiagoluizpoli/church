import type { MinistryDirectoryFilters } from '@/features/ministries/ministry-queries.types';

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
  onChange: (filters: MinistryDirectoryFilters) => void;
}

export interface MinistryListPageProps {
  filters: MinistryDirectoryFilters;
  onFiltersChange: (filters: MinistryDirectoryFilters) => void;
}
