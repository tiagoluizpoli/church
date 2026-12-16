import type { MinistryId } from '../branded-ids/ministry-id';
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

/**
 * The list's display words: `expired` is stored pending past its expiry (derived, never persisted);
 * `closed` is declined or revoked. Accepted offers are people now and never listed.
 */
export const INVITATION_LIST_STATUS_OPTIONS = [
  'pending',
  'expired',
  'closed',
] as const;
export type InvitationListStatus =
  (typeof INVITATION_LIST_STATUS_OPTIONS)[number];

/** One invitation's own status words: unlike the list, it reads accepted offers and tells declines from revocations. */
export const INVITATION_DISPLAY_STATUS_OPTIONS = [
  'pending',
  'expired',
  'accepted',
  'declined',
  'revoked',
] as const;
export type InvitationDisplayStatus =
  (typeof INVITATION_DISPLAY_STATUS_OPTIONS)[number];

/** Which grant a row carries: a Church-wide admin grant, or a Ministry leader/Volunteer offer. */
export const INVITATION_INVITED_AS_OPTIONS = [
  'admin',
  'leader',
  'volunteer',
] as const;
export type InvitationInvitedAs =
  (typeof INVITATION_INVITED_AS_OPTIONS)[number];

export interface InvitationListFilters {
  /** One or more display words; a row matching any of them is listed. */
  status: InvitationListStatus[];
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

/** One invitation as read by `(kind, id)`, in any status, before the caller's action facts. */
export interface InvitationDetailRow
  extends Omit<InvitationListRow, 'displayStatus'> {
  displayStatus: InvitationDisplayStatus;
}

/** A list row or one invitation, each with its own status words. */
export type InvitationWithStatus<
  S extends InvitationDisplayStatus | InvitationListStatus,
> = Omit<InvitationListItem, 'displayStatus'> & { displayStatus: S };

/** One invitation with the caller's action facts. */
export type InvitationDetail = InvitationWithStatus<InvitationDisplayStatus>;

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
