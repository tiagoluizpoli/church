import { sql } from 'drizzle-orm';
import {
  check,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth';
import { church } from './church';
import { ministry, role, volunteer } from './core';
import {
  identityAuditActionEnum,
  invitationRevocationReasonEnum,
  ministryAccessLevelEnum,
  ministryInvitationStatusEnum,
  securityLogEventEnum,
} from './enums';
import { invitation as churchInvitation } from './organization';

/**
 * A Ministry Invitation is targeted, never a bearer link: exactly one of
 * `inviteeUserId` (an existing Church Member) or `churchInvitationId` (the
 * chained Better Auth invitation for someone outside the Church) is set,
 * enforced by a check constraint rather than an application convention.
 * There is no `expired` status — expiry is evaluated lazily against
 * `expiresAt` at read time, matching Better Auth rather than diverging
 * from it.
 */
export const ministryInvitation = pgTable(
  'ministry_invitation',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    ministryId: uuid('ministry_id')
      .notNull()
      .references(() => ministry.id, { onDelete: 'cascade' }),
    inviteeUserId: text('invitee_user_id').references(() => user.id, {
      onDelete: 'restrict',
    }),
    churchInvitationId: text('church_invitation_id').references(
      () => churchInvitation.id,
      { onDelete: 'cascade' },
    ),
    ministryAccessLevel: ministryAccessLevelEnum(
      'ministry_access_level',
    ).notNull(),
    status: ministryInvitationStatusEnum('status').default('pending').notNull(),
    /** Empty once the sender deletes their account (spec #1545): the invitation stays valid. */
    inviterId: text('inviter_id').references(() => user.id, {
      onDelete: 'restrict',
    }),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    acceptedAt: timestamp('accepted_at', {
      withTimezone: true,
      mode: 'date',
    }),
    /** Revocation facts; null on rows revoked before they were recorded. */
    canceledAt: timestamp('canceled_at', {
      withTimezone: true,
      mode: 'date',
    }),
    canceledById: text('canceled_by_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    cancelReason: invitationRevocationReasonEnum('cancel_reason'),
    /** Set by every decline path; the actor lives in `identity_audit` and is absent for a public decline. */
    declinedAt: timestamp('declined_at', {
      withTimezone: true,
      mode: 'date',
    }),
    lastResendAt: timestamp('last_resend_at', {
      withTimezone: true,
      mode: 'date',
    }),
    resendCount: integer('resend_count').default(0).notNull(),
    resendWindowStartedAt: timestamp('resend_window_started_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('ministry_invitation_ministry_invitee_pending_idx')
      .on(table.ministryId, table.inviteeUserId)
      .where(sql`${table.status} = 'pending'`),
    uniqueIndex('ministry_invitation_ministry_church_invitation_pending_idx')
      .on(table.ministryId, table.churchInvitationId)
      .where(sql`${table.status} = 'pending'`),
    // Never both addressees, and a pending one has exactly one: an Account
    // deletion cancels an invitation sent to the person, then empties its link
    // (spec #1545, W3).
    check(
      'ministry_invitation_one_addressee_check',
      sql`NOT (${table.inviteeUserId} IS NOT NULL AND ${table.churchInvitationId} IS NOT NULL) AND (${table.status} <> 'pending' OR ${table.inviteeUserId} IS NOT NULL OR ${table.churchInvitationId} IS NOT NULL)`,
    ),
  ],
);

/**
 * One replaceable verification-code lifecycle per pending Church Invitation,
 * plain or paired: a new person proves the addressed mailbox before joining.
 * Only the SHA-256 digest persists. A resend replaces the digest and expiry but keeps the
 * attempt count, deliberately invalidating every previously issued code.
 */
export const invitationVerificationCode = pgTable(
  'invitation_verification_code',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchInvitationId: text('church_invitation_id')
      .notNull()
      .references(() => churchInvitation.id, { onDelete: 'cascade' })
      .unique(),
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    failedAttempts: integer('failed_attempts').default(0).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true, mode: 'date' }),
    redemptionIdempotencyKey: text('redemption_idempotency_key'),
    /** The committed redeem result (sans session), replayed to a same-key retry. */
    /** apps/server parses it on read (storedRedemptionSchema). */
    redemptionOutcome: jsonb('redemption_outcome').$type<{
      email: string;
      outcome: Record<string, unknown>;
    }>(),
    lastSentAt: timestamp('last_sent_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
);

/**
 * Mirrors `ministry_membership_role` with real FKs rather than a `uuid[]`
 * column, so a Role deleted between mint and acceptance cascades out of
 * the pending invitation instead of needing existence checking at
 * acceptance time. Under-granting is the deliberately lenient default —
 * acceptance proceeds regardless.
 */
export const ministryInvitationRole = pgTable(
  'ministry_invitation_role',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    churchId: uuid('church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    ministryInvitationId: uuid('ministry_invitation_id')
      .notNull()
      .references(() => ministryInvitation.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('ministry_invitation_role_invitation_role_idx').on(
      table.ministryInvitationId,
      table.roleId,
    ),
  ],
);

/**
 * The audit boundary from spec §7.6, modeled on `assignment_audit`'s shape
 * but not sharing the table — that one is foreign-keyed to `assignment` and
 * cannot represent an identity act. `ministryInvitationId` is nullable so a
 * future Volunteer Transfer row (no invitation) can share this table too.
 * Carries `correlationId` (unlike `assignment_audit`) so one attempt's audit
 * row and outbox rows are traceable together. Ordinary preview visits, and
 * failed identity checks / throttling, are deliberately never written here —
 * those belong to the security log instead.
 */
/** `church_access_changed` details: which Church Membership moved between which levels. */
export interface ChurchAccessChangedDetails {
  churchMembershipId: string;
  before: 'member' | 'admin';
  after: 'member' | 'admin';
}

/**
 * `access_role_granted` and `access_role_revoked` details: which Church
 * Membership, which Access Role, and its Ministry; null for a Church-wide one.
 */
export interface AccessRoleChangedDetails {
  churchMembershipId: string;
  role: string;
  ministryId: string | null;
}

/**
 * The three `ownership_transfer_*` details. The row's subject is the receiver
 * and its actor the Owner who asked for the transfer, except that a
 * cancellation `by_owner` names the Owner who cancelled it. One the job makes
 * (`receiver_left`, `owner_changed`) names who asked.
 */
export interface OwnershipTransferDetails {
  ownershipTransferId: string;
  /** When it takes effect, as fixed at its start. */
  effectiveAt: string;
  /** On a cancellation only: who or what cancelled it. */
  cancelReason?: 'by_owner' | 'receiver_left' | 'owner_changed';
  /**
   * On a completion only: whether the receiver held Admin, which becoming Owner
   * took away. The actor became an Admin with it.
   */
  receiverLostAdmin?: boolean;
}

/** `ministry_roles_changed` details: one Ministry Membership's complete Role set before and after, ids sorted. */
export interface MinistryRolesChangedDetails {
  churchMembershipId: string;
  ministryMembershipId: string;
  ministryId: string;
  beforeRoleIds: string[];
  afterRoleIds: string[];
}

export interface MinistryMembershipEndedDetails {
  churchMembershipId: string;
  ministryMembershipId: string;
  ministryId: string;
  /** Kept as history on the ended membership. */
  retainedRoleIds: string[];
  withdrawnAvailabilityCheckIds: string[];
  beforeStatus: 'active';
  afterStatus: 'inactive';
}

/** `ministry_access_changed` details: the level, plus the complete Role set when the same operation changed it. */
export interface MinistryAccessChangedDetails {
  churchMembershipId: string;
  ministryMembershipId: string;
  ministryId: string;
  beforeAccessLevel: 'leader' | 'volunteer';
  afterAccessLevel: 'leader' | 'volunteer';
  beforeRoleIds?: string[];
  afterRoleIds?: string[];
}

/** `ministry_membership_added` details: the fresh membership, its level and Roles, and whether the add created the Volunteer profile. */
export interface MinistryMembershipAddedDetails {
  churchMembershipId: string;
  ministryMembershipId: string;
  ministryId: string;
  accessLevel: 'leader' | 'volunteer';
  /** Sorted. */
  roleIds: string[];
  createdVolunteerProfile: boolean;
  /**
   * Withdrawn checks of an earlier membership that the add moved onto this
   * one and reopened (a rejoin during an ask); absent on older rows.
   */
  reopenedAvailabilityChecks?: ReopenedAvailabilityCheckDetail[];
}

/** One check a rejoin moved from the Volunteer's ended membership and reopened. */
export interface ReopenedAvailabilityCheckDetail {
  checkId: string;
  fromMinistryMembershipId: string;
}

/** `ministry_membership_add_undone` details: the membership an add made, deleted within its undo window, and whether its Volunteer profile went too. */
export interface MinistryMembershipAddUndoneDetails {
  churchMembershipId: string;
  ministryMembershipId: string;
  ministryId: string;
  removedVolunteerProfile: boolean;
  /** Checks the add had reopened, back on their earlier membership and withdrawn; absent on older rows. */
  restoredAvailabilityCheckIds?: string[];
}

/** Details of the four `module_*` actions. */
export interface ChurchModuleChangedDetails {
  /** The prefix its permissions carry. */
  module: string;
  /** The earliest time a turn-off applies (ISO); only where it was asked for. */
  appliesNotBefore?: string;
  /** The latest time a turn-off applies (ISO); only where it was asked for. */
  latestAt?: string;
}

/**
 * `module_data_deleted` details (spec #1555, decision 8): the time off it
 * counted from, both warnings' stored times and the rows each step removed or
 * reset, by table. No names, no contents.
 */
export interface ModuleDataDeletedDetails {
  module: string;
  /** The `changed_at` the period counted from (ISO). */
  changedAt: string;
  /** When each warning's Owner bell was stored (ISO). */
  firstWarnedAt: string;
  lastWarnedAt: string;
  rows: Record<string, number>;
}

/** `terms_accepted` details: the Terms of Use version the Owner accepted. */
export interface TermsAcceptedDetails {
  version: string;
}

/** Structured per-action facts; null on rows whose action records none. */
export type IdentityAuditDetails =
  | ChurchAccessChangedDetails
  | AccessRoleChangedDetails
  | OwnershipTransferDetails
  | ChurchModuleChangedDetails
  | ModuleDataDeletedDetails
  | TermsAcceptedDetails
  | MinistryRolesChangedDetails
  | MinistryMembershipEndedDetails
  | MinistryAccessChangedDetails
  | MinistryMembershipAddedDetails
  | MinistryMembershipAddUndoneDetails;

export const identityAudit = pgTable('identity_audit', {
  id: uuid('id').primaryKey().defaultRandom(),
  churchId: uuid('church_id')
    .notNull()
    .references(() => church.id, { onDelete: 'cascade' }),
  ministryInvitationId: uuid('ministry_invitation_id').references(
    () => ministryInvitation.id,
    { onDelete: 'cascade' },
  ),
  /**
   * Empty once the actor deletes their account (spec #1545). The one
   * exception: an empty actor on `module_data_deleted` is the retention job
   * (spec #1555).
   */
  actorId: text('actor_id').references(() => user.id, {
    onDelete: 'restrict',
  }),
  /** The actor's name, written only by their Account deletion and kept for a year. */
  actorName: text('actor_name'),
  action: identityAuditActionEnum('action').notNull(),
  /** The User the act was done to, when not the actor; null on older actions. */
  subjectId: text('subject_id').references(() => user.id, {
    onDelete: 'restrict',
  }),
  /** The subject's name, written only by their Account deletion and kept for a year. */
  subjectName: text('subject_name'),
  details: jsonb('details').$type<IdentityAuditDetails>(),
  reason: text('reason'),
  correlationId: text('correlation_id').notNull(),
  timestamp: timestamp('timestamp', { withTimezone: true, mode: 'date' })
    .defaultNow()
    .notNull(),
});

/**
 * Spec §7.6's security log: failed identity checks and throttling, kept out
 * of `identity_audit` because they are not domain acts — a support/security
 * tool, not a business record. `churchId` and `ministryInvitationId` are
 * nullable because a throttled *public* request (session 2) may never
 * resolve either.
 */
export const securityLog = pgTable('security_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  churchId: uuid('church_id').references(() => church.id, {
    onDelete: 'cascade',
  }),
  ministryInvitationId: uuid('ministry_invitation_id').references(
    () => ministryInvitation.id,
    { onDelete: 'cascade' },
  ),
  actorId: text('actor_id').references(() => user.id, {
    onDelete: 'restrict',
  }),
  /** The actor's name, written only by their Account deletion and kept for a year. */
  actorName: text('actor_name'),
  event: securityLogEventEnum('event').notNull(),
  correlationId: text('correlation_id').notNull(),
  timestamp: timestamp('timestamp', { withTimezone: true, mode: 'date' })
    .defaultNow()
    .notNull(),
});

