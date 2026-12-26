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
  CallerCapabilitiesState,
  UseCallerCapabilitiesInput,
} from '@/shared/hooks/use-caller-capabilities.types';
import { CALLER_CAPABILITIES_QUERY_KEY } from '@/shared/utils/caller-capabilities-query-key';
import { callerCapabilitiesApi } from '@/utils/api-instances';

// Importers keep their path; the type lives beside this file.
export type { CallerCapabilitiesState } from '@/shared/hooks/use-caller-capabilities.types';
export { CALLER_CAPABILITIES_QUERY_KEY } from '@/shared/utils/caller-capabilities-query-key';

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
export function useCallerCapabilities({
  onlyWatches = false,
  refetchInterval,
}: UseCallerCapabilitiesInput = {}): CallerCapabilitiesState {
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
    refetchInterval,
    refetchOnMount: !onlyWatches,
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
      isResolving: false,
      isError: true,
      retry,
      access: NO_ACCESS,
      rulesKey: '',
    };
  }

  return {
    isResolving: false,
    isError: false,
    retry,
    access,
    rulesKey,
    modulesOn: capabilities.modulesOn,
    moduleLocks: capabilities.moduleLocks,
    memberId: capabilities.memberId,
  };
}
