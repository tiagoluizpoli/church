import type { AuthorityActor } from '../../authority/types';
import type { ChurchId } from '../../branded-ids/church-id';
import type { UserId } from '../../branded-ids/user-id';
import type {
  InvitationDetail,
  InvitationListFilters,
  InvitationListKind,
  InvitationListPage,
  InvitationListRow,
  InvitationListScope,
} from '../../entities/invitation-list-item';
import type { IAuthorityManager } from './authority-manager';
import type { InvitationListRepository } from '@/modules/core/domain/contracts/infrastructure/invitation-list.repository';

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
  get(input: GetInvitationRequest): Promise<InvitationDetail | undefined>;
}

export interface DbInvitationListManagerDependencies {
  invitationListRepository: InvitationListRepository;
  authorityManager: IAuthorityManager;
  /** Page size when the caller names none (validated central config). */
  defaultPageSize: number;
}

/** What deciding a row's actions reads from it. */
export type ActionableRow = Pick<
  InvitationListRow,
  'kind' | 'ministryId' | 'ministryAccessLevel' | 'status' | 'parentPending'
>;

export interface WithActionsInput<R extends ActionableRow>
  extends Pick<ListInvitationsRequest, 'churchId' | 'userId' | 'actor'> {
  rows: R[];
}

export type WithActions<R extends ActionableRow> = Omit<R, 'parentPending'> & {
  canResend: boolean;
  canRevoke: boolean;
};
