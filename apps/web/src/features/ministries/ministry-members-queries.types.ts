import type { ListMinistryMembersParams } from '@/infrastructure/api/churchAPI.schemas';

/** The Membros tab's filters, as the URL holds them and the server reads them. */
export type MinistryMembersFilters = Omit<
  ListMinistryMembersParams,
  'cursor' | 'limit'
>;

export interface MinistryMembersKeyInput {
  churchId: string | undefined;
  ministryId: string;
  filters?: MinistryMembersFilters;
}

export interface UseMinistryMembersInput {
  ministryId: string;
  filters: MinistryMembersFilters;
}
