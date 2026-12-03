import type { ReactNode } from 'react';
import { CallerCapabilitiesScopeProvider } from '@/shared/components/caller-capabilities-scope';
import { TimezoneProvider } from '@/shared/components/timezone-provider';

interface ActiveChurchProvidersProps {
  churchId: string;
  /** IANA Church Timezone of the Active Church, from the entry gate. */
  churchTimezone: string;
  userId: string | null;
  children: ReactNode;
}

/**
 * What every screen shown inside an Active Church's shell runs under: the
 * caller's capabilities scoped to that Church, and its Church Timezone.
 */
export function ActiveChurchProviders({
  churchId,
  churchTimezone,
  userId,
  children,
}: ActiveChurchProvidersProps) {
  return (
    <CallerCapabilitiesScopeProvider churchId={churchId} userId={userId}>
      <TimezoneProvider churchTimezone={churchTimezone}>
        {children}
      </TimezoneProvider>
    </CallerCapabilitiesScopeProvider>
  );
}
