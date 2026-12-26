import type { SQL } from 'drizzle-orm';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type {
  InvitationEmailDelivery,
  InvitationListFilters,
  InvitationListKind,
  InvitationListRow,
  InvitationListStatus,
} from '../../domain/entities/invitation-list-item';
import type { InvitationListCursorPosition } from '../../domain/invitation-list-cursor';
import type { InvitationListAccess } from '../../domain/permissions/core-access';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export interface DrizzleInvitationListRepositoryInput {
  db: AnyDrizzleDb;
}

export interface OffersPageInput {
  churchId: string;
  limit: number;
  position?: InvitationListCursorPosition;
  filters: InvitationListFilters;
  now: Date;
  visibleTo: InvitationListAccess;
  wantsMinistryRows: boolean;
  wantsChurchRows: boolean;
  /** Narrows the query to one offer, in any status, for the single-invitation read. */
  id?: string;
}

export interface OrderKeyInput {
  status: SQL;
  expiresAt: SQL;
  /** The recorded close stamp, NULL when none was recorded. */
  closedAt: SQL;
}

export interface DeliveryFacts {
  latest: Map<string, InvitationEmailDelivery>;
  lastSent: Map<string, Date>;
  /** The latest sent email when it was not the offer's first email. */
  lastResent: Map<string, Date>;
}

export interface DecorateInput {
  churchId: string;
  /** The gatekeeper's answer about an invitation with no Ministry. */
  adminOffers: boolean;
  now: Date;
  rows: QueriedRow[];
}

export interface DeliveryLookupInput {
  churchId: string;
  ministryInvitationIds: string[];
  churchInvitationIds: string[];
  /** Ministry row id → its paired Church Invitation, whose T1 may deliver it. */
  pairedParents: Map<string, string>;
}

export interface InvitationScopeInput {
  churchId: ChurchId;
  visibleTo: InvitationListAccess;
}

export interface FilterOptionsInput extends InvitationScopeInput {
  /** The gatekeeper's answer about an invitation with no Ministry. */
  adminOffers: boolean;
}

export interface CountScopeInput extends FilterOptionsInput {
  now: Date;
}

export interface StateConditionsInput {
  status: SQL;
  expiresAt: SQL;
  now: Date;
  /** Extra condition an offer must meet to be pending or expired. */
  outstanding?: SQL;
}

export interface MatchesStatusInput extends StateConditionsInput {
  statuses: InvitationListStatus[];
}

/** The audit row that closed a Ministry invitation; a null actor deleted their account. */
export interface ClosureAudit {
  actorId: string | null;
  at: Date;
  reason: string | null;
}

export interface ClosuresInput {
  churchId: string;
  rows: { kind: InvitationListKind; id: string; closureFacts: ClosureFacts }[];
}

export type ChurchStatus = 'pending' | 'accepted' | 'rejected' | 'canceled';

/** What the row itself recorded about its closure; the audit trail adds the Ministry-side actor. */
export interface ClosureFacts {
  status: ChurchStatus;
  at?: Date;
  actorId?: string;
  reason?: string;
}

/** A row as the offers query returns it, before roles, deliveries and closure are read. */
export type QueriedRow = Omit<
  InvitationListRow,
  'roles' | 'displayStatus' | 'closure' | 'emailDelivery' | 'lastSentAt'
> & { closureFacts: ClosureFacts };

export interface RolesByInvitationInput {
  ids: string[];
}
