import type { QueryClient } from '@tanstack/react-query';
import type { ListMinistryDirectoryParams } from '@/infrastructure/api/churchAPI.schemas';

export interface ChurchScopeInput {
  churchId: string | undefined;
}

export interface MinistryScopeInput extends ChurchScopeInput {
  ministryId: string;
}

export interface UseMinistryListInput {
  enabled: boolean;
}

export type MinistryDirectoryFilters = Omit<
  ListMinistryDirectoryParams,
  'cursor' | 'limit'
>;

export interface MinistryDirectoryKeyInput extends ChurchScopeInput {
  filters?: MinistryDirectoryFilters;
}

export interface UseMinistryDirectoryInput {
  filters: MinistryDirectoryFilters;
}

export interface UseMinistryInput {
  ministryId: string;
}

export interface InvalidateMinistryReadsInput {
  queryClient: QueryClient;
}
