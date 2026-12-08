import type { ListPeopleParams } from '@/infrastructure/api/churchAPI.schemas';

export type PeopleFilters = Omit<ListPeopleParams, 'cursor' | 'limit'>;

export interface ChurchKeyInput {
  churchId: string | undefined;
}

export interface ListKeyInput extends ChurchKeyInput {
  filters?: PeopleFilters;
}

export interface UsePeopleListInput {
  filters: PeopleFilters;
}

export interface DetailKeyInput extends ChurchKeyInput {
  memberId: string;
}

export interface UsePersonInput {
  memberId: string;
  /** Off until the detail is needed, such as a row menu that opens. */
  enabled?: boolean;
  /** False for a person-page tab: the page has just read the person and keeps it fresh. */
  refetchOnMount?: boolean;
}
