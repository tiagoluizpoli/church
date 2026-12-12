import { useEffect } from 'react';
import type { UseDropUnknownMinistryInput } from './use-drop-unknown-ministry.types';
import { requestErrorCode } from '@/shared/utils/request-error-message';

/**
 * A link to a Ministry the server does not know (deleted, archived, foreign) drops that filter and loads
 * unfiltered, as a malformed value does, instead of leaving an error with no way out.
 */
export function useDropUnknownMinistry<
  Filters extends { ministryId?: string },
>({ error, filters, onFiltersChange }: UseDropUnknownMinistryInput<Filters>) {
  const unknownMinistry =
    Boolean(filters.ministryId) &&
    requestErrorCode({ error }) === 'MINISTRY_NOT_FOUND';
  useEffect(() => {
    if (!unknownMinistry) return;
    const { ministryId: _unknown, ...rest } = filters;
    onFiltersChange(rest as Filters);
  }, [unknownMinistry, filters, onFiltersChange]);
}
