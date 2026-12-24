import type { ChurchId } from '../../branded-ids/church-id';
import type { ChurchInvitationId } from '../../branded-ids/church-invitation-id';
import type { MinistryId } from '../../branded-ids/ministry-id';
import type { MinistryInvitationId } from '../../branded-ids/ministry-invitation-id';
import type { UserId } from '../../branded-ids/user-id';
import type { VolunteerId } from '../../branded-ids/volunteer-id';
import type { TransactionContext } from '@/shared/domain/contracts/infrastructure/transaction-context';

/** Which audit act this checkpoint-three grant represents (spec §7.6). */
export type MinistryAcceptanceAuditAction =
  | 'acceptance'
  | 'ministry_acceptance';

export interface IsChurchMemberInput {
  churchId: ChurchId;
  userId: UserId;
  tx?: TransactionContext;
}

export interface AcceptMinistryInvitationInput {
  churchId: ChurchId;
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  acceptedAt: Date;
  correlationId: string;
  auditAction: MinistryAcceptanceAuditAction;
  tx: TransactionContext;
}

/** What one Ministry Invitation acceptance granted. */
export interface AcceptedMinistryGrant {
  volunteerId: VolunteerId;
  ministryId: MinistryId;
  /** The Ministry Membership granted or topped up; null on a replay, which grants nothing. */
  ministryMembershipId: string | null;
}

export interface LockInvitedMinistriesInput {
  churchId: ChurchId;
  ministryInvitationIds: MinistryInvitationId[];
  tx: TransactionContext;
}

export interface DeclineMinistryInvitationInput {
  churchId: ChurchId;
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  declinedAt: Date;
  correlationId: string;
  tx: TransactionContext;
}

export interface DeclineChurchInvitationInput {
  churchInvitationId: ChurchInvitationId;
  declinedAt: Date;
  tx: TransactionContext;
}

/** `unavailable`: missing, expired, canceled or accepted — nothing was changed. */
export type DeclineChurchInvitationResult =
  | 'declined'
  | 'already-declined'
  | 'unavailable';

export interface RecordChurchInvitationAcceptanceInput {
  churchId: ChurchId;
  churchInvitationId: ChurchInvitationId;
  userId: UserId;
  acceptedAt: Date;
  tx: TransactionContext;
}

export interface RecordChurchOnlyPartialAcceptanceInput {
  /** The invitation's Church — where Church Membership was granted. */
  churchId: ChurchId;
  ministryInvitationId: MinistryInvitationId;
  userId: UserId;
  correlationId: string;
  recordedAt: Date;
  tx: TransactionContext;
}

export interface RedemptionRepository {
  /**
   * Share-locks the Ministry rows the invitations grant, in id order, before
   * any invitation row: the lock order a Ministry archive shares
   * (`MinistryInvitationRepository.acquireChurchOfferLock`). Archived rows
   * are skipped, never refused here.
   * @returns the ids of the locked Ministries not archived, in id order.
   */
  lockInvitedMinistries(
    input: LockInvitedMinistriesInput,
  ): Promise<MinistryId[]>;
  /** Whether the User is a member of the Church, read inside `tx`. */
  isChurchMember(input: IsChurchMemberInput): Promise<boolean>;
  acceptPendingMinistryInvitation(
    input: AcceptMinistryInvitationInput,
  ): Promise<AcceptedMinistryGrant>;
  /** Persists the reject + its 'decline' audit row together; throws if the invitation is not `pending`. */
  declineMinistryInvitation(
    input: DeclineMinistryInvitationInput,
  ): Promise<void>;
  /**
   * Public decline: rejects a pending Church Invitation, every pending paired
   * Ministry half and the verification code together. Writes no audit row
   * (no User exists to act) and no notification.
   */
  declineChurchInvitation(
    input: DeclineChurchInvitationInput,
  ): Promise<DeclineChurchInvitationResult>;
  /**
   * Records the acceptance of a Church Invitation the caller locked, the step
   * every acceptance path shares: accepted, unless Better Auth just wrote that,
   * who and when, keeping any earlier stamp, and the grant of the Access Role
   * it offered. The Church's first admin becomes its Owner.
   */
  recordChurchInvitationAcceptance(
    input: RecordChurchInvitationAcceptanceInput,
  ): Promise<void>;
  /**
   * Spec §7.5/§7.6: one `church_only_partial_acceptance` audit row for the
   * cross-Church split. Writes nothing else — the Ministry Invitation stays
   * `pending` and no grant, outbox row or Volunteer profile is created.
   */
  recordChurchOnlyPartialAcceptance(
    input: RecordChurchOnlyPartialAcceptanceInput,
  ): Promise<void>;
}
