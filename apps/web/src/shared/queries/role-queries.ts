import { useQuery } from '@tanstack/react-query';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import { ministrySummaryQueryKey } from '@/shared/queries/ministry-members-queries';
import { MINISTRIES_QUERY_KEY } from '@/shared/queries/ministry-queries';
import type {
  InvalidateRoleReadsInput,
  MinistryRolesScopeInput,
  UseMinistryRolesInput,
} from '@/shared/queries/role-queries.types';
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
