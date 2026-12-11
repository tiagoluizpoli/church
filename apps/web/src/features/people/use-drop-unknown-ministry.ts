import { isAxiosError } from 'axios';
import { useEffect } from 'react';

/**
 * A link to a Ministry the server does not know (deleted, archived, foreign) drops that filter and loads
 * unfiltered, as a malformed value does, instead of leaving an error with no way out.
 */
export function useDropUnknownMinistry<
  Filters extends { ministryId?: string },
>({
  error,
  filters,
  onFiltersChange,
}: {
  error: unknown;
  filters: Filters;
  onFiltersChange: (next: Filters) => void;
}) {
  const unknownMinistry =
    Boolean(filters.ministryId) &&
    isAxiosError<{ error?: string }>(error) &&
    error.response?.data?.error === 'MINISTRY_NOT_FOUND';
  useEffect(() => {
    if (!unknownMinistry) return;
    const { ministryId: _unknown, ...rest } = filters;
    onFiltersChange(rest as Filters);
  }, [unknownMinistry, filters, onFiltersChange]);
}
