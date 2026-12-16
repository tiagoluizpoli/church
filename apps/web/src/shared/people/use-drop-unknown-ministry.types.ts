export interface UseDropUnknownMinistryInput<
  Filters extends { ministryId?: string },
> {
  error: unknown;
  filters: Filters;
  onFiltersChange: (next: Filters) => void;
}
