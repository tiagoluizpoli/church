import { pgEnum } from 'drizzle-orm/pg-core';

export const volunteerStatusEnum = pgEnum('volunteer_status', [
  'active',
  'inactive',
  'on_hold',
]);

/** Who a waiting Module turn-off is for (spec #1552): a person's, or Billing's. */
export const moduleTurnOffKindEnum = pgEnum('module_turn_off_kind', [
  'requested',
  'automatic',
]);

export const ministryAccessLevelEnum = pgEnum('ministry_access_level', [
  'leader',
  'volunteer',
]);

export const teamAccessLevelEnum = pgEnum('team_access_level', [
  'leader',
  'member',
]);

export const membershipStatusEnum = pgEnum('membership_status', [
  'active',
  'inactive',
]);

/** A Template Precedence answer for an unordered pair stored as (A, B). */
export const templatePrecedenceOutcomeEnum = pgEnum(
  'template_precedence_outcome',
  ['both', 'a_wins', 'b_wins'],
);

export const ministryInvitationStatusEnum = pgEnum(
  'ministry_invitation_status',
  ['pending', 'accepted', 'rejected', 'canceled'],
);

/** Why a pending invitation was revoked: server-owned, never free text. */
export const invitationRevocationReasonEnum = pgEnum(
  'invitation_revocation_reason',
  ['manual', 'ministry-archived', 'replaced-by-direct-add'],
);

/**
 * Spec §7.6's exhaustive audit boundary: acceptance (new-person chained
 * redemption), decline, the cross-Church split's Church-only partial
 * acceptance, Ministry acceptance (existing-member redemption), and
 * Volunteer Transfer, and a ChurchAdmin changing a Church Member's Church
 * access, a Church-wide Access Role given or taken away, an Ownership
 * Transfer's start, completion and cancellation, a Module turned on or off
 * (with a turn-off that waits, asked for and cancelled), the Terms of Use
 * accepted for the Church, and the Ministry
 * Membership changes (access, Roles, ended, added, and an add undone within
 * its undo window). Failed identity
 * checks and throttling are deliberately excluded — those go to the security log, never here.
 */
export const identityAuditActionEnum = pgEnum('identity_audit_action', [
  'acceptance',
  'decline',
  'church_only_partial_acceptance',
  'ministry_acceptance',
  'volunteer_transfer',
  'church_access_changed',
  'access_role_granted',
  'access_role_revoked',
  'ownership_transfer_started',
  'ownership_transfer_completed',
  'ownership_transfer_cancelled',
  'module_turned_on',
  'module_turn_off_requested',
  'module_turn_off_cancelled',
  'module_turned_off',
  'terms_accepted',
  'ministry_access_changed',
  'ministry_roles_changed',
  'ministry_membership_ended',
  'ministry_membership_added',
  'ministry_membership_add_undone',
  'billing_profile_saved',
  'module_data_deleted',
]);

/**
 * Spec §7.6: failed identity checks and throttling go here, never to
 * `identity_audit` — this is a security/support tool, not a domain record.
 * `throttled` is reserved for the rate-limited public endpoints session 2
 * (#106) adds; nothing writes it yet.
 */
export const securityLogEventEnum = pgEnum('security_log_event', [
  'identity_mismatch',
  'throttled',
]);

export const eventStatusEnum = pgEnum('event_status', [
  'draft',
  'scheduled',
  'cancelled',
  'past',
]);

export const eventTimeBlockStatusEnum = pgEnum('event_time_block_status', [
  'active',
  'cancelled',
]);

export const cycleStateEnum = pgEnum('cycle_state', ['draft', 'open', 'past']);

/**
 * What the Platform Operator changed (spec #1554, section 2). The five
 * from `bill_waived` on are written by the Waiver, Courtesy and invoice
 * commands (spec #1553), `owner_reassigned` by reassign-owner (#2015).
 */
export const operatorActionKindEnum = pgEnum('operator_action_kind', [
  'church_provisioned',
  'price_set',
  'terms_announced',
  'bill_waived',
  'courtesy_granted',
  'courtesy_ended',
  'invoice_requested',
  'invoice_cancel_requested',
  'owner_reassigned',
]);
