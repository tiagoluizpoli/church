import type { MinistryId } from '../branded-ids';
import type { MinistryAccessLevel } from './ministry-membership';

/** Row identity is the pair `(kind, id)`: a Ministry offer and a Church grant never share one. */
export const INVITATION_LIST_KIND_OPTIONS = ['church', 'ministry'] as const;
export type InvitationListKind = (typeof INVITATION_LIST_KIND_OPTIONS)[number];

/** `unavailable` is honest absence — no email attempt, or no proof one was sent. */
export const INVITATION_EMAIL_STATE_OPTIONS = [
  'pending',
  'sent',
  'failed',
  'unavailable',
] as const;
export type InvitationEmailState =
  (typeof INVITATION_EMAIL_STATE_OPTIONS)[number];

export interface InvitationEmailDelivery {
  state: InvitationEmailState;
  /** Only when the sender confirmed the email; never inferred. */
  sentAt?: Date;
}

/** A person or Ministry named on a list row. */
export interface InvitationListNamedRef {
  id: string;
  name: string;
}

export interface InvitationListRole {
  id: string;
  name: string;
}

/** The filterable lifecycle words; `expired` is derived (stored pending past its expiry), never persisted. */
export const INVITATION_LIST_STATUS_OPTIONS = [
  'pending',
  'accepted',
  'declined',
  'revoked',
  'expired',
] as const;
export type InvitationListStatus =
  (typeof INVITATION_LIST_STATUS_OPTIONS)[number];

/** Which grant a row carries: a Church-wide admin grant, or a Ministry leader/Volunteer offer. */
export const INVITATION_INVITED_AS_OPTIONS = [
  'admin',
  'leader',
  'volunteer',
] as const;
export type InvitationInvitedAs =
  (typeof INVITATION_INVITED_AS_OPTIONS)[number];

/** `any` lists every status; it is a filter word only, never a row's status. */
export type InvitationListStatusFilter = InvitationListStatus | 'any';

export interface InvitationListFilters {
  status: InvitationListStatusFilter;
  ministryId?: string;
  invitedAs?: InvitationInvitedAs;
  /** Case-insensitive substring of the addressed email. */
  email?: string;
}

/** Facts about how a closed offer ended; every field is present only when actually recorded. */
export interface InvitationClosure {
  actor?: InvitationListNamedRef;
  at?: Date;
  /** A revocation's `manual`, `ministry-archived` or `replaced-by-direct-add`, or a decline's audit reason. */
  reason?: string;
}

/** The pickers the caller may use: only what their authority reaches. */
export interface InvitationListOptions {
  ministries: InvitationListNamedRef[];
  invitedAs: InvitationInvitedAs[];
}

/** A stored-pending offer past its expiry still has `status` pending; only `displayStatus` says expired. */
export interface InvitationListItem {
  kind: InvitationListKind;
  id: string;
  /** The Church Invitation a Ministry offer is paired with, or the Church grant itself. */
  churchInvitationId?: string;
  ministryId?: string;
  ministryName?: string;
  email: string;
  /** Church-wide grant of a Church row, or of the parent of a paired Ministry row. */
  churchAccessLevel?: 'admin';
  ministryAccessLevel?: MinistryAccessLevel;
  roles: InvitationListRole[];
  invitedBy: InvitationListNamedRef;
  createdAt: Date;
  expiresAt: Date;
  status: 'pending' | 'accepted' | 'rejected' | 'canceled';
  displayStatus: InvitationListStatus;
  closure?: InvitationClosure;
  emailDelivery: InvitationEmailDelivery;
  /** The latest email attempt actually sent for this offer, even if a later one failed; absent when unknown. */
  lastSentAt?: Date;
  /** That latest sent email, when it was a resend rather than the first email; absent if never resent. */
  lastResentAt?: Date;
  /** The caller may resend this stored-pending offer (expired included) within their authority. */
  canResend: boolean;
  /** The caller may revoke this stored-pending offer (expired included) within their authority. */
  canRevoke: boolean;
}

/** A row as read, before the caller's authority adds its action facts. */
export interface InvitationListRow
  extends Omit<InvitationListItem, 'canResend' | 'canRevoke'> {
  /** A paired offer is resendable only while its Church parent is still pending. */
  parentPending: boolean;
}

/** Offers per lifecycle word in the caller's scope, unfiltered and cursor-independent. */
export type InvitationListCounts = Record<InvitationListStatus, number>;

export interface InvitationListRowsPage {
  items: InvitationListRow[];
  nextCursor?: string;
  counts: InvitationListCounts;
  options: InvitationListOptions;
}

export interface InvitationListPage {
  items: InvitationListItem[];
  nextCursor?: string;
  counts: InvitationListCounts;
  options: InvitationListOptions;
}

/** What the caller may see; decided by the application, enforced in the query itself. */
export type InvitationListScope =
  | { kind: 'church' }
  | { kind: 'ministries'; ministryIds: MinistryId[] };
