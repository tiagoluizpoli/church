import { pgEnum } from 'drizzle-orm/pg-core';

export const volunteerStatusEnum = pgEnum('volunteer_status', [
  'active',
  'inactive',
  'on_hold',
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

export const cycleStateEnum = pgEnum('cycle_state', ['draft', 'sent', 'past']);

/** A Template Precedence answer for an unordered pair stored as (A, B). */
export const templatePrecedenceOutcomeEnum = pgEnum(
  'template_precedence_outcome',
  ['both', 'a_wins', 'b_wins'],
);

export const participationStateEnum = pgEnum('participation_state', [
  'preparing',
  'availability_requested',
  'assigning',
  'published',
]);

export const availabilityCheckStateEnum = pgEnum('availability_check_state', [
  'pending',
  'confirmed',
]);

export const defaultDirectionEnum = pgEnum('default_direction', [
  'all_in',
  'all_out',
]);

export const assignmentStatusEnum = pgEnum('assignment_status', [
  'draft',
  'pending',
  'cancelled',
]);

export const auditActionEnum = pgEnum('audit_action', [
  'created',
  'updated',
  'deleted',
  'status_change',
  'event_cancelled',
]);

export const ministryInvitationStatusEnum = pgEnum(
  'ministry_invitation_status',
  ['pending', 'accepted', 'rejected', 'canceled'],
);

/** Why a pending invitation was revoked: server-owned, never free text. */
export const invitationRevocationReasonEnum = pgEnum(
  'invitation_revocation_reason',
  ['manual', 'ministry-archived', 'replaced-by-direct-add'],
);

export const outboxMessageKindEnum = pgEnum('outbox_message_kind', [
  'invitation.chained',
  'invitation.church-bootstrap',
  'notification',
]);

export const outboxMessageStatusEnum = pgEnum('outbox_message_status', [
  'pending',
  'processing',
  'sent',
  'failed',
]);

/**
 * Spec §7.6's exhaustive audit boundary: acceptance (new-person chained
 * redemption), decline, the cross-Church split's Church-only partial
 * acceptance, Ministry acceptance (existing-member redemption), and
 * Volunteer Transfer, and a ChurchAdmin changing a Church Member's Church
 * access, and the Ministry Membership changes (access, Roles, ended,
 * added, and an add undone within its undo window). Failed identity
 * checks and throttling are deliberately excluded — those go to the security log, never here.
 */
export const identityAuditActionEnum = pgEnum('identity_audit_action', [
  'acceptance',
  'decline',
  'church_only_partial_acceptance',
  'ministry_acceptance',
  'volunteer_transfer',
  'church_access_changed',
  'ministry_access_changed',
  'ministry_roles_changed',
  'ministry_membership_ended',
  'ministry_membership_added',
  'ministry_membership_add_undone',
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
