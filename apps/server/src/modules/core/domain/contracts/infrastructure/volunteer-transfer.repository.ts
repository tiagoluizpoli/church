import type { ChurchId } from '../../branded-ids/church-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { MinistryInvitationId } from '../../branded-ids/ministry-invitation-id';
import type { UserId } from '../../branded-ids/user-id';
import type { VolunteerId } from '../../branded-ids/volunteer-id';
import type { VolunteerTransferId } from '../../branded-ids/volunteer-transfer-id';
import type { WithdrawnMinistryAssignments } from '../../membership-change-facts';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

export interface GetTransferImpactInput {
  userId: UserId;
  sourceChurchId: ChurchId;
}

export interface AffectedMinistryMembership {
  ministryName: string;
}

/**
 * Spec §8.7 layer 2: the memberships a transfer would retire, for the
 * review-and-acknowledge screen, and the source profile whose Assignments the
 * membership change answers preview. Advisory only — the transaction
 * re-derives everything against the commit instant.
 */
export interface TransferImpact {
  /** The live source profile, or null when there is none. */
  sourceVolunteerId: VolunteerId | null;
  endedMemberships: AffectedMinistryMembership[];
}

/** The source memberships step 5 just ended, for the membership change answers. */
export interface EndTransferredMembershipsInput {
  volunteerId: VolunteerId;
  memberships: { membershipId: string; ministryId: MinistryId }[];
}

export interface ExecuteVolunteerTransferInput {
  userId: UserId;
  ministryInvitationId: MinistryInvitationId;
  sourceChurchId: ChurchId;
  destinationChurchId: ChurchId;
  /** The transfer commit instant — the strict cut for assignment cancellation (§8.4). */
  confirmedAt: Date;
  correlationId: string;
  /**
   * Step 6, run where it always ran: the ended memberships go through the
   * membership change answers; returns what they withdrew, per Ministry.
   */
  endMemberships: (
    input: EndTransferredMembershipsInput,
  ) => Promise<WithdrawnMinistryAssignments[]>;
  tx: TransactionContext;
}

export interface VolunteerTransferResult {
  volunteerTransferId: VolunteerTransferId;
  sourceVolunteerId: VolunteerId;
  destinationVolunteerId: VolunteerId;
  withdrawnAssignmentCount: number;
  endedMembershipCount: number;
}

/**
 * `already-transferred` is the idempotent replay (spec §8.6): the
 * `(userId, ministryInvitationId)` row already exists, so the original result
 * is returned and nothing is written. `terminal-failure` means the Ministry
 * Invitation is no longer `pending`/unexpired and nothing changed (§8.5 step 2).
 */
export type TransferDigestKind =
  | 'transfer_ministry_digest'
  | 'transfer_leaderless_ministry';

/**
 * One affected Ministry's digest and its intended Users, selected inside the
 * transfer transaction after the memberships ended (issue #60): the
 * remaining active leaders, or every ChurchAdmin when the departing
 * Volunteer was that Ministry's last active leader.
 */
export interface TransferDigest {
  kind: TransferDigestKind;
  ministryId: MinistryId;
  recipientUserIds: UserId[];
}

export interface TransferGrantedMembership {
  ministryId: MinistryId;
  ministryMembershipId: string;
}

export type ExecuteVolunteerTransferOutcome =
  | {
      kind: 'transferred';
      result: VolunteerTransferResult;
      digests: TransferDigest[];
      /** The destination Ministry Membership the transfer granted. */
      grantedMembership: TransferGrantedMembership;
    }
  | { kind: 'already-transferred'; result: VolunteerTransferResult }
  | { kind: 'terminal-failure'; reason: 'INVITATION_UNAVAILABLE' };

export interface GetTransferDigestDetailsInput {
  churchId: ChurchId;
  ministryId: MinistryId;
  /** Null once the person deleted their account (spec #1545). */
  volunteerId: VolunteerId | null;
  /** The digest's one recipient, for the greeting. */
  recipientUserId: UserId;
}

/**
 * Rendered at send time (spec §4.3) from the ids an outbox row's payload
 * carries — `volunteerName` reads the *retired* source profile's User (never
 * deleted, so still resolvable). The withdrawn Assignments travel in the
 * notice's data, saved at transfer time.
 */
export interface TransferDigestDetails {
  /** The former Church — the destination is never read. */
  churchName: string;
  churchTimezone: string;
  recipientName: string;
  ministryName: string;
  /** Null once the person deleted their account (spec #1545). */
  volunteerName: string | null;
}

export interface ListDeletionDigestsInput {
  churchId: ChurchId;
  /** The person whose account goes; still a member while this is read. */
  userId: UserId;
  /** The Ministries where their deletion reopened a Shift. */
  reopenedMinistryIds: MinistryId[];
  tx: TransactionContext;
}

/** One User's completed transfer through one Ministry Invitation. */
export interface FindVolunteerTransferInput {
  userId: UserId;
  ministryInvitationId: MinistryInvitationId;
}

export interface VolunteerTransferRepository {
  getTransferImpact(input: GetTransferImpactInput): Promise<TransferImpact>;
  /**
   * Steps 1–9 and 11–12 of spec §8.5, inside the caller's transaction,
   * step 6 through `endMemberships`. It
   * selects each affected Ministry's digest recipients but enqueues nothing:
   * the caller hands them to the Church notification boundary in the same
   * transaction.
   */
  executeTransfer(
    input: ExecuteVolunteerTransferInput,
  ): Promise<ExecuteVolunteerTransferOutcome>;

  /** This User's completed transfer through this invitation, if any. */
  findTransfer(
    input: FindVolunteerTransferInput,
  ): Promise<VolunteerTransferResult | null>;

  /**
   * Who an Account deletion tells (spec #1545, section 7): the other leaders
   * of each Ministry where a Shift reopened, or the Admins when the person
   * was its last leader. Fewer people than a transfer tells.
   */
  listDeletionDigests(
    input: ListDeletionDigestsInput,
  ): Promise<TransferDigest[]>;
  /** Content for a transfer digest send, either kind (issue #60). */
  getDigestDetails(
    input: GetTransferDigestDetailsInput,
  ): Promise<TransferDigestDetails>;
}
