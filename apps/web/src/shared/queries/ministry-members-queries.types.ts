import type { ListMinistryMembersParams } from '@/infrastructure/api/churchAPI.schemas';

/** The Membros tab's filters, as the URL holds them and the server reads them. */
export type MinistryMembersFilters = Omit<
  ListMinistryMembersParams,
  'cursor' | 'limit'
>;

export interface MinistryMembersRootKeyInput {
  churchId: string | undefined;
}

export interface MinistryMembersKeyInput {
  churchId: string | undefined;
  ministryId: string;
  filters?: MinistryMembersFilters;
}

export interface MinistrySummaryKeyInput {
  churchId: string | undefined;
  ministryId: string;
}

export interface UseMinistrySummaryInput {
  ministryId: string;
}

export interface UseMinistryMembersInput {
  ministryId: string;
  filters: MinistryMembersFilters;
}

export interface MinistryCandidatesKeyInput {
  churchId: string | undefined;
  ministryId: string;
  search?: string;
}

export interface UseMinistryCandidatesInput {
  ministryId: string;
  /** Already trimmed; empty means no search. */
  search?: string;
  enabled: boolean;
}
