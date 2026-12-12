import { useQuery } from '@tanstack/react-query';
import { ministrySummaryQueryKey } from '@/features/ministries/ministry-members-queries';
import { MINISTRIES_QUERY_KEY } from '@/features/ministries/ministry-queries';
import type {
  InvalidateRoleReadsInput,
  MinistryRolesScopeInput,
  UseMinistryRolesInput,
} from '@/features/ministries/role-queries.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { adminApi } from '@/utils/api-instances';

export function ministryRolesQueryKey({
  churchId,
  ministryId,
}: MinistryRolesScopeInput) {
  return [...MINISTRIES_QUERY_KEY, churchId, 'roles', ministryId] as const;
}

/** The Ministry's active Roles: the active-choice read for new use. */
export function useMinistryRoles({ ministryId }: UseMinistryRolesInput) {
  const churchId = useCallerCapabilitiesScope()?.churchId;
  return useQuery({
    queryKey: ministryRolesQueryKey({ churchId, ministryId }),
    queryFn: () => adminApi.listMinistryRoles(ministryId),
    meta: { showsOwnError: true },
  });
}

/** Planning reads whose Role choices or names change with the registry. */
const ROLE_READERS = [['prepare-role-catalog'], ['cycle-builder']] as const;

export async function invalidateRoleReads({
  queryClient,
  churchId,
  ministryId,
}: InvalidateRoleReadsInput): Promise<void> {
  await Promise.all(
    [
      ministryRolesQueryKey({ churchId, ministryId }),
      // The workspace header counts the Roles.
      ministrySummaryQueryKey({ churchId, ministryId }),
      ...ROLE_READERS,
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}
