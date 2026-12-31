import type { ChurchId } from '../../branded-ids/church-id';
import type {
  InvitationDetailRow,
  InvitationListFilters,
  InvitationListKind,
  InvitationListRowsPage,
} from '../../entities/invitation-list-item';
import type { InvitationListAccess } from '../../permissions/core-access';

export interface ListInvitationsInput {
  churchId: ChurchId;
  visibleTo: InvitationListAccess;
  filters: InvitationListFilters;
  cursor?: string;
  limit: number;
  now: Date;
}

export interface GetInvitationInput {
  churchId: ChurchId;
  visibleTo: InvitationListAccess;
  kind: InvitationListKind;
  id: string;
  now: Date;
}

export interface InvitationListRepository {
  /** The offers the caller may see that match the filters (never accepted ones): open by expiry soonest first, then closed newest-closed first (unstamped last), then kind and id. Throws MinistryInvitationNotFoundError for a Ministry filter they may not see. */
  list(input: ListInvitationsInput): Promise<InvitationListRowsPage>;
  /** One offer in any status; undefined when missing, foreign or not visible to the caller alike. */
  get(input: GetInvitationInput): Promise<InvitationDetailRow | undefined>;
}
