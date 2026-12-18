import { RulesAccess } from '@lunalabs/permissions';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import type {
  CallerAccess,
  CallerRecords,
  OwnPermission,
} from '@/shared/hooks/caller-access.types';
import type {
  CallerCapabilities,
  CallerCapabilitiesState,
} from '@/shared/hooks/use-caller-capabilities.types';
import { callerCapabilitiesApi } from '@/utils/api-instances';

// Importers keep their path; the types live beside this file.
export type {
  CallerCapabilities,
  CallerCapabilitiesState,
} from '@/shared/hooks/use-caller-capabilities.types';

export const isAdminOrLeader = (capabilities: CallerCapabilities) =>
  capabilities.isChurchAdmin || capabilities.leadsMinistries;

/** Root of every caller-capabilities read; reset it when the caller's own authority changes. */
export const CALLER_CAPABILITIES_QUERY_KEY = ['caller-capabilities'] as const;

const NO_CAPABILITIES: CallerCapabilities = {
  isChurchAdmin: false,
  leadsMinistries: false,
  hasVolunteerMembership: false,
};
const NO_LED_MINISTRIES: string[] = [];
/** No rules, so every question answers no. */
const NO_ACCESS: CallerAccess = new RulesAccess<CallerRecords, OwnPermission>({
  rules: undefined,
  scopeId: '',
});

/**
 * Resolves what the caller may do in the Active Church from the server's
 * capability projection. Loading, error and a projection for another Church
 * all read as no capability: a failed read never becomes an implicit grant.
 * `isError` tells a failed read apart from a successful no-capacity result.
 */
export function useCallerCapabilities(): CallerCapabilitiesState {
  const scope = useCallerCapabilitiesScope();
  const callerCapabilitiesQuery = useQuery({
    queryKey: [
      ...CALLER_CAPABILITIES_QUERY_KEY,
      scope?.userId,
      scope?.churchId,
    ],
    queryFn: () => callerCapabilitiesApi.getCallerCapabilities(),
    meta: { showsOwnError: true },
    enabled: Boolean(scope?.userId && scope.churchId),
  });

  const retry = () => {
    callerCapabilitiesQuery.refetch();
  };

  const { data } = callerCapabilitiesQuery;
  const churchId = scope?.churchId;
  // The reader refuses rules made for another Church than the Active one.
  const access = useMemo<CallerAccess>(
    () =>
      data && churchId
        ? new RulesAccess<CallerRecords, OwnPermission>({
            rules: data.rules,
            scopeId: churchId,
          })
        : NO_ACCESS,
    [data, churchId],
  );
  // The server orders every read it builds the rules from, so the JSON is stable.
  const rulesKey = useMemo(
    // An older server sends no rules: no key, as nothing is held.
    () => (data?.rules ? JSON.stringify(data.rules) : ''),
    [data],
  );

  if (!scope || callerCapabilitiesQuery.isLoading) {
    return {
      ...NO_CAPABILITIES,
      ledMinistryIds: NO_LED_MINISTRIES,
      isResolving: true,
      isError: false,
      retry,
      access: NO_ACCESS,
      rulesKey: '',
    };
  }

  // A failed background re-read keeps the last answer for this Church.
  const capabilities = callerCapabilitiesQuery.data;
  if (capabilities?.churchId !== scope.churchId) {
    return {
      ...NO_CAPABILITIES,
      ledMinistryIds: NO_LED_MINISTRIES,
      isResolving: false,
      isError: true,
      retry,
      access: NO_ACCESS,
      rulesKey: '',
    };
  }

  return {
    isChurchAdmin: capabilities.isChurchAdmin,
    leadsMinistries: capabilities.ledMinistries.length > 0,
    hasVolunteerMembership: capabilities.hasVolunteerMembership,
    ledMinistryIds: capabilities.ledMinistries.map(
      ({ ministryId }) => ministryId,
    ),
    isResolving: false,
    isError: false,
    retry,
    access,
    rulesKey,
  };
}
