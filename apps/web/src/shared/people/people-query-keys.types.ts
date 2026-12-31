import type { ListPeopleParams } from '@/infrastructure/api/churchAPI.schemas';

export type PeopleFilters = Omit<ListPeopleParams, 'cursor' | 'limit'>;

export interface ChurchKeyInput {
  churchId: string | undefined;
}

export interface ListKeyInput extends ChurchKeyInput {
  filters?: PeopleFilters;
}

export interface DetailKeyInput extends ChurchKeyInput {
  memberId: string;
}

export interface OwnTransferKeyInput extends ChurchKeyInput {
  userId: string;
}
