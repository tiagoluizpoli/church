import type { AuthorityActor } from '../../authority/types';
import type { ChurchId, UserId } from '../../branded-ids';
import type {
  InvitationListFilters,
  InvitationListItem,
  InvitationListKind,
  InvitationListPage,
  InvitationListRow,
  InvitationListScope,
} from '../../entities/invitation-list-item';
import type { IAuthorityManager } from './authority-manager';
import type { InvitationListRepository } from '@/domain/contracts/infrastructure/invitation-list.repository';

export interface ListInvitationsRequest {
  churchId: ChurchId;
  /** The caller, whose authority decides each row's action facts. */
  userId: UserId;
  /** The caller as this request already read it; reused instead of a fresh read. */
  actor?: AuthorityActor;
  /** Resolved by the controller from the caller's capabilities; never from the request. */
  scope: InvitationListScope;
  filters: InvitationListFilters;
  cursor?: string;
  limit?: number;
}

export interface GetInvitationRequest
  extends Pick<
    ListInvitationsRequest,
    'churchId' | 'userId' | 'actor' | 'scope'
  > {
  kind: InvitationListKind;
  id: string;
}

export interface IInvitationListManager {
  list(input: ListInvitationsRequest): Promise<InvitationListPage>;
  /** Undefined when missing, other-Church or outside the scope, so none can be told apart. */
  get(input: GetInvitationRequest): Promise<InvitationListItem | undefined>;
}

export interface DbInvitationListManagerDependencies {
  invitationListRepository: InvitationListRepository;
  authorityManager: IAuthorityManager;
  /** Page size when the caller names none (validated central config). */
  defaultPageSize: number;
}

export interface WithActionsInput
  extends Pick<ListInvitationsRequest, 'churchId' | 'userId' | 'actor'> {
  rows: InvitationListRow[];
}
