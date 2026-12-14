import type { DomainError } from '@lunalabs/building-blocks';
import type { Instant } from '@lunalabs/time';
import type {
  ChurchId,
  MinistryId,
  RoleId,
  UserId,
  VolunteerId,
} from '../../branded-ids';
import type { NotificationEnqueueDataOf } from '../../notification-kinds';
import type { TransactionContext } from '@/domain/contracts/infrastructure/transaction-context';

export interface LockMembershipChangeInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  tx: TransactionContext;
}

/** What a change takes from a membership: all of it, or some Roles (nothing when empty). */
export type MembershipLoss =
  | { kind: 'membership' }
  | { kind: 'roles'; roleIds: RoleId[] };

export interface GuardMembershipChangeInput {
  churchId: ChurchId;
  volunteerId: VolunteerId;
  ministryId: MinistryId;
  loss: MembershipLoss;
  /** The change's one Instant, also its write and audit time. */
  at: Instant;
  tx: TransactionContext;
}

/** Why a membership ended: `left` is guarded first; `transferred` is cleaned up instead (Volunteer Transfer). */
export type MembershipEndReason = 'left' | 'transferred';

/** A membership started, ended or had its Roles changed (already written). */
export type MembershipChange =
  | { kind: 'started' }
  | { kind: 'ended'; reason: 'left' }
  | {
      kind: 'ended';
      reason: 'transferred';
      /** The transferring Volunteer, whose source profile is retiring. */
      volunteerId: VolunteerId;
      /** The transfer's correlation id, carried by every row it writes. */
      correlationId: string;
    }
  | { kind: 'rolesChanged' };

export interface ChangedMembership {
  membershipId: string;
  ministryId: MinistryId;
  subjectUserId: UserId;
}

export interface ApplyMembershipChangeInput {
  churchId: ChurchId;
  membership: ChangedMembership;
  change: MembershipChange;
  at: Instant;
  tx: TransactionContext;
}

/** Facts Core writes into the change's identity audit details as given, never reading them. */
export type MembershipAuditFacts = Readonly<Record<string, unknown>>;

/** Facts Core attaches to the change's notice (`ministry_added` for a start) as given. */
export type MembershipNoticeFacts = Pick<
  NotificationEnqueueDataOf<'ministry_added'>,
  'openChecks' | 'publishedSchedules'
>;

/** A transferred end's withdrawn Assignments in one Ministry, as their actual Shifts. */
export interface WithdrawnMinistryAssignments {
  ministryId: MinistryId;
  assignments: NotificationEnqueueDataOf<'transfer_ministry_digest'>['withdrawnAssignments'];
}

export interface MembershipChangeFacts {
  /** For a start, the undo facts too: `undo` gets them back from the audit. */
  audit: MembershipAuditFacts;
  notice: MembershipNoticeFacts;
  /** A transferred end only: what it withdrew, per Ministry, for the transfer digests. */
  withdrawn?: WithdrawnMinistryAssignments[];
}

export interface UndoMembershipStartInput {
  churchId: ChurchId;
  membershipId: string;
  /** The add's audit details as stored, the start's audit facts among them. */
  facts: MembershipAuditFacts;
  at: Instant;
  tx: TransactionContext;
}

export interface PreviewTransferredEndInput {
  volunteerId: VolunteerId;
  /** Assignments whose event time block starts at or before this are left alone. */
  at: Instant;
}

/** One Assignment a transferred end would withdraw, for the transfer preview. */
export interface TransferredEndPreviewAssignment {
  eventName: string;
  eventTimeBlockStart: Date;
  roleName: string;
}

/**
 * The Ministry Membership change extension point (ADR-0022): every
 * membership change asks each Module that keeps data about memberships.
 * Integrity: it applies whatever the Module's state. Every part runs in the
 * caller's transaction, after the caller's locks, where the caller does that
 * work.
 */
export interface IMinistryMembershipChange {
  /** The Module's locks on the Ministry, taken before any membership lock. An archived Ministry throws `NotFoundError`. */
  lock(input: LockMembershipChangeInput): Promise<void>;
  /** May the membership end, or lose these Roles? The refusal to throw, or undefined. */
  guard(input: GuardMembershipChangeInput): Promise<DomainError | undefined>;
  apply(input: ApplyMembershipChangeInput): Promise<MembershipChangeFacts>;
  /** An add was undone: returns the audit facts of the undo. */
  undo(input: UndoMembershipStartInput): Promise<MembershipAuditFacts>;
  /** What ending the Volunteer's memberships as transferred would withdraw now (read only). */
  previewTransferredEnd(
    input: PreviewTransferredEndInput,
  ): Promise<TransferredEndPreviewAssignment[]>;
}
