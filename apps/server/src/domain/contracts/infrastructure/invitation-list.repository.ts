import type { ChurchId } from '../../branded-ids';
import type {
  InvitationDetailRow,
  InvitationListFilters,
  InvitationListKind,
  InvitationListRowsPage,
  InvitationListScope,
} from '../../entities/invitation-list-item';

export interface ListInvitationsInput {
  churchId: ChurchId;
  scope: InvitationListScope;
  filters: InvitationListFilters;
  cursor?: string;
  limit: number;
  now: Date;
}

export interface GetInvitationInput {
  churchId: ChurchId;
  scope: InvitationListScope;
  kind: InvitationListKind;
  id: string;
  now: Date;
}

export interface InvitationListRepository {
  /** Offers matching the filters within the scope (never accepted ones), newest-created first with a kind/id tie-break. Throws MinistryInvitationNotFoundError for a Ministry filter outside the scope. */
  list(input: ListInvitationsInput): Promise<InvitationListRowsPage>;
  /** One offer in any status within the scope; undefined when missing, foreign or out of scope alike. */
  get(input: GetInvitationInput): Promise<InvitationDetailRow | undefined>;
}
