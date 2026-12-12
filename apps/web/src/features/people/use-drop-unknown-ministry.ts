import { isAxiosError } from 'axios';
import { useEffect } from 'react';
import type { UseDropUnknownMinistryInput } from './use-drop-unknown-ministry.types';

/**
 * A link to a Ministry the server does not know (deleted, archived, foreign) drops that filter and loads
 * unfiltered, as a malformed value does, instead of leaving an error with no way out.
 */
export function useDropUnknownMinistry<
  Filters extends { ministryId?: string },
>({ error, filters, onFiltersChange }: UseDropUnknownMinistryInput<Filters>) {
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