/**
 * Spec §4.4/§8: both the domain audit record of a Volunteer Transfer **and**
 * its idempotency key, so a replayed confirm cannot half-exist. The unique
 * `(userId, ministryInvitationId)` index is what guarantees a second confirm
 * returns the original outcome rather than re-executing (§8.6) — the
 * client-supplied idempotency key rides along the redemption API but is not
 * what makes this correct. Per-assignment detail is not duplicated here; it is
 * reached through `assignment_audit` by `correlationId`.
 */
export const volunteerTransfer = pgTable(
  'volunteer_transfer',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sourceChurchId: uuid('source_church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    destinationChurchId: uuid('destination_church_id')
      .notNull()
      .references(() => church.id, { onDelete: 'cascade' }),
    sourceVolunteerId: uuid('source_volunteer_id')
      .notNull()
      .references(() => volunteer.id, { onDelete: 'cascade' }),
    destinationVolunteerId: uuid('destination_volunteer_id')
      .notNull()
      .references(() => volunteer.id, { onDelete: 'cascade' }),
    ministryInvitationId: uuid('ministry_invitation_id')
      .notNull()
      .references(() => ministryInvitation.id, { onDelete: 'cascade' }),
    withdrawnAssignmentCount: integer('withdrawn_assignment_count').notNull(),
    endedMembershipCount: integer('ended_membership_count').notNull(),
    confirmedAt: timestamp('confirmed_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
    correlationId: text('correlation_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('volunteer_transfer_user_invitation_idx').on(
      table.userId,
      table.ministryInvitationId,
    ),
  ],
);
