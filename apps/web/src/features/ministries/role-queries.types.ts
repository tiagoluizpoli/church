import type { QueryClient } from '@tanstack/react-query';

export interface MinistryRolesScopeInput {
  churchId: string | undefined;
  ministryId: string;
}

export interface UseMinistryRolesInput {
  ministryId: string;
}

export interface InvalidateRoleReadsInput extends MinistryRolesScopeInput {
  queryClient: QueryClient;
}
