import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useMinistrySettingsEntries } from '@/routes/app/_active-church/ministries/-ministry-sections';
import type { MinistryInput } from '@/routes/app/_active-church/ministries/-ministry-sections.types';
import type { MinistrySettingsPath } from '@/shared/components/ministry-sections.types';

interface MinistrySettingsArrivalProps extends MinistryInput {
  /** Where to, when it is known already. */
  entry?: MinistrySettingsPath;
}

/**
 * Configurações without an entry opens the first Module the Ministry uses:
 * renaming and archiving, in Geral, are rare. With nothing for the caller it
 * goes to Scheduling, whose page says why.
 */
export function MinistrySettingsArrival({
  ministryId,
  entry,
}: MinistrySettingsArrivalProps) {
  const navigate = useNavigate();
  const { general, modules } = useMinistrySettingsEntries({ ministryId });
  const to =
    entry ??
    modules.find(({ use }) => use !== 'stopped')?.to ??
    general?.to ??
    '/app/ministries/$ministryId/settings/scheduling';
  // In an effect, once: `Navigate` navigates again on every render.
  useEffect(() => {
    void navigate({ to, params: { ministryId }, search: true, replace: true });
  }, [navigate, to, ministryId]);
  return null;
}
