import type {
  GetInvitation200Kind,
  ListInvitationsParams,
} from '@/infrastructure/api/churchAPI.schemas';

export type InvitationKind = GetInvitation200Kind;

export interface ChurchKeyInput {
  churchId: string | undefined;
}

export type InvitationFilters = Omit<ListInvitationsParams, 'cursor' | 'limit'>;

export interface ListKeyInput {
  churchId: string | undefined;
  filters?: InvitationFilters;
}

export interface UseInvitationListInput {
  filters: InvitationFilters;
}

export interface InvitationKeyInput {
  churchId: string | undefined;
  kind: string;
  id: string;
}

export type UseInvitationInput = Omit<InvitationKeyInput, 'churchId'>;
